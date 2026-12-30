'use client'

import {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import {
  NEWSLETTER_WARMUP,
  waveSchedule,
  type WaveSlot,
  wavesLabel,
} from '@/lib/admin/newsletter-warmup'
import Icon from '@/components/Icon'
import {
  QUEUE_ONLY_LINK,
  queueItemHref,
  queueOnlyLead,
  queueOnlyText,
  type QueueOnly,
} from '@/lib/admin/newsletter-queue-only'
import {
  cameIn,
  whileChecking,
  withoutGone,
  type CheckState,
} from '@/lib/admin/newsletter-listing-check'
import {
  putBackNote,
  removedNote,
  sectionHeldNote,
} from '@/lib/admin/newsletter-removal-notes'
import type {
  NewsletterRetickUpdate,
  NewsletterTickUpdate,
} from '@/lib/admin/newsletter-listing'
import {
  cleanText,
  keepTyped,
  takeInCards,
} from '@/lib/admin/newsletter-take-in'
import {
  cleanIntro,
  introText,
  sameIntro,
  type Intro,
} from '@/lib/admin/newsletter-intro'
import { webPath } from '@/lib/newsletter-web'
import adminStyles from '../admin.module.css'
import { Collapse } from '../Collapse'
import { holdOnScreen, useClosing } from '../motion'
import motion from '../motion.module.css'
import styles from './newsletter.module.css'
import IntroEditor from './IntroEditor'
import NewsletterAlerts from './NewsletterAlerts'

interface CardInfo {
  key: string
  title: string
  logo: string | null
  /** "Consider applying if" as plain text ('' = none yet); null when the
   *  card can't carry one (events/training, or an older funding draft). */
  fit: string | null
  /** Pen's original line, to show what changed and offer it back. */
  pipelineFit: string | null
  /** Pen's own line on a funder that takes no applications ('' once it has
   *  been emptied); null when the card was built without one. */
  note: string | null
  pipelineNote: string | null
  /** Every piece of text on the card (title, lines under it, description,
   *  rows at the bottom); empty for drafts built before 25 Sept 2026. */
  fields: CardField[]
  /** Lines this kind of card can show that this one lacks (2 Dec 2026):
   *  shown as empty boxes, `at` = the index in `fields` each sits before.
   *  Typing in one adds the line to the card. */
  slots: Array<{ name: string; label: string; at: number }>
  /** Where the card links, as the email has it (a click-counter link);
   *  null when the card isn't a link. */
  link?: string | null
}

interface CardField {
  name: string
  label: string
  value: string
  /** The text as built, when it has been edited since; null otherwise. */
  original: string | null
  hasLink: boolean
  /** The row's icon; null for the title and the description. */
  icon?: string | null
  /** Added on this page to a card that lacked it: emptying it takes it out. */
  added?: boolean
  /** An empty box for a line the card lacks (editorFields). */
  slot?: boolean
  /** The line of the site's listing this is (newsletter-site-rows.ts), which
   *  "Use this … on the site too" writes; null when the site has none. */
  site?: string | null
}

/** The editor's boxes for a card in the email's order: its text, with the
 *  lines it lacks as empty boxes where they'd go. */
function editorFields(card: CardInfo): CardField[] {
  const empty = (at: number) =>
    (card.slots ?? [])
      .filter(s => s.at === at)
      .map(s => ({
        name: s.name,
        label: s.label,
        value: '',
        original: null,
        hasLink: false,
        icon: null,
        slot: true,
      }))
  return [
    ...card.fields.flatMap((f, i) => [...empty(i), f]),
    ...empty(card.fields.length),
  ]
}

/** A listing in a waiting email that changed since the email was built (see
 *  src/lib/admin/newsletter-changes.ts): an open Broom item from the Queue,
 *  and/or card text that no longer matches the listing on the site. */
interface ListingAlert {
  key: string
  group: string
  title: string
  broom: Array<{
    id: string
    verdict: string | null
    status: string
    changes: Array<{ field: string; from: string; to: string }>
    reason: string | null
    /** The fingerprint of the Queue row these changes were read from; sent
     *  back with Fix, which is refused when the row has changed since. */
    shown?: string | null
    /** Why Fix leaves this item to the Queue (edits saved there, or a
     *  suggestion or question waiting on it); null when Fix may apply it. */
    queueOnly?: QueueOnly | null
  }>
  changes: Array<{ name: string; label: string; email: string; site: string }>
  /** The card can be rewritten from the listing line by line. */
  updatable: boolean
  note: string | null
  /** Its Newsletter hold, set since the email was built; null without one. */
  hold: string | null
}

type AlertState = CheckState<ListingAlert>

/** Pen stamps each item with its Airtable record id; only those cards can
 *  pass a title or description on to the site's listing. */
const RECORD_KEY_RE = /^rec[A-Za-z0-9]{14}$/

/** The card fields that can go on to the site's listing, and what each is
 *  called on the button (title → the listing's Name, 6 Nov 2026). */
/** What "Use this … on the site too" calls each line of the site's listing
 *  (newsletter-site-rows.ts SiteRow). */
const SITE_WORDS: Record<string, string> = {
  title: 'title',
  desc: 'description',
  link: 'link',
  status: 'status line',
  who: 'Who can apply line',
  grant: 'grant size',
  place: 'location',
  dates: 'date line',
  host: 'host',
  cost: 'cost',
  apply: 'deadline line',
  stipend: 'stipend',
  hours: 'time commitment',
  entry: 'entry bar',
  focus: 'focus',
}

/** One list for every render, for a draft without an intro. */
const NO_INTRO: Intro = []

/** How long after the last keystroke the editor saves by itself. */
const AUTOSAVE_DELAY_MS = 900
/** How long after a card is dropped (or moved with the arrow keys) the new
 *  order saves itself. */
const ORDER_SAVE_DELAY_MS = 500

interface CardGroup {
  id: string
  label: string
  /** The heading the email draws, which the panel can rewrite (2 Dec 2026);
   *  `original` = the heading as built when it was edited since. Null when
   *  the email draws none there (a split issue's single section). */
  heading: { value: string; original: string | null } | null
  cards: CardInfo[]
}

/** A card taken out of the draft on this page. */
interface RemovedCard {
  group: string
  key: string
  title: string
  /** Its copy and place were recorded (removed since 29 Oct 2026), so Put
   *  back can bring it back. */
  canPutBack: boolean
}

/** A whole section taken out of the draft on this page (2 Dec 2026). */
interface RemovedSection {
  group: string
  label: string
  /** Its cards' titles when it went. */
  titles: string[]
}

/** What a section removal or put back did to the cards' Newsletter ticks
 *  in Airtable (Events and Training; Funding listings have none). */
interface SectionTicks {
  changed: number
  /** Unticked too, but a Newsletter hold keeps them out all the same (a
   *  removal's answer only). */
  held?: number
  failed: string[]
}

interface Draft {
  id: string
  /** The draft's message: sent with every save and the preview so the server
   *  can read it alongside its checks (ActiveCampaign is slow per request). */
  messageId: string | null
  /** The checksum of its email: another one means the email has changed,
   *  here or on someone else's computer. */
  version: string
  name: string
  subject: string
  fromEmail: string
  fromName: string
  createdAt: string | null
  listId: string | null
  listName: string | null
  activeContacts: number | null
  /** The pipeline's checks (still a draft, one list, content untouched);
   *  empty = it can be previewed, tested and edited. */
  problems: string[]
  /** Why it may not be sent even so; empty = Approve may be pressed. */
  blocks: string[]
  /** What the approver ticks in the confirm dialog before it sends. */
  warnings: SendWarning[]
  /** The issue already went to this list as that campaign: to the whole
   *  list, or every one of its waves, all finished. */
  alreadySent: { campaignId: string; status: string } | null
  /** The list's warm-up waves and how far this issue has got; null when
   *  the list has none (it can only go out whole). */
  waves: WavePlan | null
  /** Minutes between approval and the send on this list. */
  sendDelayMinutes: number
  /** Card edits can be saved into it from this copy of the site (real
   *  lists only from aisafety.com itself). */
  editable: boolean
  /** It can be deleted from this copy of the site (the same rule), and no
   *  wave of the issue is still to go out. */
  deletable: boolean
  /** Why card edits are off just now (a send sharing its email is
   *  scheduled or going out). */
  editLock: string | null
  /** The inbox preview line (hidden preheader), as Gmail shows it. */
  preview: string | null
  /** The paragraphs above the first section (30 Dec 2026), and as built when
   *  they were edited since. Null when the email has none. */
  intro: { value: Intro; original: Intro | null } | null
  /** The subject can be rewritten here (an issue whose subject is its
   *  highlights line): whether it has been, and the subject the cards
   *  make. Null when it can't. */
  subjectEdit: { edited: boolean; automatic: string } | null
  /** A subject line A/B test: what each half of the list sees in the inbox
   *  (half A the highlights as the subject, half B as the preview line). */
  abTest: {
    a: { subject: string; preview: string }
    b: { subject: string; preview: string }
  } | null
  /** The last issue sent on its list ("Week 45, 2026") when the email's
   *  design has changed since: a Send test is worth it. */
  designChangedSince: string | null
  /** Cards by section, current order; null for drafts built before the
   *  renderer stamped card markers (no Reorder button then). */
  cards: CardGroup[] | null
  /** Cards taken out of it on this page, oldest first. */
  removed: RemovedCard[]
  /** Whole sections taken out of it on this page, oldest first. */
  removedSections: RemovedSection[]
}

/** The parts of a draft that an edit to its email can change. */
type DraftContent = Pick<
  Draft,
  | 'version'
  | 'cards'
  | 'removed'
  | 'removedSections'
  | 'subject'
  | 'subjectEdit'
  | 'preview'
  | 'intro'
>

function contentOf(d: Draft): DraftContent {
  const { version, cards, removed, removedSections } = d
  const { subject, subjectEdit, preview, intro } = d
  return {
    version,
    cards,
    removed,
    removedSections,
    subject,
    subjectEdit,
    preview,
    intro,
  }
}

/** Something to look at before sending: leftover words (TEST, TODO…) or a
 *  date already past. */
interface SendWarning {
  /** Sent back when ticked; the server checks every current one was. */
  id: string
  kind: 'words' | 'date'
  text: string
}

/** One wave of the list (see WavePlan in src/lib/admin/newsletter.ts). */
interface WaveInfo {
  wave: number
  waves: number
  label: string
  segmentId: string
  /** Active contacts on this list in the wave now. */
  count: number | null
  /** This issue's campaign of the wave: sent, sending, or still to go. */
  sent: {
    campaignId: string
    status: string
    /** When it starts (ISO), while it is scheduled or held. */
    scheduledAt: string | null
    /** It hasn't started, and may be canceled from here. */
    canCancel: boolean
    finishedAt: string | null
    sent: number
    bounces: number | null
    unsubscribes: number | null
    verifiedOpens: number | null
    spamComplaints: number | null
    health: 'green' | 'amber' | 'red' | null
  } | null
}

interface WavePlan {
  error: string | null
  waves: WaveInfo[]
  active: number | null
  /** How many this issue has reached on the list so far. */
  reached: number
  /** The first wave an approval schedules now (it schedules every wave
   *  from there to the last), or null. */
  next: number | null
  /** The gap after the previous wave ends then (ISO). */
  notBefore: string | null
  /** The earliest the next wave may start (ISO); null = as soon as it's
   *  approved. The dialog times the waves from it (waveSchedule). */
  startFrom: string | null
  /** Minutes from one wave's start to the next one's. */
  spacingMinutes: number
  /** Holds a typed reason can override (a red verdict, say). */
  holds: string[]
  wait: string | null
  blocked: string | null
  wholeList: boolean
  /** A wave of this issue is scheduled, sending, paused or held. */
  going: boolean
}

/** What the Approve button sends: every wave from this one on, or the
 *  whole list. */
type Choice = number | 'all'

type StopAction = 'cancel' | 'pause' | 'stop' | 'resume'

/** What a Stop dialog acts on: a row of Recent sends, or a scheduled wave on
 *  an issue. `later` = the issue's later waves that haven't started: a
 *  canceled wave takes them with it (the server does the same). */
interface StopTarget {
  id: string
  name: string
  wave: { wave: number; waves: number } | null
  scheduledAt: string | null
  later: number[]
}

/** Must match OVERRIDE_MIN_CHARS on the server. */
const OVERRIDE_MIN_CHARS = 10

const WARNING_GROUPS: Array<{ kind: SendWarning['kind']; title: string }> = [
  { kind: 'words', title: 'Words that look left over' },
  { kind: 'date', title: 'Dates or deadlines already past' },
]

interface Recent {
  id: string
  name: string
  status:
    | 'scheduled'
    | 'sending'
    | 'sent'
    | 'stopped'
    | 'paused'
    | 'held'
    | 'disabled'
  scheduledFor: string | null
  /** When a scheduled send goes out (ISO), for the countdown. */
  scheduledAt: string | null
  sentAt: string | null
  sentTo: number
  listNames: string[]
  baseName: string
  wave: { wave: number; waves: number } | null
  /** Named as a wave, but ActiveCampaign holds no segment for it: it goes
   *  (or went) to the whole list. */
  segmentLost: boolean
  /** Rows of one issue on one list share it (they come next to each
   *  other) and are shown together. */
  group: string
  /** What an approver may do to it now. */
  actions: StopAction[]
}

/** One newsletter's listings that its next issue would pick up as new
 *  (src/lib/admin/newsletter-lineup.ts). */
type LineupSection =
  | {
      items: Array<{ id: string; name: string }>
      /** Funding only: "Issue #22, 2026", which "new" is measured from. */
      since?: string
      /** Funding only: closing in the next two weeks (not new). */
      closing?: Array<{ id: string; name: string }>
      /** Events and Training: held until their details are out, with when
       *  they start; `soon` = within four weeks. Not counted. */
      held?: Array<{
        id: string
        name: string
        starts: string | null
        soon: boolean
      }>
    }
  | { error: string }

interface Payload {
  fetchedAt: string
  /** This session may approve. Preview-only reviewers get false and no
   *  button; the API refuses them anyway. */
  canSend: boolean
  drafts: Draft[]
  recent: Recent[]
  lineup: Record<'events' | 'training' | 'funding', LineupSection>
}

const LINEUP: Array<{
  key: keyof Payload['lineup']
  label: string
  /** Under the number: Events and Training count the listings Pen hasn't
   *  put in an issue yet (Bryce, 22 Oct 2026), whenever they were added
   *  (since 24 Dec 2026); Funding's names its last issue after this. */
  caption: string
  /** The resource page the listings are on: each name opens its card there
   *  (Bryce, 25 Nov 2026). */
  page: string
}> = [
  {
    key: 'events',
    label: 'Events',
    caption: 'not yet in an issue',
    page: '/events',
  },
  {
    key: 'training',
    label: 'Training',
    caption: 'not yet in an issue',
    page: '/training',
  },
  { key: 'funding', label: 'Funding', caption: 'new since', page: '/funding' },
]

/** How often the page rereads ActiveCampaign on its own, so an approved
 *  issue turns from "scheduled" into "sent" without a click (Bryce, 16 Sept
 *  2026: "this should automatically update without me needing to
 *  refresh"). A read is several AC calls and takes a few seconds,
 *  so no faster than this; the Refresh button is still there for right now. */
const POLL_MS = 30_000

/** How often an open preview asks whether its draft was edited on someone
 *  else's computer (Bryce, 24 Dec 2026: "make it so that the previews stay
 *  live for when Rob or I make changes"). One small question, not a read of
 *  ActiveCampaign, so it can be this often. */
const LIVE_POLL_MS = 3_000

/** Drafts whose listings are checked against the site: still to go out, not
 *  mid-waves, carrying cards, passing the pipeline's checks. */
/** The longest subject the page saves (MAX_SUBJECT in
 *  src/lib/admin/newsletter-subject.ts, which refuses a longer one). */
const MAX_SUBJECT = 150

function checkable(d: Draft): boolean {
  return (
    !d.alreadySent && !d.editLock && d.cards != null && d.problems.length === 0
  )
}

/** "2026-10-18" → "18 Oct 2026"; anything else as it came. */
function shortDate(v: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v)
  if (!m) return v
  const month = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).toLocaleString(
    'en-US',
    { month: 'short', timeZone: 'UTC' }
  )
  return `${+m[3]} ${month} ${m[1]}`
}

function when(iso: string | null): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

/** Recent sends' date: "Today at 14:42", "Yesterday at 13:57", "2 October
 *  at 12:42" (the year only when it isn't this one). `when` gives the full
 *  date for the tooltip. */
function whenShort(iso: string | null): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  const time = d.toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
  })
  const now = new Date()
  const midnight = (x: Date) =>
    new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  const days = Math.round((midnight(now) - midnight(d)) / 86_400_000)
  if (days === 0) return `Today at ${time}`
  if (days === 1) return `Yesterday at ${time}`
  if (days === -1) return `Tomorrow at ${time}`
  const date = d.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    ...(d.getFullYear() !== now.getFullYear() && { year: 'numeric' }),
  })
  return `${date} at ${time}`
}

/** "Funding · Issue #22, 2026" → Funding, "Issue #22" (the Sent column
 *  carries the year). A name without " · " (a one-off test) stays whole. */
function splitIssueName(name: string): {
  newsletter: string | null
  issue: string
} {
  const at = name.indexOf(' · ')
  if (at < 0) return { newsletter: null, issue: name }
  return {
    newsletter: name.slice(0, at),
    issue: name.slice(at + 3).replace(/,\s*\d{4}$/, ''),
  }
}

const NEWSLETTER_DOTS: Record<string, string> = {
  Events: styles.dotEvents,
  Training: styles.dotTraining,
  Funding: styles.dotFunding,
  Updates: styles.dotUpdates,
}

/** "986 people", "1 person". */
function people(n: number | null): string {
  if (n == null) return 'an unknown number of people'
  return `${n.toLocaleString('en-US')} ${n === 1 ? 'person' : 'people'}`
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1)
}

/** A wave's time in the viewer's own zone: "Fri 9 Oct, 21:30". */
function waveTime(at: string | number): string {
  const d = new Date(at)
  if (Number.isNaN(d.getTime())) return String(at)
  return d.toLocaleString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
}

/** The same time in UTC: "20:30 UTC", with the day when it differs. */
function waveTimeUtc(at: string | number): string {
  const d = new Date(at)
  if (Number.isNaN(d.getTime())) return ''
  const local = d.toLocaleDateString('en-GB')
  const utc = d.toLocaleDateString('en-GB', { timeZone: 'UTC' })
  return `${d.toLocaleString('en-GB', {
    ...(local === utc
      ? {}
      : { weekday: 'short', day: 'numeric', month: 'short' }),
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'UTC',
  })} UTC`
}

/** "Fri 9 Oct, 21:30 (20:30 UTC)", or just the UTC time for a viewer whose
 *  zone is UTC. */
function waveTimeBoth(at: string | number): string {
  const offset = new Date(at).getTimezoneOffset()
  return offset === 0
    ? `${waveTime(at)} UTC`
    : `${waveTime(at)} (${waveTimeUtc(at)})`
}

/** The waves box on a draft: always while the warm-up is on; with it off
 *  (12 Oct 2026) only for an issue already going out in waves, so its
 *  Cancel buttons stay reachable. Otherwise every issue goes to the whole
 *  list (Bryce, 22 Oct 2026: "I guess we can turn off the waves thing?"). */
function showWaves(p: WavePlan): boolean {
  return NEWSLETTER_WARMUP || p.going || p.reached > 0
}

/** What Approve sends unless the approver picks otherwise: the waves still
 *  to go when the list has waves, else the whole list; null when nothing
 *  may go. With the warm-up off, the whole list whenever it may go (the
 *  waves stay a choice). */
function defaultChoice(d: Draft): Choice | null {
  const p = d.waves
  if (!p || p.error) return 'all'
  if (!NEWSLETTER_WARMUP && p.wholeList) return 'all'
  if (p.next != null) return p.next
  return p.wholeList ? 'all' : null
}

/** The chosen waves (or the whole list) may be approved now; the server
 *  checks all of it again. Holds (a red verdict, say) still allow it: the
 *  dialog then asks for a reason. */
function choiceAllowed(d: Draft, choice: Choice | null): boolean {
  const p = d.waves
  if (choice == null) return false
  if (choice === 'all') return p == null || p.wholeList
  return (
    p != null &&
    p.error == null &&
    p.next === choice &&
    p.wait == null &&
    p.blocked == null
  )
}

/** What holds the first of the chosen waves (the server's, as of its read;
 *  it checks again when the button is pressed). */
function holdsFor(d: Draft, choice: Choice | null): string[] {
  return d.waves && typeof choice === 'number' ? d.waves.holds : []
}

/** How an issue stands on the page: what may be approved now, and whether
 *  its waves are already on their way (shown as "Scheduled", with nothing
 *  to press). */
function approvalState(d: Draft, picked: Choice | undefined) {
  const ok = d.problems.length === 0 && d.listId != null
  const clean = ok && d.blocks.length === 0 && !d.alreadySent
  // A pick that no longer fits (its wave went out) gives way to the
  // default: the waves still to go.
  const choice =
    picked != null && choiceAllowed(d, picked) ? picked : defaultChoice(d)
  const approvable = clean && choiceAllowed(d, choice)
  // Waves on their way: the issue shows its schedule, not Approve.
  const going = !approvable && d.waves?.going === true
  const waiting = clean && !approvable && d.waves?.wait != null
  const held = approvable && holdsFor(d, choice).length > 0
  return { ok, clean, choice, approvable, going, waiting, held }
}

/** When each wave of the approval would start if it were pressed at `now`
 *  (the server's clock): waveSchedule, the rule the server uses too. */
function scheduleFor(d: Draft, from: number, now: number): WaveSlot[] {
  const p = d.waves
  if (!p || p.waves.length === 0) return []
  return waveSchedule({
    from,
    waves: p.waves.length,
    now,
    notBefore: p.startFrom ? Date.parse(p.startFrom) : null,
    delayMs: d.sendDelayMinutes * 60_000,
    spacingMs: p.spacingMinutes * 60_000,
  })
}

/** "24 hours", "1 hour", "10 minutes". */
function durationLabel(minutes: number): string {
  if (minutes % 60 !== 0) return `${minutes} minute${minutes === 1 ? '' : 's'}`
  const h = minutes / 60
  return `${h} hour${h === 1 ? '' : 's'}`
}

/** A Recent sends row as the Stop dialog's target: the later waves of its
 *  issue (same rows) that haven't started go with a cancel. */
function rowTarget(row: Recent, rows: Recent[]): StopTarget {
  return {
    id: row.id,
    name: row.name,
    wave: row.wave,
    scheduledAt: row.scheduledAt,
    later: row.wave
      ? rows
          .filter(
            r =>
              r.wave != null &&
              r.wave.wave > row.wave!.wave &&
              r.actions.includes('cancel')
          )
          .map(r => r.wave!.wave)
          .sort((a, b) => a - b)
      : [],
  }
}

export default function NewsletterAdmin({
  canSend,
  testTo,
  canQueue = false,
  canAnalytics = false,
}: {
  /** This session may approve (from the server, so it is known before the
   *  ActiveCampaign read finishes). Picks which notice shows at the top; the
   *  Approve button itself follows the API's answer in `data.canSend`. */
  canSend: boolean
  /** Where "Send test" delivers: the approver's own sign-in address. Null
   *  for view-only sessions, which get no test button. */
  testTo: string | null
  /** May decide Queue items: Fix on a changed listing applies a Broom item. */
  canQueue?: boolean
  /** May open /admin/analytics, where each issue's numbers are. */
  canAnalytics?: boolean
}) {
  const [data, setData] = useState<Payload | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [previewId, setPreviewId] = useState<string | null>(null)
  /** Bumped whenever the open draft's email changes so the preview frame
   *  reloads. */
  const [previewNonce, setPreviewNonce] = useState(0)
  /** Where the reader is in the preview (the frame posts it as it scrolls),
   *  and the position the frame was last loaded with. Only the second one
   *  goes into the frame's URL, and only changes together with the nonce, so
   *  scrolling never reloads the frame. */
  const previewScroll = useRef(0)
  const previewFrame = useRef<HTMLIFrameElement | null>(null)
  const [previewY, setPreviewY] = useState(0)
  const [busyId, setBusyId] = useState<string | null>(null)
  /** The draft a test copy is on its way for, and how the last copy of each
   *  draft went, so testing one issue leaves the others' ticks alone (Bryce,
   *  2 Oct 2026). `version` = the draft that copy was of. */
  const [testingId, setTestingId] = useState<string | null>(null)
  const [testResults, setTestResults] = useState<
    Record<string, { kind: 'ok' | 'error'; text: string; version?: string }>
  >({})
  /** The draft with edits not yet written into it (typed text, a moved card,
   *  a save in flight): a test or an approval now would go without them. */
  const [unsavedId, setUnsavedId] = useState<string | null>(null)
  /** The confirm dialog: the draft, what it goes to, what holds its first
   *  wave (the dialog then asks for a reason to send it anyway), and when
   *  each wave would start, worked out as the dialog opened. */
  const [confirming, setConfirming] = useState<{
    draft: Draft
    choice: Choice
    holds: string[]
    schedule: WaveSlot[]
  } | null>(null)
  /** The waves (or 'all') picked on each draft; unset = defaultChoice. */
  const [choices, setChoices] = useState<Record<string, Choice>>({})
  /** The send whose Stop dialog is open (a Recent sends row, or a wave on
   *  an issue), and the one whose action is on its way. */
  const [stopping, setStopping] = useState<{
    target: StopTarget
    action: StopAction
  } | null>(null)
  const [stopBusyId, setStopBusyId] = useState<string | null>(null)
  /** The draft whose Delete dialog is open, and the one being deleted. */
  const [deleting, setDeleting] = useState<Draft | null>(null)
  const [confirmShown, confirmClosing] = useClosing(confirming)
  const [deleteShown, deleteClosing] = useClosing(deleting)
  const [stopShown, stopClosing] = useClosing(stopping)
  const [deleteBusyId, setDeleteBusyId] = useState<string | null>(null)
  const [notice, setNotice] = useState<{
    kind: 'ok' | 'error'
    text: string
  } | null>(null)

  /** A read in progress, and when the last one started: the timer skips a
   *  tick rather than stacking reads, and a tab coming back into view only
   *  rereads when its data is older than a tick. */
  const inFlight = useRef(false)
  const lastStarted = useRef(0)
  /** When each draft's cards here were last brought up to date by a save or
   *  a live read: a full read that started before then is older. */
  const contentAt = useRef<Map<string, number>>(new Map())
  /** The version each draft was last read for because of a note
   *  (`seen` in /api/admin/newsletter/live). */
  const liveSeen = useRef<Map<string, string>>(new Map())
  /** How far the server's clock is ahead of this computer's (ms), from the
   *  last read: the confirm dialog times the waves on the server's clock,
   *  the one the approval uses. */
  const skew = useRef(0)
  const serverNow = () => Date.now() + skew.current

  /** Open the confirm dialog for `choice` on `draft`. */
  function confirm(draft: Draft, choice: Choice) {
    setConfirming({
      draft,
      choice,
      holds: holdsFor(draft, choice),
      schedule:
        typeof choice === 'number'
          ? scheduleFor(draft, choice, serverNow())
          : [],
    })
  }

  /** `quiet` = the timer's own reread: no "Refreshing…" on the button and
   *  skipped while a read is already running. A click or an approval reads
   *  the ordinary way. */
  const load = useCallback(async ({ quiet = false } = {}) => {
    if (quiet && inFlight.current) return
    inFlight.current = true
    const started = Date.now()
    lastStarted.current = started
    if (!quiet) {
      setLoading(true)
      setLoadError(null)
    }
    try {
      const res = await fetch('/api/admin/newsletter', { cache: 'no-store' })
      const body = (await res.json()) as Payload & { error?: string }
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`)
      const at = Date.parse(body.fetchedAt)
      if (!Number.isNaN(at)) skew.current = at - Date.now()
      // ActiveCampaign takes seconds to read, and a draft may have been
      // edited meanwhile: what the page has is then newer than this read.
      const newer = new Set(
        [...contentAt.current]
          .filter(([, at]) => at > started)
          .map(([id]) => id)
      )
      setData(d => ({
        ...body,
        drafts: body.drafts.map(x => {
          const here = d?.drafts.find(y => y.id === x.id)
          return here && newer.has(x.id) ? { ...x, ...contentOf(here) } : x
        }),
      }))
      setLoadError(null)
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : String(err))
    } finally {
      inFlight.current = false
      if (!quiet) setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  // Reread every POLL_MS while the tab is visible, and as soon as it becomes
  // visible again if the data has gone stale meanwhile. A hidden tab reads
  // nothing.
  useEffect(() => {
    let timer = 0
    const tick = () => {
      if (document.visibilityState === 'visible') void load({ quiet: true })
      timer = window.setTimeout(tick, POLL_MS)
    }
    timer = window.setTimeout(tick, POLL_MS)
    const onVisibility = () => {
      if (document.visibilityState !== 'visible') return
      if (Date.now() - lastStarted.current < POLL_MS) return
      void load({ quiet: true })
      window.clearTimeout(timer)
      timer = window.setTimeout(tick, POLL_MS)
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [load])

  /** Approve: `confirmed` = the ids of the warnings ticked in the dialog.
   *  Only an answer that says so counts as "not sent"; anything unclear
   *  (no answer, a gateway error, a 202) may mean the send is scheduled, so
   *  the page says not to press again and rereads the lists either way. */
  async function send(
    draft: Draft,
    choice: Choice,
    confirmed: string[],
    override: string | null
  ) {
    if (!draft.listId) return
    // Every wave from the chosen one to the last, as the page lists them.
    const waves =
      typeof choice === 'number'
        ? (draft.waves?.waves ?? []).filter(w => w.wave >= choice)
        : []
    if (typeof choice === 'number' && waves[0]?.wave !== choice) return
    setConfirming(null)
    setBusyId(draft.id)
    setNotice(null)
    let res: Response | null = null
    let body: {
      error?: string
      problems?: string[]
      campaignId?: string
      name?: string
      sendAt?: string
      expected?: number | null
      held?: boolean
      sendingNow?: boolean
      approver?: string
      scheduled?: Array<{
        wave: number
        waves: number
        campaignId: string
        sendAt: string
        expected: number | null
        held: boolean
        sendingNow: boolean
      }>
      notes?: string[]
      needsConfirmation?: boolean
      warnings?: SendWarning[]
      needsOverride?: boolean
      holds?: string[]
      locked?: boolean
      maybeScheduled?: boolean
      notSent?: boolean
    } = {}
    try {
      res = await fetch('/api/admin/newsletter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          campaign: draft.id,
          list: draft.listId,
          confirmed,
          ...(waves.length
            ? {
                waves: {
                  from: waves[0].wave,
                  n: waves[0].waves,
                  segments: waves.map(w => w.segmentId),
                },
              }
            : {}),
          ...(override ? { override } : {}),
        }),
      })
      body = await res.json().catch(() => ({}))
    } catch {
      // No answer: the request may still have reached the server.
      res = null
    }
    if (res?.status === 401 && body.error === 'reauth') {
      // The session is older than the approval step allows: confirm with
      // Google (one click) and come back to this page.
      window.location.assign('/api/admin/auth/google?next=/admin/newsletter')
      return
    }
    if (res?.status === 200 && body.campaignId) {
      const by = body.approver ? ` by ${body.approver}` : ''
      const scheduled = body.scheduled ?? []
      const what = `“${body.name ?? draft.name}” (${people(body.expected ?? null)})`
      const held = scheduled.filter(s => s.held).map(s => s.wave)
      const first = scheduled[0]
      setNotice({
        kind: 'ok',
        text:
          (scheduled.length > 0
            ? `Approved${by}. ${capitalize(
                wavesLabel(first.wave, scheduled[scheduled.length - 1].wave)
              )} ${scheduled.length === 1 ? 'is' : 'are'} scheduled: ${scheduled
                .map(
                  s =>
                    `wave ${s.wave} at ${waveTimeBoth(s.sendAt)}, ${people(s.expected)}`
                )
                .join(
                  '; '
                )}. Until a wave starts you can cancel it on this page.${
                first.sendingNow
                  ? ` ActiveCampaign started sending wave ${first.wave} straight away (campaign ${first.campaignId}), so it can only be paused or stopped under Recent sends.`
                  : ''
              }${
                held.length
                  ? ` ActiveCampaign is holding wave${held.length === 1 ? '' : 's'} ${held.join(', ')} for its own review first – ${held.length === 1 ? 'it goes' : 'they go'} out once they approve. Don’t approve again.`
                  : ''
              }`
            : body.held
              ? `Approved${by}. ActiveCampaign is holding ${what} for its own review first (campaign ${body.campaignId}) – it goes out once they approve it. Don’t approve it again.`
              : body.sendingNow
                ? `Approved${by}. ActiveCampaign started sending ${what} straight away (campaign ${body.campaignId}), not at ${when(body.sendAt ?? null)}, so it can’t be canceled – only paused or stopped under Recent sends.`
                : `Approved${by}. ${what} is scheduled to send at ${when(body.sendAt ?? null)} (campaign ${body.campaignId}). You can cancel it under Recent sends until then.`) +
          (body.notes?.length ? ` ${body.notes.join(' ')}` : ''),
      })
      if (previewId === draft.id && scheduled.length === 0) setPreviewId(null)
    } else if (res?.status === 409 && body.needsConfirmation && body.warnings) {
      // The checks changed since the dialog opened (an edit landed, a date
      // passed): show the current ones and ask again.
      const next = { ...draft, warnings: body.warnings }
      setData(d =>
        d
          ? {
              ...d,
              drafts: d.drafts.map(x => (x.id === draft.id ? next : x)),
            }
          : d
      )
      setNotice({
        kind: 'error',
        text: 'Not sent: the checks changed since you opened the dialog. Look at them again and tick them.',
      })
      setBusyId(null)
      confirm(next, choice)
      return
    } else if (res?.status === 409 && body.needsOverride && body.holds) {
      // The first wave is held (a red verdict, say) and no reason came with
      // it: ask for one, showing what the server holds it for.
      setNotice({
        kind: 'error',
        text: 'Not sent: the first of these waves is held. Give a reason to send them anyway, or wait.',
      })
      setBusyId(null)
      setConfirming({
        draft,
        choice,
        holds: body.holds,
        schedule:
          typeof choice === 'number'
            ? scheduleFor(draft, choice, serverNow())
            : [],
      })
      return
    } else if (res?.status === 409 && body.locked) {
      setNotice({
        kind: 'error',
        text: body.error ?? 'Another approval is running.',
      })
    } else if (
      res != null &&
      ([400, 401, 403, 409, 503].includes(res.status) || body.notSent)
    ) {
      const detail = body.problems?.length
        ? body.problems.join('; ')
        : (body.error ?? `HTTP ${res.status}`)
      setNotice({ kind: 'error', text: `Not sent: ${detail}` })
    } else {
      setNotice({
        kind: 'error',
        text:
          body.maybeScheduled && body.error
            ? body.error
            : `It may have been scheduled anyway: the answer didn’t come back cleanly (${res ? `HTTP ${res.status}` : 'no answer'}). Don’t press Approve again – check Recent sends below, which updates by itself.`,
      })
    }
    // Approve stays off until the lists are read again: until then the page
    // still shows the draft (or its wave) as it was before this answer.
    await load()
    setBusyId(null)
  }

  /** Mail the draft to the signed-in approver alone (ActiveCampaign's test
   *  send), so it can be read and clicked through in a real inbox first. */
  async function sendTest(draft: Draft) {
    setTestingId(draft.id)
    setTestResults(rs => {
      const rest = { ...rs }
      delete rest[draft.id]
      return rest
    })
    try {
      const res = await fetch('/api/admin/newsletter/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          campaign: draft.id,
          message: draft.messageId ?? undefined,
        }),
      })
      const body = (await res.json()) as {
        error?: string
        problems?: string[]
        to?: string
      }
      if (!res.ok || !body.to) {
        throw new Error(
          body.problems?.length
            ? body.problems.join('; ')
            : (body.error ?? `HTTP ${res.status}`)
        )
      }
      setTestResults(rs => ({
        ...rs,
        [draft.id]: {
          kind: 'ok',
          version: draft.version,
          text: `Test sent to ${body.to} only. It arrives in a minute or two as “TEST: ${draft.subject}”.`,
        },
      }))
    } catch (err) {
      setTestResults(rs => ({
        ...rs,
        [draft.id]: {
          kind: 'error',
          text: `Test not sent: ${err instanceof Error ? err.message : String(err)}`,
        },
      }))
    } finally {
      setTestingId(null)
    }
  }

  /** Delete a draft (after the dialog). The lists are read again either
   *  way, so the page shows whether it went. */
  async function removeDraft(draft: Draft) {
    setDeleting(null)
    setDeleteBusyId(draft.id)
    setNotice(null)
    let res: Response | null = null
    let body: { error?: string; problems?: string[]; deleted?: boolean } = {}
    try {
      res = await fetch('/api/admin/newsletter/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ campaign: draft.id }),
      })
      body = await res.json().catch(() => ({}))
    } catch {
      res = null
    }
    if (res?.ok) {
      setNotice({
        kind: 'ok',
        text: body.deleted
          ? `Deleted the draft “${draft.name}”.`
          : `The draft “${draft.name}” was already gone.`,
      })
      if (previewId === draft.id) setPreviewId(null)
    } else {
      setNotice({
        kind: 'error',
        text: res
          ? `Not deleted: ${
              body.problems?.length
                ? body.problems.join('; ')
                : (body.error ?? `HTTP ${res.status}`)
            }`
          : 'No answer came back, so it may or may not have been deleted. The list above updates by itself.',
      })
    }
    await load()
    setDeleteBusyId(null)
  }

  /** Cancel, pause, stop or resume a send from Recent sends or an issue's
   *  waves (after the dialog). Only an answer that says so counts as done or
   *  refused; no answer may mean it worked, so the page says to look and
   *  rereads. */
  async function stopSend(target: StopTarget, action: StopAction) {
    setStopping(null)
    setStopBusyId(target.id)
    setNotice(null)
    let res: Response | null = null
    let body: {
      error?: string
      draftWaiting?: boolean | null
      uncertain?: boolean
      alsoCanceled?: Array<{ campaignId: string; wave: number }>
      laterProblem?: string | null
    } = {}
    try {
      res = await fetch('/api/admin/newsletter/stop', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ campaign: target.id, action }),
      })
      body = await res.json().catch(() => ({}))
    } catch {
      res = null
    }
    if (res?.status === 401 && body.error === 'reauth') {
      window.location.assign('/api/admin/auth/google?next=/admin/newsletter')
      return
    }
    if (res?.ok) {
      const name = `“${target.name}”`
      const also = (body.alsoCanceled ?? []).map(a => a.wave)
      const canceled = target.wave
        ? `${
            also.length
              ? wavesLabel(target.wave.wave, Math.max(...also))
              : `wave ${target.wave.wave}`
          } of “${target.name.replace(/ · wave \d+\/\d+$/, '')}”`
        : name
      setNotice({
        kind: body.laterProblem ? 'error' : 'ok',
        text:
          action === 'cancel'
            ? `Canceled ${canceled}: nobody gets ${also.length ? 'them' : 'it'}.${
                body.draftWaiting === true
                  ? ' Its draft is still waiting above, so it can be approved again.'
                  : body.draftWaiting === false
                    ? ' Its draft went when it was approved, so rebuild the issue to send it again.'
                    : ''
              }${body.laterProblem ? ` ${body.laterProblem}` : ''}`
            : action === 'pause'
              ? `Paused ${name}. Stop it for good or resume it under Recent sends.`
              : action === 'stop'
                ? `Stopped ${name} for good. People who already got it keep it.`
                : `Resumed ${name}: it’s sending again.`,
      })
    } else {
      setNotice({
        kind: 'error',
        text: res
          ? (body.error ?? `HTTP ${res.status}`)
          : 'No answer came back, so it may or may not have worked. Recent sends updates by itself: check it there.',
      })
    }
    // The buttons stay off until Recent sends is read again, so a canceled
    // send never offers "Cancel" a second time.
    await load()
    setStopBusyId(null)
  }

  useEffect(() => {
    function onMessage(e: MessageEvent) {
      if (e.source !== previewFrame.current?.contentWindow) return
      const y = (e.data as { aisafetyPreviewScroll?: unknown } | null)
        ?.aisafetyPreviewScroll
      if (typeof y === 'number' && Number.isFinite(y) && y >= 0)
        previewScroll.current = y
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [])

  function togglePreview(id: string, button: HTMLElement) {
    previewScroll.current = 0
    setPreviewY(0)
    if (previewId && previewId !== id) holdOnScreen(button)
    setPreviewId(previewId === id ? null : id)
  }

  /* ─── The subject, rewritten here (10 Dec 2026) ───
     An issue whose subject is its highlights line can have it rewritten
     (Edit beside Subject). A saved subject no longer follows the cards;
     "Use the automatic subject" takes the edit out again. Pen is shown
     both lines after the send (learn.py). One box open at a time. */
  const [subjectOpenId, setSubjectOpenId] = useState<string | null>(null)
  /** What's typed in the box; null = nothing yet, so it shows the subject as
   *  it is, a change made elsewhere included. */
  const [subjectText, setSubjectText] = useState<string | null>(null)
  const [subjectBusy, setSubjectBusy] = useState(false)
  const [subjectError, setSubjectError] = useState<string | null>(null)

  function toggleSubject(draft: Draft) {
    if (subjectBusy) return
    setSubjectError(null)
    setSubjectText(null)
    setSubjectOpenId(id => (id === draft.id ? null : draft.id))
  }

  /** Save `subject` as the draft's subject, or with null go back to the
   *  one its cards make. */
  async function saveSubject(draft: Draft, subject: string | null) {
    setSubjectBusy(true)
    setSubjectError(null)
    try {
      const res = await fetch('/api/admin/newsletter/subject', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          campaign: draft.id,
          message: draft.messageId ?? undefined,
          subject,
        }),
      })
      const body = (await res.json()) as {
        error?: string
        problems?: string[]
        subject?: string
        subjectEdit?: NonNullable<Draft['subjectEdit']>
        version?: string
      }
      if (!res.ok || !body.subject || !body.subjectEdit) {
        throw new Error(
          body.problems?.length
            ? body.problems.join('; ')
            : (body.error ?? `HTTP ${res.status}`)
        )
      }
      const saved = {
        subject: body.subject,
        subjectEdit: body.subjectEdit,
        version: body.version ?? draft.version,
      }
      setContent(draft.id, saved)
      setSubjectOpenId(null)
      setNotice({
        kind: 'ok',
        text:
          subject === null
            ? `${draft.name}: the subject is the automatic one again, “${saved.subject}”.`
            : `${draft.name}: subject saved, “${saved.subject}”. Pen sees the change once the issue is sent.`,
      })
      // The send checks read the subject: read them again.
      void load({ quiet: true })
    } catch (err) {
      setSubjectError(err instanceof Error ? err.message : String(err))
    } finally {
      setSubjectBusy(false)
    }
  }

  /** Bring what the page has of a draft up to date. */
  function setContent(draftId: string, content: Partial<DraftContent>) {
    contentAt.current.set(draftId, Date.now())
    // A save's answer may be older than the last live read: look again.
    liveSeen.current.delete(draftId)
    setData(d =>
      d
        ? {
            ...d,
            drafts: d.drafts.map(x =>
              x.id === draftId ? { ...x, ...content } : x
            ),
          }
        : d
    )
    // A warning goes with its card.
    const { cards } = content
    if (cards)
      setAlerts(a => {
        const left = withoutGone(a[draftId], cards)
        return left && left !== a[draftId] ? { ...a, [draftId]: left } : a
      })
  }

  /** A reorder or a text edit was written into the draft: keep the cards
   *  (the preview reloads by itself, below), say so (an empty `text` = an
   *  autosave, which reports inside the editor instead). */
  function draftChanged(
    draftId: string,
    cards: CardGroup[],
    text: string,
    removed?: RemovedCard[],
    removedSections?: RemovedSection[],
    subject?: string,
    version?: string | null
  ) {
    setContent(draftId, {
      cards,
      ...(removed ? { removed } : {}),
      ...(removedSections ? { removedSections } : {}),
      // A highlights subject follows the cards in the email.
      ...(subject ? { subject } : {}),
      ...(version ? { version } : {}),
    })
    if (text) setNotice({ kind: 'ok', text })
    // A saved edit can settle a changed listing (or not), and so does a card
    // removed or put back: check again.
    if (text || removed) recheckListings(draftId)
  }

  /* ─── The open preview stays live (24 Dec 2026) ───
     It follows the draft's version, whoever changed it: a save on this page,
     an edit on someone else's computer (asked for every few seconds), or a
     rebuild by Pen (seen on the next full read). */

  const previewed = data?.drafts.find(d => d.id === previewId) ?? null

  // Reload the frame where the reader was, once per change.
  const frameShows = useRef<{ id: string; version: string } | null>(null)
  const previewedId = previewed?.id ?? null
  const previewedVersion = previewed?.version ?? null
  useEffect(() => {
    const was = frameShows.current
    frameShows.current =
      previewedId && previewedVersion
        ? { id: previewedId, version: previewedVersion }
        : null
    if (!was || was.id !== previewedId || was.version === previewedVersion)
      return
    setPreviewY(previewScroll.current)
    setPreviewNonce(n => n + 1)
  }, [previewedId, previewedVersion])

  // A rebuild replaces the draft with a new one of the same name: the open
  // preview moves over to it.
  const previewedIssue = useRef<Pick<Draft, 'name' | 'listId'> | null>(null)
  useEffect(() => {
    if (!previewId || !data) return
    if (previewed) {
      previewedIssue.current = previewed
      return
    }
    const issue = previewedIssue.current
    const rebuilt = data.drafts.find(
      d => d.name === issue?.name && d.listId === issue?.listId
    )
    if (!rebuilt) return
    setPreviewY(previewScroll.current)
    setPreviewId(rebuilt.id)
  }, [data, previewId, previewed])

  /** Ask whether the previewed draft was edited elsewhere, and take the
   *  change in. A question that fails is only logged: the next one is
   *  seconds away, and the full read says so on the page when
   *  ActiveCampaign or the sign-in is the problem. */
  async function checkLive() {
    if (!previewed?.messageId) return
    const { id, messageId, version } = previewed
    const started = Date.now()
    try {
      const q = new URLSearchParams({ draft: id, m: messageId, have: version })
      const seen = liveSeen.current.get(id)
      if (seen) q.set('seen', seen)
      const res = await fetch(`/api/admin/newsletter/live?${q}`, {
        cache: 'no-store',
      })
      const body = (await res.json()) as {
        error?: string
        changed?: boolean
        noted?: string
        content?: DraftContent
      }
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`)
      if (!body.changed || !body.content || !body.noted) return
      // A save here went through meanwhile, which this may be older than:
      // leave it to the next question.
      if ((contentAt.current.get(id) ?? 0) > started) return
      setContent(id, body.content)
      liveSeen.current.set(id, body.noted)
      // Someone may have settled a changed listing, or put a card back that
      // has something to say (a held one).
      if (
        alertsFor(id).length > 0 ||
        cameIn(previewed.cards ?? [], body.content.cards ?? [])
      )
        void fetchAlerts(previewed)
    } catch (err) {
      console.warn(
        `[newsletter] checking draft ${id} for changes failed: ${err instanceof Error ? err.message : String(err)}`
      )
    }
  }

  const checkLiveRef = useRef(checkLive)
  useEffect(() => {
    checkLiveRef.current = checkLive
  })
  useEffect(() => {
    if (!previewId) return
    let timer = 0
    let asking = false
    let closed = false
    // Stops while the tab is hidden, and asks at once when it's back.
    const ask = async () => {
      if (asking || document.visibilityState !== 'visible') return
      asking = true
      window.clearTimeout(timer)
      await checkLiveRef.current()
      asking = false
      if (!closed) timer = window.setTimeout(ask, LIVE_POLL_MS)
    }
    void ask()
    document.addEventListener('visibilitychange', ask)
    return () => {
      closed = true
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', ask)
    }
  }, [previewId])

  /* ─── Listings that changed since the email was built (9 Oct 2026) ───
     Bryce rarely opens the Queue, so Broom's fixes for listings in a waiting
     email, and any listing edited after the build, show on the draft itself
     with a button each. Read once per draft (an ActiveCampaign read and two
     Airtable reads), again after a Fix, a saved edit, a card removed or put
     back, or Refresh. */
  const [alerts, setAlerts] = useState<Record<string, AlertState>>({})
  const [fixingKey, setFixingKey] = useState<string | null>(null)
  const alertsAsked = useRef<Set<string>>(new Set())
  const alertsTurn = useRef<Map<string, number>>(new Map())

  /** The list on the page stays until the answer is in: the approve dialog
   *  goes by it. Of two checks at once the later one counts, whichever
   *  answers last. */
  const fetchAlerts = useCallback(async (draft: Draft) => {
    alertsAsked.current.add(draft.id)
    const turn = (alertsTurn.current.get(draft.id) ?? 0) + 1
    alertsTurn.current.set(draft.id, turn)
    const answer = (state: AlertState) => {
      if (alertsTurn.current.get(draft.id) === turn)
        setAlerts(a => ({ ...a, [draft.id]: state }))
    }
    setAlerts(a => ({ ...a, [draft.id]: whileChecking(a[draft.id]) }))
    try {
      const q = new URLSearchParams({ draft: draft.id })
      if (draft.messageId) q.set('message', draft.messageId)
      const res = await fetch(`/api/admin/newsletter/changes?${q}`, {
        cache: 'no-store',
      })
      const body = (await res.json()) as {
        alerts?: ListingAlert[]
        error?: string
        problems?: string[]
      }
      if (!res.ok || !body.alerts)
        throw new Error(
          body.problems?.join('; ') ?? body.error ?? `HTTP ${res.status}`
        )
      answer({ status: 'ok', items: body.alerts })
    } catch (err) {
      answer({
        status: 'error',
        error: err instanceof Error ? err.message : String(err),
      })
    }
  }, [])

  useEffect(() => {
    for (const d of data?.drafts ?? [])
      if (checkable(d) && !alertsAsked.current.has(d.id)) void fetchAlerts(d)
  }, [data, fetchAlerts])

  function recheckListings(draftId?: string) {
    if (draftId) alertsAsked.current.delete(draftId)
    else alertsAsked.current.clear()
    // The effect above asks again on the next render of the list.
    setData(d => (d ? { ...d } : d))
  }

  function alertsFor(draftId: string): ListingAlert[] {
    const a = alerts[draftId]
    return a?.status === 'ok' ? a.items : []
  }

  /** Fix one listing: apply Broom's change (when there is one) and rewrite
   *  the card in this email from the listing. */
  async function fixListing(
    draft: Draft,
    alert: ListingAlert,
    queueId: string | null
  ) {
    setFixingKey(`${draft.id}:${alert.key}`)
    setNotice(null)
    try {
      const res = await fetch('/api/admin/newsletter/changes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          campaign: draft.id,
          key: alert.key,
          queue: queueId,
          // What this page listed for that Broom item (the fingerprint that
          // came with its changes): the Fix goes on that, or not at all.
          shown: queueId
            ? (alert.broom.find(b => b.id === queueId)?.shown ?? undefined)
            : undefined,
          message: draft.messageId ?? undefined,
        }),
      })
      const body = (await res.json()) as {
        cards?: CardGroup[]
        alerts?: ListingAlert[]
        applied?: boolean
        cardUpdated?: boolean
        version?: string | null
        note?: string | null
        error?: string
        problems?: string[]
      }
      // Broom's change is no longer the one listed here (412), or the item
      // is not one to apply from here any more (409: decided meanwhile, or
      // left to the Queue): nothing was applied, and the listings are read
      // again so the list says what the row holds now.
      if (res.status === 412 || res.status === 409) recheckListings(draft.id)
      if (!res.ok || !body.cards || !body.alerts)
        throw new Error(
          body.problems?.join('; ') ?? body.error ?? `HTTP ${res.status}`
        )
      const done = [
        body.applied ? 'the listing is fixed' : null,
        body.cardUpdated ? 'this email now says the same' : null,
      ].filter(Boolean)
      setAlerts(a => ({
        ...a,
        [draft.id]: { status: 'ok', items: body.alerts ?? [] },
      }))
      if (body.cardUpdated)
        draftChanged(
          draft.id,
          body.cards,
          '',
          undefined,
          undefined,
          undefined,
          body.version
        )
      setNotice({
        kind: body.note ? 'error' : 'ok',
        text:
          `${alert.title}: ${done.length ? done.join(' and ') : 'nothing to change'}.` +
          (body.note ? ` ${body.note}` : ''),
      })
    } catch (err) {
      setNotice({
        kind: 'error',
        text: `${alert.title}: ${err instanceof Error ? err.message : String(err)}`,
      })
    } finally {
      setFixingKey(null)
    }
  }

  return (
    <div className={adminStyles.editorColumn}>
      <div className={adminStyles.pageHeading}>
        <h1 className={adminStyles.pageTitle}>Newsletters</h1>
        <p className={adminStyles.pageMeta}>
          {data ? (
            <>
              ActiveCampaign read{' '}
              <span className={adminStyles.pageMetaValue}>
                {when(data.fetchedAt)}
              </span>
              {' · '}updates every {Math.round(POLL_MS / 1000)} seconds
            </>
          ) : (
            <>
              <span
                className={`${styles.spinner} ${styles.spinnerSmall}`}
                aria-hidden="true"
              />
              Reading ActiveCampaign…
            </>
          )}{' '}
          <button
            type="button"
            className={styles.button}
            onClick={() => {
              alertsAsked.current.clear()
              void load()
            }}
            disabled={loading}
            style={{ marginLeft: 12, padding: '4px 10px', fontSize: 12 }}
          >
            {loading ? 'Refreshing…' : 'Refresh'}
          </button>
        </p>
      </div>
      <NewsletterAlerts />

      {canSend && (
        <div className={`${adminStyles.notice} ${styles.liveWarning}`}>
          <strong>This sends real emails.</strong> Approving schedules an issue
          to go out a minute later
          {NEWSLETTER_WARMUP
            ? '; an issue that goes out in waves gets all its remaining waves scheduled at once, a day apart'
            : ''}
          .
        </div>
      )}
      {!canSend && (
        <p className={styles.notice}>
          View only: you can open every drafted issue below, but approving and
          sending stays with people who can edit Newsletters.
        </p>
      )}

      {notice && (
        <p
          className={
            notice.kind === 'ok' ? styles.noticeOk : styles.noticeError
          }
        >
          {notice.text}
        </p>
      )}
      {loadError && (
        <p className={styles.noticeError}>
          Could not read ActiveCampaign: {loadError}
        </p>
      )}

      <div className={adminStyles.editorBlock}>
        <div className={adminStyles.editorBlockHeader}>
          <h2 className={adminStyles.editorBlockTitle}>Lined up</h2>
        </div>
        <p className={adminStyles.sectionHint}>
          What Pen would pick up if it drafted each newsletter now. Listings
          already in a draft waiting below aren’t counted.
        </p>
        <div className={styles.lineup}>
          {LINEUP.map(({ key, label, caption, page }) => {
            const section = data?.lineup[key]
            return (
              <div key={key} className={styles.lineupTile}>
                <span className={styles.lineupLabel}>{label}</span>
                {!section ? (
                  <span className={styles.lineupCount}>—</span>
                ) : 'error' in section ? (
                  <span className={styles.noticeError}>{section.error}</span>
                ) : (
                  <LineupCounts
                    section={section}
                    caption={caption}
                    page={page}
                  />
                )}
              </div>
            )
          })}
        </div>
      </div>

      <div className={adminStyles.editorBlock}>
        <div className={adminStyles.editorBlockHeader}>
          <h2 className={adminStyles.editorBlockTitle}>
            {/* Counts only issues that need a press: one whose waves are all
                scheduled, or that already went out, is left out. */}
            Waiting for approval
            {data
              ? ` · ${
                  data.drafts.filter(
                    d =>
                      !d.alreadySent && !approvalState(d, choices[d.id]).going
                  ).length
                }`
              : ''}
          </h2>
        </div>
        <p className={adminStyles.sectionHint}>
          Issues the pipeline has drafted from Pen.
          {NEWSLETTER_WARMUP &&
            ' During the warm-up a big list goes out in waves: one approval schedules them all, a day apart, and the send watcher cancels the rest if a wave’s 18-hour check comes back red. The draft stays here until its last wave has gone.'}
        </p>
        {/* The first read takes several seconds; say so where the drafts
            will appear, not only in the small line at the top (Bryce, 16
            Sept 2026: "make this more obvious"). */}
        {!data && loading && !loadError && (
          <div className={styles.loading} role="status" aria-live="polite">
            <span className={styles.spinner} aria-hidden="true" />
            <div>
              <strong>Reading ActiveCampaign…</strong>
              <span className={styles.loadingNote}>
                Drafts waiting for approval and recent sends appear here in a
                few seconds.
              </span>
            </div>
          </div>
        )}
        {data && data.drafts.length === 0 && !loading && (
          <p className={styles.notice}>
            Nothing waiting. A draft appears here when the pipeline finishes an
            issue.
          </p>
        )}
        {data?.drafts.map(draft => {
          const { ok, clean, choice, approvable, going, waiting, held } =
            approvalState(draft, choices[draft.id])
          const last = draft.waves?.waves.length ?? 0
          const cardsUnsaved = unsavedId === draft.id
          const canEditSubject =
            data.canSend && draft.editable && draft.subjectEdit != null
          const subjectOpen = canEditSubject && subjectOpenId === draft.id
          const subjectClean = cleanText(subjectText ?? draft.subject)
          // Typed but not saved: a test copy or an approval now would go
          // out with the old subject, so those wait, as for card edits.
          const subjectPending =
            subjectOpen && (subjectBusy || subjectClean !== draft.subject)
          const subjectSavable =
            subjectClean !== '' &&
            subjectClean.length <= MAX_SUBJECT &&
            // Saving the automatic line as it stands would only freeze it.
            (subjectClean !== draft.subject ||
              draft.subjectEdit?.edited === true)
          const unsaved = cardsUnsaved || subjectPending
          const result = testResults[draft.id] ?? null
          const editedSinceTest =
            result?.kind === 'ok' && result.version !== draft.version
          return (
            <div key={draft.id} className={adminStyles.editorBlock}>
              <div className={adminStyles.editorBlockHeader}>
                <h3 className={adminStyles.editorBlockTitle}>{draft.name}</h3>
                <span
                  className={
                    held || (waiting && !going)
                      ? styles.statusWait
                      : approvable || going
                        ? styles.statusOk
                        : styles.statusBad
                  }
                >
                  {draft.alreadySent
                    ? 'Already sent'
                    : held && typeof choice === 'number'
                      ? `${capitalize(wavesLabel(choice, last))} held`
                      : approvable
                        ? 'Verified'
                        : going
                          ? 'Scheduled'
                          : waiting
                            ? 'Next waves waiting'
                            : 'Cannot send'}
                </span>
              </div>
              <p className={styles.draftMeta}>
                {draft.abTest ? (
                  <>
                    <span>
                      A/B test, half A{' '}
                      <span className={styles.draftMetaValue}>
                        {draft.abTest.a.subject}
                      </span>
                      {draft.abTest.a.preview && ` · ${draft.abTest.a.preview}`}
                    </span>
                    <span>
                      Half B{' '}
                      <span className={styles.draftMetaValue}>
                        {draft.abTest.b.subject}
                      </span>
                      {draft.abTest.b.preview && ` · ${draft.abTest.b.preview}`}
                    </span>
                  </>
                ) : (
                  <>
                    <span>
                      Subject{' '}
                      <span className={styles.draftMetaValue}>
                        {draft.subject}
                      </span>
                      {draft.subjectEdit?.edited && (
                        <span className={styles.rowEdited}> · edited</span>
                      )}
                      {canEditSubject && (
                        <>
                          {' '}
                          <button
                            type="button"
                            className={styles.rowButton}
                            disabled={subjectBusy}
                            aria-expanded={subjectOpen}
                            aria-label={`${subjectOpen ? 'Close' : 'Edit'} the subject of ${draft.name}`}
                            onClick={() => toggleSubject(draft)}
                          >
                            {subjectOpen ? 'Close' : 'Edit'}
                          </button>
                        </>
                      )}
                    </span>
                    {draft.preview && (
                      <span>
                        Preview{' '}
                        <span className={styles.draftMetaValue}>
                          {draft.preview}
                        </span>
                      </span>
                    )}
                  </>
                )}
                <span>
                  To{' '}
                  <span className={styles.draftMetaValue}>
                    {draft.listName ??
                      (draft.listId ? `list ${draft.listId}` : 'no list')}
                  </span>
                  {draft.activeContacts != null && (
                    <>
                      {' '}
                      ·{' '}
                      <span className={styles.draftMetaValue}>
                        {draft.activeContacts}
                      </span>{' '}
                      active contact{draft.activeContacts === 1 ? '' : 's'}
                    </>
                  )}
                </span>
                <span>
                  From{' '}
                  <span className={styles.draftMetaValue}>
                    {draft.fromName} &lt;{draft.fromEmail}&gt;
                  </span>
                </span>
                <span>
                  Drafted{' '}
                  <span className={styles.draftMetaValue}>
                    {when(draft.createdAt)}
                  </span>
                </span>
                <span className={styles.muted}>campaign {draft.id}</span>
              </p>
              {subjectOpen && (
                <div className={styles.fitEditor}>
                  <div className={styles.fieldBlock}>
                    <label className={styles.fitLabel}>
                      Subject
                      <GrowingTextarea
                        value={subjectText ?? draft.subject}
                        autoFocus
                        disabled={subjectBusy}
                        onChange={e => setSubjectText(e.target.value)}
                        onKeyDown={e => {
                          // One line: Enter saves, Escape closes.
                          if (e.key === 'Enter') {
                            e.preventDefault()
                            if (subjectSavable && !cardsUnsaved && !subjectBusy)
                              void saveSubject(draft, subjectClean)
                          } else if (e.key === 'Escape' && !subjectBusy) {
                            setSubjectOpenId(null)
                          }
                        }}
                      />
                    </label>
                    <div className={styles.fieldActions}>
                      <button
                        type="button"
                        className={styles.rowButton}
                        disabled={
                          !subjectSavable || cardsUnsaved || subjectBusy
                        }
                        title={
                          cardsUnsaved
                            ? 'Waits for your card edits to save'
                            : undefined
                        }
                        onClick={() => void saveSubject(draft, subjectClean)}
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        className={styles.rowButton}
                        disabled={subjectBusy}
                        onClick={() => setSubjectOpenId(null)}
                      >
                        Cancel
                      </button>
                      {draft.subjectEdit?.edited && (
                        <button
                          type="button"
                          className={styles.rowButton}
                          disabled={cardsUnsaved || subjectBusy}
                          title={draft.subjectEdit.automatic}
                          onClick={() => void saveSubject(draft, null)}
                        >
                          Use the automatic subject
                        </button>
                      )}
                    </div>
                  </div>
                  <p
                    className={
                      subjectError ||
                      !subjectClean ||
                      subjectClean.length > MAX_SUBJECT
                        ? styles.noticeError
                        : styles.notice
                    }
                    role="status"
                    aria-live="polite"
                  >
                    {subjectError
                      ? `Not saved: ${subjectError}`
                      : subjectBusy
                        ? 'Saving…'
                        : !subjectClean
                          ? 'The subject can’t be empty.'
                          : subjectClean.length > MAX_SUBJECT
                            ? `${subjectClean.length} characters: the most is ${MAX_SUBJECT}.`
                            : `${subjectClean.length} characters. Inboxes show about 40 on a phone and 70 on a computer.${
                                draft.subjectEdit?.edited
                                  ? ''
                                  : ' Once saved, it no longer follows the cards.'
                              }`}
                  </p>
                </div>
              )}
              {draft.alreadySent && (
                <p className={`${styles.noticeError} ${styles.testResult}`}>
                  Already sent as campaign {draft.alreadySent.campaignId} (
                  {draft.alreadySent.status}). Approving it again would send it
                  twice, so Approve stays off.
                </p>
              )}
              {(draft.problems.length > 0 || draft.blocks.length > 0) && (
                <ul className={styles.problems}>
                  {[...draft.problems, ...draft.blocks].map(p => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              )}
              {draft.waves && showWaves(draft.waves) && (
                <WavePanel
                  draftId={draft.id}
                  issue={draft.name}
                  plan={draft.waves}
                  choice={choice}
                  canChoose={data.canSend && clean && !going}
                  onChoose={c => setChoices(cs => ({ ...cs, [draft.id]: c }))}
                  canCancel={data.canSend}
                  stopBusyId={stopBusyId}
                  onCancel={target => setStopping({ target, action: 'cancel' })}
                />
              )}
              {draft.editLock && (
                <p className={`${styles.notice} ${styles.testResult}`}>
                  {draft.editLock}.
                </p>
              )}
              {checkable(draft) && alerts[draft.id] && (
                <ListingChanges
                  state={alerts[draft.id]}
                  canFix={data.canSend}
                  canQueue={canQueue}
                  busyKey={
                    fixingKey?.startsWith(`${draft.id}:`)
                      ? fixingKey.slice(draft.id.length + 1)
                      : null
                  }
                  disabled={fixingKey != null || busyId != null || unsaved}
                  onFix={(alert, queueId) =>
                    void fixListing(draft, alert, queueId)
                  }
                />
              )}
              {draft.warnings.length > 0 && (
                <div className={styles.warnings}>
                  <p className={styles.warningsTitle}>
                    To check before sending (you’ll tick these when you
                    approve):
                  </p>
                  <WarningItems items={draft.warnings} />
                </div>
              )}
              {/* Only on the weeks the email is drawn differently from the
                  last issue sent (Bryce, 12 Nov 2026): the preview can't show
                  how mail apps draw a new design, a test copy can. */}
              {draft.designChangedSince && data.canSend && testTo && (
                <p className={`${styles.notice} ${styles.testResult}`}>
                  The email’s design has changed since{' '}
                  {draft.designChangedSince} went out, so a Send test is worth
                  it before you approve.
                </p>
              )}
              <div className={styles.actions}>
                <button
                  type="button"
                  className={styles.button}
                  onClick={e => togglePreview(draft.id, e.currentTarget)}
                >
                  {previewId === draft.id ? 'Hide preview' : 'Preview'}
                </button>
                {data.canSend && testTo && (
                  <button
                    type="button"
                    className={styles.button}
                    onClick={() => void sendTest(draft)}
                    disabled={
                      !ok || testingId != null || busyId != null || unsaved
                    }
                    title={
                      unsaved
                        ? 'Waits for your edits to save'
                        : `Sends this issue to ${testTo} only`
                    }
                  >
                    {testingId === draft.id ? (
                      'Sending test…'
                    ) : (
                      <>
                        Send test
                        {/* A test of the issue as it is now went out (Bryce,
                            30 Sept 2026); an edit since takes the tick away. */}
                        {result?.kind === 'ok' && !editedSinceTest && (
                          <span className={styles.sentTick}> ✓</span>
                        )}
                      </>
                    )}
                  </button>
                )}
                {data.canSend && !going && (
                  <button
                    type="button"
                    className={styles.buttonPrimary}
                    onClick={() => choice != null && confirm(draft, choice)}
                    disabled={
                      !approvable ||
                      busyId != null ||
                      unsaved ||
                      testingId === draft.id
                    }
                    title={unsaved ? 'Waits for your edits to save' : undefined}
                  >
                    {busyId === draft.id
                      ? 'Scheduling…'
                      : typeof choice === 'number'
                        ? `Approve ${wavesLabel(choice, last)}`
                        : 'Approve & send'}
                  </button>
                )}
                {data.canSend && draft.deletable && (
                  <button
                    type="button"
                    className={`${styles.rowButton} ${styles.deleteButton}`}
                    onClick={() => setDeleting(draft)}
                    disabled={
                      busyId != null ||
                      deleteBusyId != null ||
                      testingId === draft.id ||
                      unsaved
                    }
                    title={
                      unsaved
                        ? 'Waits for your edits to save'
                        : 'Delete this draft'
                    }
                  >
                    {deleteBusyId === draft.id ? 'Deleting…' : 'Delete'}
                  </button>
                )}
              </div>
              {result && (
                <p
                  className={`${
                    result.kind === 'ok' ? styles.noticeOk : styles.noticeError
                  } ${styles.testResult}`}
                  role="status"
                  aria-live="polite"
                >
                  {result.text}
                  {editedSinceTest &&
                    ' The issue has been edited since, so send another test to see the changes.'}
                </p>
              )}
              {/* The preview brings the reorder panel with it (approvers only;
                  no separate button — Bryce, 11 Sept 2026). */}
              <Collapse open={previewId === draft.id}>
                <div className={styles.previewRow}>
                  {data.canSend &&
                    (draft.cards || draft.intro) &&
                    draft.editable && (
                      <div className={styles.reorderSide}>
                        <ReorderPanel
                          key={draft.id}
                          draft={draft}
                          onSaved={(...saved) =>
                            draftChanged(draft.id, ...saved)
                          }
                          onIntroSaved={content =>
                            setContent(draft.id, content)
                          }
                          onUnsavedChange={pending =>
                            setUnsavedId(id =>
                              pending ? draft.id : id === draft.id ? null : id
                            )
                          }
                        />
                      </div>
                    )}
                  <iframe
                    // Only the open preview holds the ref: one that is still
                    // closing must not take it from the one opening.
                    ref={previewId === draft.id ? previewFrame : undefined}
                    title={`Preview of ${draft.subject}`}
                    className={styles.previewFrame}
                    // Links in the email open in a new, ordinary tab (the
                    // preview sets <base target="_blank">). The only script
                    // is the preview's own scroll keeper (the route's CSP
                    // allows nothing else); no allow-same-origin, so it
                    // can't reach this page.
                    sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
                    src={`/api/admin/newsletter/preview?draft=${draft.id}${
                      draft.messageId ? `&m=${draft.messageId}` : ''
                    }&v=${previewNonce}#y=${previewY}`}
                  />
                </div>
              </Collapse>
            </div>
          )
        })}
      </div>

      <div className={adminStyles.editorBlock}>
        <div className={adminStyles.editorBlockHeader}>
          <h2 className={adminStyles.editorBlockTitle}>Recent sends</h2>
        </div>
        {!data && loading && !loadError && (
          <p className={styles.notice}>
            <span
              className={`${styles.spinner} ${styles.spinnerSmall}`}
              aria-hidden="true"
            />
            Reading ActiveCampaign…
          </p>
        )}
        {data && data.recent.length === 0 && (
          <p className={styles.notice}>No sends yet.</p>
        )}
        {data && data.recent.length > 0 && (
          <div className={styles.tableScroll}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Issue</th>
                  <th>Sent</th>
                  <th className={styles.num}>Sent to</th>
                </tr>
              </thead>
              {/* One body per issue, so the alternating shade covers an
                  issue's waves together. */}
              {groupRecent(data.recent).map(rows => (
                <tbody key={rows[0].group}>
                  <SendRows
                    rows={rows}
                    canSend={data.canSend}
                    stopBusyId={stopBusyId}
                    onStop={(row, action) =>
                      setStopping({ target: rowTarget(row, rows), action })
                    }
                  />
                </tbody>
              ))}
            </table>
          </div>
        )}
        {/* The numbers live in Analytics now (Bryce, 14 Oct 2026); this
            table keeps what's needed while an issue goes out. */}
        {data && data.recent.length > 0 && canAnalytics && (
          <p className={styles.tableNote}>
            Opens, clicks, unsubscribes, bounces, and spam reports for each
            issue are in{' '}
            <a href="/admin/analytics?tab=newsletters">
              Analytics → Newsletters
            </a>
            .
          </p>
        )}
      </div>

      {confirmShown && (
        <ConfirmSend
          // New warnings or holds (after a refused approval) start afresh.
          key={[
            ...confirmShown.draft.warnings.map(w => w.id),
            ...confirmShown.holds,
          ].join(' ')}
          draft={confirmShown.draft}
          choice={confirmShown.choice}
          holds={confirmShown.holds}
          changed={alertsFor(confirmShown.draft.id)}
          schedule={confirmShown.schedule}
          closing={confirmClosing}
          onCancel={() => setConfirming(null)}
          onConfirm={(confirmed, override) =>
            void send(
              confirmShown.draft,
              confirmShown.choice,
              confirmed,
              override
            )
          }
        />
      )}
      {deleteShown && (
        <ConfirmDelete
          draft={deleteShown}
          closing={deleteClosing}
          onCancel={() => setDeleting(null)}
          onConfirm={() => void removeDraft(deleteShown)}
        />
      )}
      {stopShown && (
        <ConfirmStop
          target={stopShown.target}
          action={stopShown.action}
          closing={stopClosing}
          onCancel={() => setStopping(null)}
          onConfirm={() => void stopSend(stopShown.target, stopShown.action)}
        />
      )}
    </div>
  )
}

const keysOf = (groups: CardGroup[]) => groups.map(g => g.cards.map(c => c.key))

/** What the boxes for Pen's own lines and the section heading are called
 *  among a card's other boxes (`title`, `m0`, `desc`…). */
const FIT_BOX = 'fit line'
const NOTE_BOX = 'note line'
const HEADING_BOX = 'heading'

/** The text of a card's boxes as the draft has it, by box. */
function boxesOf(card: CardInfo): Record<string, string> {
  return {
    ...Object.fromEntries(editorFields(card).map(f => [f.name, f.value])),
    [FIT_BOX]: card.fit ?? '',
    [NOTE_BOX]: card.note ?? '',
  }
}

/** The box Pen's line on a funder that takes no applications goes under: in
 *  the email it is the paragraph after the description, or the only text
 *  below the title of a "Recently closed" card. */
const noteAfter = (card: CardInfo) =>
  card.fields.some(f => f.name === 'desc') ? 'desc' : 'title'

function findCard(
  groups: CardGroup[],
  at: { gid: string; key: string } | null
): CardInfo | null {
  return (
    groups.find(g => g.id === at?.gid)?.cards.find(c => c.key === at?.key) ??
    null
  )
}

/** Sets a text box's height to its text. scrollHeight leaves out the
 *  border; offset - client is exactly that. */
function fitToText(el: HTMLTextAreaElement | null) {
  if (!el) return
  el.style.height = 'auto'
  el.style.height = `${el.scrollHeight + el.offsetHeight - el.clientHeight}px`
}

/** A text box that is always as tall as its text, while typing too (Bryce,
 *  7 Oct 2026). It refits when the text is set from outside (As built,
 *  Pen's text), when its width changes, and once the web font has loaded. */
function GrowingTextarea(
  props: Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, 'rows'>
) {
  const ref = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => fitToText(ref.current), [props.value])
  useEffect(() => {
    const el = ref.current
    if (!el) return
    void document.fonts?.ready.then(() => fitToText(el))
    let width = el.clientWidth
    const observer = new ResizeObserver(() => {
      if (el.clientWidth === width) return
      width = el.clientWidth
      fitToText(el)
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  return (
    <textarea {...props} ref={ref} rows={1} className={styles.fitTextarea} />
  )
}

/** The box for a line Pen wrote for the newsletter alone (the site's listing
 *  has no such line), with Pen's text one press away once it differs. */
function PenLineBox({
  label,
  value,
  original,
  autoFocus,
  onChange,
  onBlur,
}: {
  label: string
  value: string
  /** Null for a draft too old to carry it. */
  original: string | null
  autoFocus?: boolean
  onChange: (text: string) => void
  onBlur: () => void
}) {
  return (
    <div className={styles.fieldBlock}>
      <label className={styles.fitLabel}>
        {label}
        <GrowingTextarea
          value={value}
          autoFocus={autoFocus}
          onChange={e => onChange(e.target.value)}
          onBlur={onBlur}
        />
      </label>
      {original !== null && value.trim() !== original.trim() && (
        <div className={styles.fieldActions}>
          <button
            type="button"
            className={styles.rowButton}
            title={original || 'Pen wrote no line for this card'}
            onClick={() => onChange(original)}
          >
            Pen’s text
          </button>
        </div>
      )}
    </div>
  )
}

/** Drag-and-drop ordering of a draft's cards, one list per section (a card
 *  never leaves its section). Saving rewrites the draft inside
 *  ActiveCampaign; nothing is sent. Arrow keys on a focused row are the
 *  keyboard route (Bryce, 11 Sept 2026: no visible arrow buttons). Funding
 *  rows also open an editor for the card's "Consider applying if" line
 *  (Bryce, 16 Sept 2026); that saves on its own, straight into the draft. */
function ReorderPanel({
  draft,
  onSaved,
  onIntroSaved,
  onUnsavedChange,
}: {
  draft: Draft
  onSaved: (
    cards: CardGroup[],
    notice: string,
    removed?: RemovedCard[],
    removedSections?: RemovedSection[],
    /** The draft's subject after the save, when the route gives it: a
     *  highlights subject changes with the cards. */
    subject?: string,
    version?: string
  ) => void
  onIntroSaved: (content: Partial<DraftContent>) => void
  /** True while something here isn't in the draft yet; the page holds Send
   *  test and Approve & send back until it is. */
  onUnsavedChange: (unsaved: boolean) => void
}) {
  /** The draft's cards as this panel last took them in (see "Taking in the
   *  draft" below), and as they are on screen: the same but for cards moved
   *  here and not saved yet. */
  const [taken, setTaken] = useState<CardGroup[]>(draft.cards ?? [])
  const [groups, setGroups] = useState<CardGroup[]>(taken)
  const [drag, setDrag] = useState<{ gid: string; key: string } | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const dirty = JSON.stringify(keysOf(groups)) !== JSON.stringify(keysOf(taken))
  /** The card open in the editor, and the text typed in its boxes: a box
   *  nobody typed in isn't here, and shows the draft's text. */
  const [editing, setEditing] = useState<{ gid: string; key: string } | null>(
    null
  )
  const [values, setValues] = useState<Record<string, string>>({})
  /** The text the last save here wrote, by box, until the draft's answer to
   *  it is taken in. */
  const [savedHere, setSavedHere] = useState<Record<string, string>>({})
  const [savingCard, setSavingCard] = useState(false)
  const [cardError, setCardError] = useState<string | null>(null)
  /** At least one save went through since the editor opened. */
  const [savedOnce, setSavedOnce] = useState(false)
  /** The last "put this title / description on the site" for the open card. */
  const [listing, setListing] = useState<{
    key: string
    field: string
    text: string
    status: 'saving' | 'done' | { error: string }
    /** Something the site write left alone (the grant size filter's
     *  amounts, for a grant size). */
    note?: string
  } | null>(null)
  /** The open card's Link box (9 Dec 2026): what's typed, and where the
   *  card links now (null while it's being looked up, or when it isn't a
   *  link). */
  const [linkText, setLinkText] = useState('')
  const [linkUrl, setLinkUrl] = useState<string | null>(null)
  const [linkStatus, setLinkStatus] = useState<
    null | 'loading' | 'saving' | 'saved' | { error: string }
  >(null)
  /** The link the Link box is about, so an answer for a card the editor
   *  has since left is dropped. */
  const linkFor = useRef<string | null>(null)
  /** The save in flight (text saves itself — Bryce, 25 Sept 2026 — so a
   *  second one waits for it rather than racing it). */
  const inFlight = useRef<Promise<boolean> | null>(null)
  /** The card waiting on the Remove dialog. */
  const [removing, setRemoving] = useState<{
    gid: string
    card: CardInfo
  } | null>(null)
  const [removeShown, removeClosing] = useClosing(removing)
  /** Whether that card's listing can be kept out of every issue: only a
   *  listing can, and Funding has no Newsletter hold. */
  const canNever =
    removeShown != null &&
    RECORD_KEY_RE.test(removeShown.card.key) &&
    ['Events', 'Training'].includes(splitIssueName(draft.name).newsletter ?? '')
  /** The section waiting on its Remove dialog (2 Dec 2026). */
  const [removingSection, setRemovingSection] = useState<CardGroup | null>(null)
  const [sectionShown, sectionClosing] = useClosing(removingSection)
  /** A removal or a put back in flight, or how the last one went (said in
   *  the panel); `undo` = the card just removed, `undoSection` the section
   *  just removed, which the line offers to put back. */
  const [removeNote, setRemoveNote] = useState<{
    kind: 'busy' | 'ok' | 'error'
    text: string
    undo?: { gid: string; key: string; title: string }
    undoSection?: { gid: string; label: string }
  } | null>(null)
  const removeBusy = removeNote?.kind === 'busy'
  /** The cards taken out of this draft, oldest first (Put back, 29 Oct
   *  2026: Bryce may change his mind well after removing one). */
  const removed = draft.removed ?? []
  /** The sections taken out of this draft, oldest first (2 Dec 2026, Bryce:
   *  "I need to be able to delete an entire section"). */
  const removedSecs = draft.removedSections ?? []
  /** The section whose heading is open in its editor, and the text in its
   *  box (Bryce, 2 Dec 2026: "we need to be able to edit the header to newly
   *  announced / newly added"). Saves itself like card text. Null text =
   *  nothing typed, as for a card's boxes. */
  const [headingOpen, setHeadingOpen] = useState<string | null>(null)
  const [headingText, setHeadingText] = useState<string | null>(null)
  const [savingHeading, setSavingHeading] = useState(false)
  const [headingError, setHeadingError] = useState<string | null>(null)
  /** At least one heading save went through since its editor opened. */
  const [headingSavedOnce, setHeadingSavedOnce] = useState(false)

  /** The intro's box (Bryce, 30 Dec 2026: "please make the intro paragraph
   *  editable"): open or not, the text typed in it (null = nothing typed),
   *  and the draft's text as this panel last took it in. Saves itself like
   *  card text. */
  const [introOpen, setIntroOpen] = useState(false)
  const [introTyped, setIntroTyped] = useState<Intro | null>(null)
  const [introTaken, setIntroTaken] = useState<Intro>(draft.intro?.value ?? [])
  /** What the last save sent: never sent twice, whatever came back. */
  const [introSent, setIntroSent] = useState<Intro | null>(null)
  const [savingIntro, setSavingIntro] = useState(false)
  const [introError, setIntroError] = useState<string | null>(null)
  /** At least one intro save went through since its editor opened. */
  const [introSavedOnce, setIntroSavedOnce] = useState(false)
  const introNow = draft.intro?.value ?? NO_INTRO
  if (!savingIntro && !sameIntro(introNow, introTaken)) {
    // Rewritten on someone else's computer: typed text not saved yet stays.
    setIntroTaken(introNow)
    setIntroSent(null)
    if (introTyped !== null && sameIntro(introTyped, introTaken))
      setIntroTyped(null)
  }

  /* ─── Taking in the draft (24 Dec 2026) ───
     The draft changes under this panel when a save here is answered, and
     when someone else edits it on their computer. Either way the panel takes
     it in, except what has been done here and isn't saved yet: moved cards
     and typed text stay (newsletter-take-in.ts). Before this the panel kept
     its own copy, and took the other person's new order for a card moved
     here: it saved the old order back over theirs. Waits for a drag or a
     save to finish; the save's answer carries the other's change too. */
  const settled =
    !drag &&
    !saving &&
    !savingCard &&
    !savingHeading &&
    !removeBusy &&
    linkStatus !== 'saving'
  if (settled && draft.cards && draft.cards !== taken) {
    const now = draft.cards
    setTaken(now)
    setGroups(takeInCards(taken, groups, now))
    setSavedHere({})
    if (editing) {
      const before = findCard(taken, editing)
      const after = findCard(now, editing)
      if (!after) setEditing(null)
      else if (before)
        setValues(
          keepTyped(
            values,
            { ...boxesOf(before), ...savedHere },
            boxesOf(after)
          )
        )
    }
    if (headingOpen) {
      const before = taken.find(g => g.id === headingOpen)?.heading
      const after = now.find(g => g.id === headingOpen)?.heading
      if (!after) setHeadingOpen(null)
      else if (before && headingText !== null) {
        const kept = keepTyped(
          { [HEADING_BOX]: headingText },
          { [HEADING_BOX]: before.value, ...savedHere },
          { [HEADING_BOX]: after.value }
        )
        setHeadingText(kept[HEADING_BOX] ?? null)
      }
    }
    // An order refused because a card had come or gone: try again with the
    // cards there are.
    if (error && JSON.stringify(keysOf(taken)) !== JSON.stringify(keysOf(now)))
      setError(null)
  }

  // Chrome doesn't always fire dragend on a row React moved in the DOM while
  // it was being dragged, which left that row dimmed after the drop (Bryce,
  // 16 Sept 2026). So any end of a drag clears the state: dragend or a drop
  // anywhere in the window, the first mouse movement afterwards (no mouse
  // events arrive during a drag), or a second without a dragover (the
  // browser fires one every ~350 ms for as long as a drag is in progress).
  useEffect(() => {
    if (!drag) return
    const clear = () => setDrag(null)
    let timer = window.setTimeout(clear, 1000)
    const tick = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(clear, 1000)
    }
    window.addEventListener('dragend', clear)
    window.addEventListener('drop', clear)
    window.addEventListener('mousemove', clear)
    window.addEventListener('dragover', tick)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('dragend', clear)
      window.removeEventListener('drop', clear)
      window.removeEventListener('mousemove', clear)
      window.removeEventListener('dragover', tick)
    }
  }, [drag])

  const editingCard = findCard(groups, editing)

  /** The boxes that differ from the card as the draft has it. */
  function changesFor(card: CardInfo) {
    const fields: Record<string, string> = {}
    for (const f of editorFields(card)) {
      const v = cleanText(values[f.name] ?? f.value)
      if (v !== f.value) fields[f.name] = v
    }
    const penLine = (box: string, now: string | null) => {
      const typed = values[box]?.trim()
      return now !== null && typed !== undefined && typed !== now.trim()
        ? typed
        : undefined
    }
    return {
      fields,
      fit: penLine(FIT_BOX, card.fit),
      note: penLine(NOTE_BOX, card.note),
    }
  }

  const pending = editingCard ? changesFor(editingCard) : null
  const pendingKey =
    pending &&
    (Object.keys(pending.fields).length > 0 ||
      pending.fit !== undefined ||
      pending.note !== undefined)
      ? JSON.stringify(pending)
      : ''
  const emptyField =
    (editingCard &&
      pending &&
      editingCard.fields.find(
        f => f.name in pending.fields && !pending.fields[f.name] && !f.added
      )) ||
    null

  /** Write the open card's changed text into the draft. Resolves true when
   *  there was nothing to save or the save went through. */
  async function saveCard(): Promise<boolean> {
    if (inFlight.current) await inFlight.current
    if (!editing || !editingCard) return true
    const { fields, fit, note } = changesFor(editingCard)
    if (
      Object.keys(fields).length === 0 &&
      fit === undefined &&
      note === undefined
    )
      return true
    if (emptyField) return false
    const gid = editing.gid
    const key = editing.key
    const run = (async () => {
      setSavingCard(true)
      setCardError(null)
      try {
        const res = await fetch('/api/admin/newsletter/card', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            campaign: draft.id,
            message: draft.messageId ?? undefined,
            group: gid,
            key,
            fields,
            ...(fit !== undefined ? { fit } : {}),
            ...(note !== undefined ? { note } : {}),
          }),
        })
        const body = (await res.json()) as {
          error?: string
          problems?: string[]
          cards?: CardGroup[]
          version?: string
        }
        if (!res.ok || !body.cards) {
          throw new Error(
            body.problems?.length
              ? body.problems.join('; ')
              : (body.error ?? `HTTP ${res.status}`)
          )
        }
        // What's in the boxes stays: it may already be ahead of this save.
        setSavedHere({
          ...fields,
          ...(fit !== undefined ? { [FIT_BOX]: fit } : {}),
          ...(note !== undefined ? { [NOTE_BOX]: note } : {}),
        })
        setSavedOnce(true)
        onSaved(body.cards, '', undefined, undefined, undefined, body.version)
        return true
      } catch (err) {
        setCardError(err instanceof Error ? err.message : String(err))
        return false
      } finally {
        setSavingCard(false)
      }
    })()
    inFlight.current = run
    const ok = await run
    inFlight.current = null
    return ok
  }

  // Saves itself a moment after the typing stops (and at once when a box
  // loses focus, below). The ref holds this render's saveCard, so the timer
  // always saves what's in the boxes now.
  const saveRef = useRef(saveCard)
  useEffect(() => {
    saveRef.current = saveCard
  })
  useEffect(() => {
    if (!pendingKey || savingCard || emptyField) return
    const timer = window.setTimeout(
      () => void saveRef.current(),
      AUTOSAVE_DELAY_MS
    )
    return () => window.clearTimeout(timer)
  }, [pendingKey, savingCard, emptyField])

  async function openEditor(gid: string, card: CardInfo) {
    if (!(await saveCard())) return
    setEditing({ gid, key: card.key })
    setValues({})
    setCardError(null)
    setSavedOnce(false)
    setListing(null)
    setLinkText('')
    setLinkUrl(null)
    setLinkStatus(null)
    linkFor.current = card.link ?? null
    if (card.link) void lookUpLink(card.link)
  }

  /** Where the card's link sends the reader now, for the Link box. */
  async function lookUpLink(href: string) {
    linkFor.current = href
    setLinkStatus('loading')
    try {
      const res = await fetch(
        `/api/admin/newsletter/card?href=${encodeURIComponent(href)}`
      )
      const body = (await res.json()) as { url?: string; error?: string }
      if (linkFor.current !== href) return
      if (!res.ok || !body.url)
        throw new Error(body.error ?? `HTTP ${res.status}`)
      setLinkUrl(body.url)
      setLinkText(body.url)
      setLinkStatus(null)
    } catch (err) {
      if (linkFor.current !== href) return
      setLinkStatus({ error: err instanceof Error ? err.message : String(err) })
    }
  }

  // The open card's link was changed elsewhere: the box follows, unless an
  // address typed here is waiting to be saved.
  const openLink = editingCard?.link ?? null
  const followLink = useRef<(href: string) => void>(() => {})
  useEffect(() => {
    followLink.current = href => {
      if (linkFor.current === href || linkStatus === 'saving') return
      if (linkText === (linkUrl ?? '')) void lookUpLink(href)
      else linkFor.current = href
    }
  })
  useEffect(() => {
    if (openLink) followLink.current(openLink)
  }, [openLink])

  /** Point the open card at the address in the Link box: a new
   *  click-counter link in the draft (newsletter-card-link.ts). Waits for
   *  any text save, as text saves wait for each other. */
  async function saveLink(gid: string, card: CardInfo) {
    const typed = linkText.trim()
    if (!typed || typed === linkUrl) return
    if (inFlight.current) await inFlight.current
    const startedFor = card.link ?? null
    const run = (async () => {
      setLinkStatus('saving')
      try {
        const res = await fetch('/api/admin/newsletter/card', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            campaign: draft.id,
            message: draft.messageId ?? undefined,
            group: gid,
            key: card.key,
            link: typed,
          }),
        })
        const body = (await res.json()) as {
          error?: string
          problems?: string[]
          cards?: CardGroup[]
          version?: string
        }
        if (!res.ok || !body.cards)
          throw new Error(
            body.problems?.length
              ? body.problems.join('; ')
              : (body.error ?? `HTTP ${res.status}`)
          )
        const saved = body.cards
          .find(g => g.id === gid)
          ?.cards.find(c => c.key === card.key)
        onSaved(body.cards, '', undefined, undefined, undefined, body.version)
        if (linkFor.current !== startedFor) return true
        if (saved?.link) await lookUpLink(saved.link)
        if (linkFor.current !== (saved?.link ?? startedFor)) return true
        setLinkStatus('saved')
        return true
      } catch (err) {
        if (linkFor.current !== startedFor) return false
        setLinkStatus({
          error: err instanceof Error ? err.message : String(err),
        })
        return false
      }
    })()
    inFlight.current = run
    await run
    inFlight.current = null
  }

  async function closeEditor() {
    if (await saveCard()) setEditing(null)
  }

  /** "Use this … on the site too": the listing in Airtable gets the line in
   *  the box, read back into the fields the site draws it from (Bryce
   *  decides each time; every line since 9 Dec 2026). `row` is the site's
   *  line (CardField.site), `raw` the box's text. */
  async function pushListing(
    gid: string,
    card: CardInfo,
    field: string,
    row: string,
    raw: string
  ) {
    const text = raw.replace(/\s+/g, ' ').trim()
    if (!text) return
    setListing({ key: card.key, field, text, status: 'saving' })
    try {
      const res = await fetch('/api/admin/newsletter/card', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          campaign: draft.id,
          group: gid,
          key: card.key,
          listing: text,
          listingField: row,
        }),
      })
      const body = (await res.json()) as {
        error?: string
        listing?: { ok: true; note?: string } | { ok: false; reason: string }
      }
      if (!res.ok || !body.listing)
        throw new Error(body.error ?? `HTTP ${res.status}`)
      setListing({
        key: card.key,
        field,
        text,
        status: body.listing.ok ? 'done' : { error: body.listing.reason },
        note: body.listing.ok ? body.listing.note : undefined,
      })
    } catch (err) {
      setListing({
        key: card.key,
        field,
        text,
        status: { error: err instanceof Error ? err.message : String(err) },
      })
    }
  }

  const headingGroup =
    (headingOpen && groups.find(g => g.id === headingOpen)) || null
  const headingClean = cleanText(
    headingText ?? headingGroup?.heading?.value ?? ''
  )
  const pendingHeading =
    headingGroup?.heading && headingClean !== headingGroup.heading.value
      ? headingClean
      : null

  /** Write the open section heading into the draft. Resolves true when
   *  there was nothing to save or the save went through. */
  async function saveHeading(): Promise<boolean> {
    if (inFlight.current) await inFlight.current
    if (!headingGroup || pendingHeading === null) return true
    if (!pendingHeading) return false
    const gid = headingGroup.id
    const heading = pendingHeading
    const run = (async () => {
      setSavingHeading(true)
      setHeadingError(null)
      try {
        const res = await fetch('/api/admin/newsletter/heading', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            campaign: draft.id,
            message: draft.messageId ?? undefined,
            group: gid,
            heading,
          }),
        })
        const body = (await res.json()) as {
          error?: string
          problems?: string[]
          cards?: CardGroup[]
          version?: string
        }
        if (!res.ok || !body.cards) {
          throw new Error(
            body.problems?.length
              ? body.problems.join('; ')
              : (body.error ?? `HTTP ${res.status}`)
          )
        }
        // The box keeps what's in it: it may already be ahead of this save.
        setSavedHere({ [HEADING_BOX]: heading })
        setHeadingSavedOnce(true)
        onSaved(body.cards, '', undefined, undefined, undefined, body.version)
        return true
      } catch (err) {
        setHeadingError(err instanceof Error ? err.message : String(err))
        return false
      } finally {
        setSavingHeading(false)
      }
    })()
    inFlight.current = run
    const ok = await run
    inFlight.current = null
    return ok
  }

  const saveHeadingRef = useRef(saveHeading)
  useEffect(() => {
    saveHeadingRef.current = saveHeading
  })
  useEffect(() => {
    if (!pendingHeading || savingHeading) return
    const timer = window.setTimeout(
      () => void saveHeadingRef.current(),
      AUTOSAVE_DELAY_MS
    )
    return () => window.clearTimeout(timer)
  }, [pendingHeading, savingHeading])

  async function openHeading(g: CardGroup) {
    if (!(await saveHeading())) return
    setHeadingOpen(g.id)
    setHeadingText(null)
    setHeadingError(null)
    setHeadingSavedOnce(false)
  }

  async function closeHeading() {
    if (await saveHeading()) setHeadingOpen(null)
  }

  const introShown = introTyped ?? introNow
  const introEmpty = cleanIntro(introShown).length === 0
  const introPending =
    draft.intro != null &&
    introTyped !== null &&
    !sameIntro(introTyped, introNow) &&
    !(introSent && sameIntro(introTyped, introSent))

  /** Write the intro into the draft. Resolves true when there was nothing to
   *  save or the save went through. */
  async function saveIntro(): Promise<boolean> {
    if (inFlight.current) await inFlight.current
    if (!introPending) return true
    if (introEmpty) return false
    const sent = cleanIntro(introShown)
    const run = (async () => {
      setSavingIntro(true)
      setIntroError(null)
      try {
        const res = await fetch('/api/admin/newsletter/intro', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            campaign: draft.id,
            message: draft.messageId ?? undefined,
            intro: sent,
          }),
        })
        const body = (await res.json()) as Partial<DraftContent> & {
          error?: string
          problems?: string[]
        }
        if (!res.ok || !body.intro) {
          throw new Error(
            body.problems?.length
              ? body.problems.join('; ')
              : (body.error ?? `HTTP ${res.status}`)
          )
        }
        // The box keeps what's in it: it may already be ahead of this save.
        setIntroTaken(body.intro.value)
        setIntroSent(sent)
        setIntroSavedOnce(true)
        onIntroSaved(body)
        return true
      } catch (err) {
        setIntroError(err instanceof Error ? err.message : String(err))
        return false
      } finally {
        setSavingIntro(false)
      }
    })()
    inFlight.current = run
    const ok = await run
    inFlight.current = null
    return ok
  }

  const saveIntroRef = useRef(saveIntro)
  useEffect(() => {
    saveIntroRef.current = saveIntro
  })
  useEffect(() => {
    // A refused text isn't sent again until it changes.
    if (!introPending || introEmpty || savingIntro || introError) return
    const timer = window.setTimeout(
      () => void saveIntroRef.current(),
      AUTOSAVE_DELAY_MS
    )
    return () => window.clearTimeout(timer)
  }, [introTyped, introPending, introEmpty, savingIntro, introError])

  async function toggleIntro() {
    if (introOpen) {
      if (await saveIntro()) setIntroOpen(false)
      return
    }
    setIntroOpen(true)
    setIntroTyped(null)
    setIntroSent(null)
    setIntroError(null)
    setIntroSavedOnce(false)
  }

  function move(gid: string, from: number, to: number) {
    if (from === to) return
    setGroups(gs =>
      gs.map(g => {
        if (g.id !== gid) return g
        const cards = [...g.cards]
        const [card] = cards.splice(from, 1)
        cards.splice(to, 0, card)
        return { ...g, cards }
      })
    )
  }

  /** Live reorder while dragging: the dragged card takes the slot of the
   *  card under the pointer (same section only). */
  function enter(gid: string, key: string) {
    if (!drag || drag.gid !== gid || drag.key === key) return
    const g = groups.find(x => x.id === gid)
    if (!g) return
    const from = g.cards.findIndex(c => c.key === drag.key)
    const to = g.cards.findIndex(c => c.key === key)
    if (from >= 0 && to >= 0) move(gid, from, to)
  }

  /** What to add to a note when a save changed the draft's subject: the
   *  highlights line names and counts the cards in the email (8 Dec 2026). */
  function subjectNote(after: string | undefined): string {
    if (after && after !== draft.subject)
      return ` The subject is now “${after}”.`
    // A subject written on this page doesn't follow the cards.
    return draft.subjectEdit?.edited
      ? ' The subject was written by hand, so it hasn’t changed: check it still fits.'
      : ''
  }

  /** Write the current card order into the draft (moves save themselves —
   *  Bryce, 25 Sept 2026 — so there is no Save order button). Waits for a
   *  text save in flight; keeps the order on screen as it is, so a card
   *  moved while this was saving is saved next. */
  async function saveOrder(): Promise<boolean> {
    if (inFlight.current) await inFlight.current
    const sent = groups
    // Only the sections moved here: someone else may have moved cards in
    // another one a moment ago.
    const order = Object.fromEntries(
      sent
        .map(g => [g.id, g.cards.map(c => c.key)] as const)
        .filter(
          ([gid, keys]) =>
            taken
              .find(g => g.id === gid)
              ?.cards.map(c => c.key)
              .join(' ') !== keys.join(' ')
        )
    )
    const run = (async () => {
      setSaving(true)
      setError(null)
      try {
        const res = await fetch('/api/admin/newsletter/reorder', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            campaign: draft.id,
            message: draft.messageId ?? undefined,
            order,
          }),
        })
        const body = (await res.json()) as {
          error?: string
          problems?: string[]
          cards?: CardGroup[]
          subject?: string
          version?: string
        }
        if (!res.ok || !body.cards) {
          throw new Error(
            body.problems?.length
              ? body.problems.join('; ')
              : (body.error ?? `HTTP ${res.status}`)
          )
        }
        // The draft has the order that was sent; a card moved since is ahead
        // of it and stays where it is.
        setTaken(sent)
        onSaved(
          body.cards,
          '',
          undefined,
          undefined,
          body.subject,
          body.version
        )
        return true
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err))
        return false
      } finally {
        setSaving(false)
      }
    })()
    inFlight.current = run
    const ok = await run
    inFlight.current = null
    return ok
  }

  /** Take a card out of the draft (after the dialog; Bryce, 9 Oct 2026). The
   *  draft's answer is the cards left; the panel says what happened to the
   *  listing's Newsletter tick. Waits for a save in flight, and saves wait
   *  for it. */
  async function removeCard(gid: string, card: CardInfo, never: boolean) {
    setRemoving(null)
    // Its open editor goes with it, unsaved text and all.
    if (editing?.gid === gid && editing.key === card.key) setEditing(null)
    if (inFlight.current) await inFlight.current
    const run = (async () => {
      setRemoveNote({ kind: 'busy', text: `Removing “${card.title}”…` })
      try {
        const res = await fetch('/api/admin/newsletter/remove', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            campaign: draft.id,
            message: draft.messageId ?? undefined,
            group: gid,
            key: card.key,
            // Only that it was chosen: the server sets the listing's
            // Newsletter hold.
            never: never || undefined,
          }),
        })
        const body = (await res.json()) as {
          error?: string
          problems?: string[]
          cards?: CardGroup[]
          removed?: RemovedCard[]
          subject?: string
          version?: string
          tick?: NewsletterTickUpdate
        }
        if (!res.ok || !body.cards) {
          throw new Error(
            body.problems?.length
              ? body.problems.join('; ')
              : (body.error ?? `HTTP ${res.status}`)
          )
        }
        onSaved(
          body.cards,
          '',
          body.removed,
          undefined,
          body.subject,
          body.version
        )
        const tick = body.tick
        const undoable = body.removed?.some(
          r => r.group === gid && r.key === card.key && r.canPutBack
        )
        setRemoveNote({
          kind: 'ok',
          text: `Removed “${card.title}”.${removedNote(tick, never)}${subjectNote(body.subject)}`,
          undo: undoable
            ? { gid, key: card.key, title: card.title }
            : undefined,
        })
        return true
      } catch (err) {
        setRemoveNote({
          kind: 'error',
          text: `“${card.title}” not removed: ${
            err instanceof Error ? err.message : String(err)
          }`,
        })
        return false
      }
    })()
    inFlight.current = run
    await run
    inFlight.current = null
  }

  /** Bring a removed card back where it was (Put back, or Undo in the
   *  Removed line; Bryce, 29 Oct 2026). The draft's answer is the cards with
   *  it back in; the panel says what happened to the Newsletter tick. Waits
   *  for a save in flight, like Remove. */
  async function putBack(
    card: { gid: string; key: string; title: string },
    from: 'undo' | 'list'
  ) {
    if (inFlight.current) await inFlight.current
    const run = (async () => {
      setRemoveNote({ kind: 'busy', text: `Putting back “${card.title}”…` })
      try {
        const res = await fetch('/api/admin/newsletter/put-back', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            campaign: draft.id,
            message: draft.messageId ?? undefined,
            group: card.gid,
            key: card.key,
            from,
          }),
        })
        const body = (await res.json()) as {
          error?: string
          problems?: string[]
          cards?: CardGroup[]
          removed?: RemovedCard[]
          subject?: string
          version?: string
          tick?: NewsletterRetickUpdate
        }
        if (!res.ok || !body.cards) {
          throw new Error(
            body.problems?.length
              ? body.problems.join('; ')
              : (body.error ?? `HTTP ${res.status}`)
          )
        }
        onSaved(
          body.cards,
          '',
          body.removed ?? [],
          undefined,
          body.subject,
          body.version
        )
        setRemoveNote({
          kind: 'ok',
          text: `Put back “${card.title}” where it was.${putBackNote(body.tick)}${subjectNote(body.subject)}`,
        })
        return true
      } catch (err) {
        setRemoveNote({
          kind: 'error',
          text: `“${card.title}” not put back: ${
            err instanceof Error ? err.message : String(err)
          }`,
        })
        return false
      }
    })()
    inFlight.current = run
    await run
    inFlight.current = null
  }

  /** Take a whole section out of the draft, or put one back (2 Dec 2026,
   *  Bryce: "I need to be able to delete an entire section"). The draft's
   *  answer replaces the cards on screen; the panel says what happened to
   *  the cards' Newsletter ticks. Waits for a save in flight, like Remove. */
  async function sectionChange(
    section: { gid: string; label: string },
    how: 'remove' | 'undo' | 'list'
  ) {
    const removing = how === 'remove'
    setRemovingSection(null)
    if (removing) {
      // Its open editors go with it, unsaved text and all.
      if (editing?.gid === section.gid) setEditing(null)
      if (headingOpen === section.gid) setHeadingOpen(null)
    }
    if (inFlight.current) await inFlight.current
    const run = (async () => {
      setRemoveNote({
        kind: 'busy',
        text: `${removing ? 'Removing' : 'Putting back'} the section “${section.label}”…`,
      })
      try {
        const res = await fetch(
          `/api/admin/newsletter/${removing ? 'remove-section' : 'put-back-section'}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              campaign: draft.id,
              message: draft.messageId ?? undefined,
              group: section.gid,
              ...(removing ? {} : { from: how }),
            }),
          }
        )
        const body = (await res.json()) as {
          error?: string
          problems?: string[]
          cards?: CardGroup[]
          removed?: RemovedCard[]
          removedSections?: RemovedSection[]
          subject?: string
          version?: string
          ticks?: SectionTicks
        }
        if (!res.ok || !body.cards) {
          throw new Error(
            body.problems?.length
              ? body.problems.join('; ')
              : (body.error ?? `HTTP ${res.status}`)
          )
        }
        onSaved(
          body.cards,
          '',
          body.removed ?? [],
          body.removedSections ?? [],
          body.subject,
          body.version
        )
        const ticks = body.ticks ?? { changed: 0, failed: [] }
        const n = ticks.changed
        const failed = ticks.failed.length
        const boxes =
          n > 1
            ? `${n} Newsletter boxes`
            : ticks.held || failed
              ? 'One Newsletter box'
              : 'Its card’s Newsletter box'
        setRemoveNote({
          kind: 'ok',
          text:
            (removing
              ? `Removed the section “${section.label}”.${
                  n > 0
                    ? ` ${boxes} in Airtable ${n === 1 ? 'is' : 'are'} unticked, so Pen can use ${n === 1 ? 'it' : 'them'} in a later issue.`
                    : ''
                }${sectionHeldNote(ticks.held ?? 0)}${
                  failed > 0
                    ? ` ${failed === 1 ? 'One Newsletter box' : `${failed} Newsletter boxes`} in Airtable couldn’t be unticked (${ticks.failed[0]}): untick ${failed === 1 ? 'it' : 'them'} there if ${failed === 1 ? 'it' : 'they'} should go in a later issue.`
                    : ''
                }`
              : `Put back the section “${section.label}” where it was.${
                  n > 0
                    ? ` ${boxes} in Airtable ${n === 1 ? 'is' : 'are'} ticked again.`
                    : ''
                }${
                  failed > 0
                    ? ` ${failed === 1 ? 'One Newsletter box' : `${failed} Newsletter boxes`} in Airtable couldn’t be ticked again (${ticks.failed[0]}): tick ${failed === 1 ? 'it' : 'them'} there, or Pen may pick ${failed === 1 ? 'it' : 'them'} for a later issue too.`
                    : ''
                }`) + subjectNote(body.subject),
          undoSection: removing ? section : undefined,
        })
        return true
      } catch (err) {
        setRemoveNote({
          kind: 'error',
          text: `The section “${section.label}” not ${
            removing ? 'removed' : 'put back'
          }: ${err instanceof Error ? err.message : String(err)}`,
        })
        return false
      }
    })()
    inFlight.current = run
    await run
    inFlight.current = null
  }

  // ActiveCampaign sometimes takes 10+ seconds a request; say so rather than
  // leave "Saving…" looking stuck.
  const busy =
    saving || savingCard || savingHeading || savingIntro || removeBusy
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    if (!busy) {
      setSlow(false)
      return
    }
    const timer = window.setTimeout(() => setSlow(true), 6000)
    return () => window.clearTimeout(timer)
  }, [busy])
  const slowNote = slow ? ' ActiveCampaign is answering slowly right now.' : ''

  // Typed text waiting for its autosave, a moved card, or a save in flight:
  // a test copy or an approval sent now would go out without it, so the page
  // waits. Cleared when the panel closes.
  const unsaved =
    Boolean(pendingKey) ||
    pendingHeading !== null ||
    introPending ||
    dirty ||
    saving ||
    savingCard ||
    savingHeading ||
    savingIntro ||
    removeBusy
  const unsavedRef = useRef(onUnsavedChange)
  useEffect(() => {
    unsavedRef.current = onUnsavedChange
  })
  useEffect(() => {
    unsavedRef.current(unsaved)
  }, [unsaved])
  useEffect(() => () => unsavedRef.current(false), [])

  const saveOrderRef = useRef(saveOrder)
  useEffect(() => {
    saveOrderRef.current = saveOrder
  })
  const orderKey = JSON.stringify(keysOf(groups))
  useEffect(() => {
    // Not mid-drag, not while a save runs, and only when the order on screen
    // differs from the draft's.
    if (!dirty || drag || saving || savingCard || removeBusy || error) return
    const timer = window.setTimeout(
      () => void saveOrderRef.current(),
      ORDER_SAVE_DELAY_MS
    )
    return () => window.clearTimeout(timer)
  }, [orderKey, dirty, drag, saving, savingCard, removeBusy, error])

  return (
    <div className={styles.reorder}>
      {draft.intro && (
        <div className={styles.reorderGroup}>
          <div className={styles.reorderGroupHead}>
            <span className={styles.reorderGroupLabel}>
              Intro
              {draft.intro.original !== null && !introOpen && (
                <span className={styles.rowEdited}> · edited</span>
              )}
            </span>
            <button
              type="button"
              className={styles.rowButton}
              disabled={saving}
              aria-expanded={introOpen}
              aria-label={`${introOpen ? 'Close' : 'Edit'} the intro`}
              onClick={() => void toggleIntro()}
            >
              {introOpen ? 'Close' : 'Edit'}
            </button>
          </div>
          <Collapse open={introOpen}>
            <div className={styles.fitEditor}>
              <div className={styles.fieldBlock}>
                <IntroEditor
                  value={introShown}
                  onChange={intro => {
                    setIntroTyped(intro)
                    setIntroError(null)
                  }}
                  onBlur={() => void saveIntroRef.current()}
                >
                  {draft.intro.original !== null &&
                    !sameIntro(introShown, draft.intro.original) && (
                      <button
                        type="button"
                        className={styles.rowButton}
                        title={introText(draft.intro.original)}
                        onClick={() =>
                          setIntroTyped(draft.intro?.original ?? null)
                        }
                      >
                        As built
                      </button>
                    )}
                </IntroEditor>
              </div>
              {introOpen && (
                <p
                  className={
                    introError || introEmpty
                      ? styles.noticeError
                      : styles.notice
                  }
                  role="status"
                  aria-live="polite"
                >
                  {introError
                    ? `Not saved: ${introError}`
                    : introEmpty
                      ? 'Not saved yet: the intro can’t be empty.'
                      : savingIntro
                        ? `Saving…${slowNote}`
                        : introPending
                          ? 'Saves when you pause typing.'
                          : introSavedOnce
                            ? 'All changes saved to the draft.'
                            : 'Changes save by themselves as you type.'}
                </p>
              )}
            </div>
          </Collapse>
        </div>
      )}
      {groups.map(g => (
        <div key={g.id} className={styles.reorderGroup}>
          {groups.length > 1 && (
            <div className={styles.reorderGroupHead}>
              <span className={styles.reorderGroupLabel}>
                {g.label}
                {g.heading?.original != null && headingOpen !== g.id && (
                  <span className={styles.rowEdited}> · edited</span>
                )}
              </span>
              {g.heading && (
                <button
                  type="button"
                  className={styles.rowButton}
                  disabled={saving}
                  aria-expanded={headingOpen === g.id}
                  aria-label={`${
                    headingOpen === g.id ? 'Close' : 'Edit'
                  } the heading “${g.label}”`}
                  onClick={() =>
                    void (headingOpen === g.id
                      ? closeHeading()
                      : openHeading(g))
                  }
                >
                  {headingOpen === g.id ? 'Close' : 'Edit'}
                </button>
              )}
              {g.heading && (
                <button
                  type="button"
                  className={`${styles.rowButton} ${styles.rowIconButton}`}
                  disabled={busy || dirty}
                  aria-label={`Remove the section “${g.label}” from this issue`}
                  title="Remove the whole section from this issue"
                  onClick={() => setRemovingSection(g)}
                >
                  <Icon src="/images/icons/trash.svg" size={16} />
                </button>
              )}
            </div>
          )}
          {g.heading && (
            <Collapse open={headingOpen === g.id}>
              <div className={styles.fitEditor}>
                <div className={styles.fieldBlock}>
                  <label className={styles.fitLabel}>
                    Section heading
                    <GrowingTextarea
                      value={
                        (headingOpen === g.id ? headingText : null) ??
                        g.heading.value
                      }
                      autoFocus
                      onChange={e => setHeadingText(e.target.value)}
                      onBlur={() => void saveHeading()}
                    />
                  </label>
                  {g.heading.original !== null &&
                    headingClean !== g.heading.original && (
                      <div className={styles.fieldActions}>
                        <button
                          type="button"
                          className={styles.rowButton}
                          title={g.heading.original}
                          onClick={() =>
                            setHeadingText(g.heading?.original ?? '')
                          }
                        >
                          As built
                        </button>
                      </div>
                    )}
                </div>
                {headingOpen === g.id && (
                  <p
                    className={
                      headingError || !headingClean
                        ? styles.noticeError
                        : styles.notice
                    }
                    role="status"
                    aria-live="polite"
                  >
                    {headingError
                      ? `Not saved: ${headingError}`
                      : !headingClean
                        ? 'Not saved yet: the heading can’t be empty.'
                        : savingHeading
                          ? `Saving…${slowNote}`
                          : pendingHeading
                            ? 'Saves when you pause typing.'
                            : headingSavedOnce
                              ? 'All changes saved to the draft.'
                              : 'Changes save by themselves as you type.'}
                  </p>
                )}
              </div>
            </Collapse>
          )}
          <ol className={styles.reorderList}>
            {g.cards.map((c, i) => {
              const open = editing?.gid === g.id && editing.key === c.key
              const edited =
                (c.pipelineFit != null && c.fit !== c.pipelineFit) ||
                c.note !== c.pipelineNote ||
                c.fields.some(f => f.original !== null)
              return [
                <li
                  key={c.key}
                  className={`${styles.reorderRow}${
                    drag?.gid === g.id && drag.key === c.key
                      ? ` ${styles.reorderRowDragging}`
                      : ''
                  }`}
                  draggable={!open && !removeBusy}
                  tabIndex={0}
                  aria-label={`${c.title}, position ${i + 1} of ${g.cards.length}. Arrow keys move it.`}
                  onKeyDown={e => {
                    if (e.key === 'ArrowUp' && i > 0) {
                      e.preventDefault()
                      move(g.id, i, i - 1)
                    } else if (
                      e.key === 'ArrowDown' &&
                      i < g.cards.length - 1
                    ) {
                      e.preventDefault()
                      move(g.id, i, i + 1)
                    }
                  }}
                  onDragStart={e => {
                    e.dataTransfer.effectAllowed = 'move'
                    e.dataTransfer.setData('text/plain', c.key)
                    setDrag({ gid: g.id, key: c.key })
                  }}
                  onDragEnter={() => enter(g.id, c.key)}
                  onDragOver={e => e.preventDefault()}
                  onDrop={e => e.preventDefault()}
                  onDragEnd={() => setDrag(null)}
                >
                  <span className={styles.reorderHandle} aria-hidden="true">
                    ⋮⋮
                  </span>
                  <span className={styles.reorderIndex}>{i + 1}</span>
                  {c.logo ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={c.logo}
                      alt=""
                      width={28}
                      height={28}
                      className={styles.reorderLogo}
                      draggable={false}
                    />
                  ) : (
                    <span className={styles.reorderLogo} aria-hidden="true" />
                  )}
                  <span className={styles.reorderTitle}>
                    {c.title}
                    {edited && !open && (
                      <span className={styles.rowEdited}> · edited</span>
                    )}
                  </span>
                  {(c.fields.length > 0 || c.fit !== null) && (
                    <button
                      type="button"
                      className={styles.rowButton}
                      disabled={saving}
                      aria-expanded={open}
                      onClick={() =>
                        void (open ? closeEditor() : openEditor(g.id, c))
                      }
                    >
                      {open ? 'Close' : 'Edit'}
                    </button>
                  )}
                  <button
                    type="button"
                    className={`${styles.rowButton} ${styles.rowIconButton}`}
                    disabled={busy || dirty || g.cards.length === 1}
                    aria-label={`Remove “${c.title}” from this issue`}
                    title={
                      g.cards.length === 1
                        ? 'The only card in its section can’t be removed on its own'
                        : 'Remove from this issue'
                    }
                    onClick={() => setRemoving({ gid: g.id, card: c })}
                  >
                    <Icon src="/images/icons/trash.svg" size={16} />
                  </button>
                </li>,
                <Collapse as="li" key={`${c.key}-edit`} open={open}>
                  <div className={styles.fitEditor}>
                    {editorFields(c).flatMap((f, n) => {
                      const v = (open ? values[f.name] : null) ?? f.value
                      const vPlain = cleanText(v)
                      const onSite =
                        listing?.key === c.key &&
                        listing.field === f.name &&
                        listing.text === vPlain
                          ? listing.status
                          : null
                      const siteWord = f.site ? SITE_WORDS[f.site] : undefined
                      return [
                        <div key={f.name} className={styles.fieldBlock}>
                          <label className={styles.fitLabel}>
                            {f.label}
                            <GrowingTextarea
                              value={v}
                              placeholder={
                                f.slot ? 'Not on this card' : undefined
                              }
                              autoFocus={n === 0}
                              onChange={e =>
                                setValues(vs => ({
                                  ...vs,
                                  [f.name]: e.target.value,
                                }))
                              }
                              onBlur={() => void saveCard()}
                            />
                          </label>
                          {f.hasLink && (
                            <p className={styles.notice}>
                              This text has a link in it; editing it here drops
                              the link.
                            </p>
                          )}
                          {f.original !== null &&
                            vPlain !== f.original.trim() && (
                              <div className={styles.fieldActions}>
                                <button
                                  type="button"
                                  className={styles.rowButton}
                                  title={
                                    f.added
                                      ? 'The card was built without this line'
                                      : f.original
                                  }
                                  onClick={() =>
                                    setValues(vs => ({
                                      ...vs,
                                      [f.name]: f.original ?? '',
                                    }))
                                  }
                                >
                                  {f.added ? 'Take the line out' : 'As built'}
                                </button>
                              </div>
                            )}
                          {siteWord &&
                            RECORD_KEY_RE.test(c.key) &&
                            (f.original !== null || vPlain !== f.value) &&
                            (onSite === 'done' ? (
                              <p className={styles.noticeOk}>
                                ✓ The site’s listing has this {siteWord} now (it
                                shows there in two or three minutes).
                                {listing?.note && ` ${listing.note}`}
                              </p>
                            ) : (
                              <div className={styles.fieldActions}>
                                <button
                                  type="button"
                                  className={styles.rowButton}
                                  disabled={!vPlain || onSite === 'saving'}
                                  onClick={() =>
                                    void pushListing(
                                      g.id,
                                      c,
                                      f.name,
                                      f.site ?? '',
                                      v
                                    )
                                  }
                                >
                                  {onSite === 'saving'
                                    ? 'Updating the site…'
                                    : `Use this ${siteWord} on the site too`}
                                </button>
                                {onSite && typeof onSite === 'object' && (
                                  <span className={styles.noticeError}>
                                    Site not updated: {onSite.error}
                                  </span>
                                )}
                              </div>
                            ))}
                        </div>,
                        c.note !== null && f.name === noteAfter(c) && (
                          <PenLineBox
                            key={NOTE_BOX}
                            label={
                              f.name === 'desc'
                                ? 'Second paragraph'
                                : 'Description'
                            }
                            value={(open ? values[NOTE_BOX] : null) ?? c.note}
                            original={c.pipelineNote}
                            onChange={text =>
                              setValues(vs => ({ ...vs, [NOTE_BOX]: text }))
                            }
                            onBlur={() => void saveCard()}
                          />
                        ),
                      ]
                    })}
                    {c.link && (
                      <div className={styles.fieldBlock}>
                        <label className={styles.fitLabel}>
                          Link
                          <GrowingTextarea
                            value={linkText}
                            placeholder={
                              linkStatus === 'loading'
                                ? 'Looking up where it goes…'
                                : undefined
                            }
                            disabled={
                              linkStatus === 'loading' ||
                              linkStatus === 'saving'
                            }
                            spellCheck={false}
                            onChange={e => {
                              setLinkText(e.target.value)
                              if (linkStatus !== 'saving') setLinkStatus(null)
                            }}
                            onKeyDown={e => {
                              if (e.key === 'Enter') {
                                e.preventDefault()
                                e.currentTarget.blur()
                              }
                            }}
                            onBlur={() => void saveLink(g.id, c)}
                          />
                        </label>
                        <p
                          className={
                            linkStatus && typeof linkStatus === 'object'
                              ? styles.noticeError
                              : styles.notice
                          }
                          role="status"
                          aria-live="polite"
                        >
                          {linkStatus && typeof linkStatus === 'object'
                            ? `Not saved: ${linkStatus.error}`
                            : linkStatus === 'saving'
                              ? 'Saving the link…'
                              : linkStatus === 'saved'
                                ? 'Link saved to the draft; its clicks are still counted. A rebuild goes back to the listing’s own link unless the site has this one too.'
                                : 'The whole card links here. Saves when you leave the box.'}
                        </p>
                        {linkStatus === 'saved' &&
                          linkUrl &&
                          RECORD_KEY_RE.test(c.key) &&
                          (listing?.key === c.key &&
                          listing.field === 'link' &&
                          listing.text === linkUrl &&
                          listing.status === 'done' ? (
                            <p className={styles.noticeOk}>
                              ✓ The site’s listing has this link now (it shows
                              there in two or three minutes).
                            </p>
                          ) : (
                            <div className={styles.fieldActions}>
                              <button
                                type="button"
                                className={styles.rowButton}
                                disabled={
                                  listing?.key === c.key &&
                                  listing.field === 'link' &&
                                  listing.status === 'saving'
                                }
                                onClick={() =>
                                  void pushListing(
                                    g.id,
                                    c,
                                    'link',
                                    'link',
                                    linkUrl
                                  )
                                }
                              >
                                {listing?.key === c.key &&
                                listing.field === 'link' &&
                                listing.status === 'saving'
                                  ? 'Updating the site…'
                                  : 'Use this link on the site too'}
                              </button>
                              {listing?.key === c.key &&
                                listing.field === 'link' &&
                                typeof listing.status === 'object' && (
                                  <span className={styles.noticeError}>
                                    Site not updated: {listing.status.error}
                                  </span>
                                )}
                            </div>
                          ))}
                      </div>
                    )}
                    {c.fit !== null && (
                      <PenLineBox
                        label="Consider applying if"
                        value={(open ? values[FIT_BOX] : null) ?? c.fit}
                        original={c.pipelineFit}
                        autoFocus={c.fields.length === 0}
                        onChange={text =>
                          setValues(vs => ({ ...vs, [FIT_BOX]: text }))
                        }
                        onBlur={() => void saveCard()}
                      />
                    )}
                    <p
                      className={
                        cardError || emptyField
                          ? styles.noticeError
                          : styles.notice
                      }
                      role="status"
                      aria-live="polite"
                    >
                      {cardError
                        ? `Not saved: ${cardError}`
                        : emptyField
                          ? `Not saved yet: the ${emptyField.label.toLowerCase()} can’t be empty.`
                          : savingCard
                            ? `Saving…${slowNote}`
                            : pendingKey
                              ? 'Saves when you pause typing.'
                              : savedOnce
                                ? 'All changes saved to the draft.'
                                : 'Changes save by themselves as you type.'}
                    </p>
                  </div>
                </Collapse>,
              ]
            })}
          </ol>
        </div>
      ))}
      {(removed.length > 0 || removedSecs.length > 0) && (
        <div className={styles.reorderGroup}>
          <div className={styles.reorderGroupLabel}>
            Removed from this issue
          </div>
          <ul className={styles.reorderList}>
            {[...removedSecs].reverse().map(r => (
              <li
                key={`section:${r.group}`}
                className={`${styles.reorderRow} ${styles.removedRow}`}
              >
                <span className={styles.reorderTitle}>
                  {r.label}
                  <span className={styles.removedSection}>
                    {' '}
                    · whole section
                    {r.titles.length > 0 &&
                      `, ${r.titles.length} card${r.titles.length === 1 ? '' : 's'}`}
                  </span>
                </span>
                <button
                  type="button"
                  className={styles.rowButton}
                  disabled={busy || dirty}
                  title={r.titles.join(' · ')}
                  aria-label={`Put the section “${r.label}” back into this issue`}
                  onClick={() =>
                    void sectionChange({ gid: r.group, label: r.label }, 'list')
                  }
                >
                  Put back
                </button>
              </li>
            ))}
            {[...removed].reverse().map(r => {
              const sectionOut = removedSecs.find(s => s.group === r.group)
              return (
                <li
                  key={`${r.group}:${r.key}`}
                  className={`${styles.reorderRow} ${styles.removedRow}`}
                >
                  <span className={styles.reorderTitle}>
                    {r.title}
                    {groups.length + removedSecs.length > 1 && (
                      <span className={styles.removedSection}>
                        {' '}
                        ·{' '}
                        {groups.find(g => g.id === r.group)?.label ??
                          sectionOut?.label ??
                          r.group}
                      </span>
                    )}
                  </span>
                  {r.canPutBack ? (
                    <button
                      type="button"
                      className={styles.rowButton}
                      disabled={busy || dirty || Boolean(sectionOut)}
                      title={
                        sectionOut
                          ? 'Its section is out of this issue: put the section back first'
                          : undefined
                      }
                      aria-label={`Put “${r.title}” back into this issue`}
                      onClick={() =>
                        void putBack(
                          { gid: r.group, key: r.key, title: r.title },
                          'list'
                        )
                      }
                    >
                      Put back
                    </button>
                  ) : (
                    <span
                      className={styles.removedSection}
                      title="Removed before Put back existed (29 October 2026), so its copy wasn’t kept. A rebuild of the issue with --put-back brings it back."
                    >
                      Needs a rebuild to put back
                    </span>
                  )}
                </li>
              )
            })}
          </ul>
        </div>
      )}
      {(error || saving || dirty) && (
        <p
          className={error ? styles.noticeError : styles.notice}
          role="status"
          aria-live="polite"
        >
          {error ? (
            <>
              Order not saved: {error}{' '}
              <button
                type="button"
                className={styles.rowButton}
                onClick={() => {
                  setError(null)
                  void saveOrder()
                }}
              >
                Try again
              </button>
            </>
          ) : saving ? (
            `Saving the new order…${slowNote}`
          ) : (
            'The new order saves in a moment.'
          )}
        </p>
      )}
      {removeNote && (
        <p
          className={
            removeNote.kind === 'error'
              ? styles.noticeError
              : removeNote.kind === 'ok'
                ? styles.noticeOk
                : styles.notice
          }
          role="status"
          aria-live="polite"
        >
          {removeNote.text}
          {removeNote.kind === 'busy' && slowNote}
          {/* Not once it's back in, put back from another computer. */}
          {removeNote.kind === 'ok' &&
            (removed.some(
              r =>
                r.group === removeNote.undo?.gid &&
                r.key === removeNote.undo.key
            ) ||
              removedSecs.some(
                r => r.group === removeNote.undoSection?.gid
              )) && (
              <>
                {' '}
                <button
                  type="button"
                  className={styles.rowButton}
                  disabled={busy || dirty}
                  onClick={() => {
                    const { undo, undoSection } = removeNote
                    if (undo) void putBack(undo, 'undo')
                    else if (undoSection)
                      void sectionChange(undoSection, 'undo')
                  }}
                >
                  Undo
                </button>
              </>
            )}
        </p>
      )}
      {removeShown && (
        <ConfirmRemove
          // Another card starts from the default choice again.
          key={removeShown.card.key}
          question={`Remove “${removeShown.card.title}”${canNever ? '' : ' from this issue'}?`}
          canNever={canNever}
          confirmLabel="Remove card"
          closing={removeClosing}
          onCancel={() => setRemoving(null)}
          onConfirm={never =>
            void removeCard(removeShown.gid, removeShown.card, never)
          }
        />
      )}
      {sectionShown && (
        <ConfirmRemove
          question={`Remove the whole “${sectionShown.label}” section from this issue?`}
          note={`Its heading and ${
            sectionShown.cards.length === 1
              ? `its card (${sectionShown.cards[0].title})`
              : `all ${sectionShown.cards.length} of its cards`
          } come out of this email now, and a rebuild of the issue leaves the section out too. Events and Training cards get their Newsletter box in Airtable unticked, so Pen can put them in a later issue unless they have a Newsletter hold. Put back brings the section back.`}
          confirmLabel="Remove section"
          closing={sectionClosing}
          onCancel={() => setRemovingSection(null)}
          onConfirm={() =>
            void sectionChange(
              { gid: sectionShown.id, label: sectionShown.label },
              'remove'
            )
          }
        />
      )}
    </div>
  )
}

/** The warnings as a list. */
/** The listings in a waiting email that changed since it was built, each
 *  with its button: Fix (apply Broom's change, then update the email) or
 *  Update email (the listing was edited by hand since the build). */
function ListingChanges({
  state,
  canFix,
  canQueue,
  busyKey,
  disabled,
  onFix,
}: {
  state: AlertState
  canFix: boolean
  canQueue: boolean
  busyKey: string | null
  disabled: boolean
  onFix: (alert: ListingAlert, queueId: string | null) => void
}) {
  if (state.status === 'loading')
    return (
      <p className={`${styles.notice} ${styles.testResult}`}>
        Checking this email’s listings against the site…
      </p>
    )
  if (state.status === 'error')
    return (
      <p className={`${styles.noticeError} ${styles.testResult}`}>
        Couldn’t check this email’s listings against the site: {state.error}
      </p>
    )
  if (state.items.length === 0) return null
  const n = state.items.length
  return (
    <div className={styles.warnings}>
      <p className={styles.warningsTitle}>
        {n === 1 ? 'A listing' : `${n} listings`} in this email changed since it
        was built. Fix {n === 1 ? 'it' : 'them'} before sending:
      </p>
      <ul className={styles.changeList}>
        {state.items.map(a => {
          const fix = a.broom.find(b => b.status !== 'Revising') ?? null
          const revising = a.broom.length > 0 && !fix
          const busy = busyKey === a.key
          // Edits saved on the item in the Queue, or a suggestion or a
          // question waiting on it: decided there, where all of it shows.
          const held = fix?.queueOnly ?? null
          return (
            <li key={a.key} className={styles.changeItem}>
              <span className={styles.changeName}>{a.title}</span>
              {a.broom.map(b => (
                <span key={b.id} className={styles.changeLine}>
                  Waiting in the Queue:{' '}
                  {b.changes
                    .map(
                      c =>
                        `${c.field} ${shortDate(c.from)} → ${shortDate(c.to)}`
                    )
                    .join(' · ')}
                  {b.reason && (
                    <span className={styles.muted}> ({b.reason})</span>
                  )}
                </span>
              ))}
              {a.broom.length === 0 &&
                a.changes.map(c => (
                  <span key={c.name} className={styles.changeLine}>
                    {c.label}: the email says “{c.email}”, the site now says “
                    {c.site}”
                  </span>
                ))}
              {a.hold && (
                <span className={styles.changeLine}>
                  Its Newsletter hold is now “{a.hold}”: remove the card, or
                  empty the hold in Airtable.
                </span>
              )}
              {a.note && (
                <span className={`${styles.changeLine} ${styles.muted}`}>
                  {a.note}
                </span>
              )}
              {canFix && (fix || (a.changes.length > 0 && a.updatable)) && (
                <span>
                  <button
                    type="button"
                    className={styles.rowButton}
                    disabled={
                      disabled || (fix != null && !canQueue) || held != null
                    }
                    title={
                      held
                        ? queueOnlyText(held)
                        : fix && !canQueue
                          ? 'Applying this fix needs Queue access'
                          : undefined
                    }
                    onClick={() => onFix(a, fix?.id ?? null)}
                  >
                    {busy
                      ? 'Fixing…'
                      : fix
                        ? 'Fix listing and email'
                        : 'Update email'}
                  </button>
                </span>
              )}
              {canFix && fix && held && (
                <span className={`${styles.changeLine} ${styles.muted}`}>
                  {queueOnlyLead(held)}:{' '}
                  <a className={styles.changeLink} href={queueItemHref(fix.id)}>
                    {QUEUE_ONLY_LINK}
                  </a>
                  .
                </span>
              )}
              {revising && (
                <span className={`${styles.changeLine} ${styles.muted}`}>
                  Fable is revising this fix; it can be applied in a minute.
                </span>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function WarningItems({ items }: { items: SendWarning[] }) {
  return (
    <ul className={styles.warningList}>
      {items.map(w => (
        <li key={w.id}>{w.text}</li>
      ))}
    </ul>
  )
}

/** In-page confirmation for the one irreversible action on this page. It
 *  names what goes out and to how many — for waves, every wave it schedules
 *  with its people and start time (the viewer's own time and UTC). Any
 *  warnings are grouped by kind, and each group needs its own tick; held
 *  waves also need a typed reason before the send button works. */
function ConfirmSend({
  draft,
  choice,
  holds,
  schedule,
  changed = [],
  closing = false,
  onCancel,
  onConfirm,
}: {
  /** Playing its closing animation: shown, but no longer usable. */
  closing?: boolean
  draft: Draft
  /** Listings in the email that changed since it was built, still unfixed:
   *  sending anyway takes its own tick. */
  changed?: ListingAlert[]
  choice: Choice
  /** Why the first wave is held (a red verdict, say); empty when it isn't. */
  holds: string[]
  /** When each wave would start (waveSchedule, worked out as the dialog
   *  opened); empty for the whole list. */
  schedule: WaveSlot[]
  onCancel: () => void
  /** With the ids of every warning, once each group has been ticked, and
   *  the reason typed for held waves. */
  onConfirm: (confirmed: string[], override: string | null) => void
}) {
  const cancelRef = useRef<HTMLButtonElement>(null)
  /** One tick per kind of warning (the server checks every id came back). */
  const groups = WARNING_GROUPS.map(g => ({
    ...g,
    items: draft.warnings.filter(w => w.kind === g.kind),
  })).filter(g => g.items.length > 0)
  const [ticked, setTicked] = useState<Set<string>>(() => new Set())
  const [reason, setReason] = useState('')
  const reasonOk =
    holds.length === 0 || reason.trim().length >= OVERRIDE_MIN_CHARS
  const [changedOk, setChangedOk] = useState(false)
  const allTicked =
    groups.every(g => ticked.has(g.kind)) &&
    reasonOk &&
    (changed.length === 0 || changedOk)
  const waves =
    typeof choice === 'number'
      ? (draft.waves?.waves ?? []).filter(w => w.wave >= choice)
      : []
  const first = waves[0] ?? null
  const label = first ? wavesLabel(first.wave, first.waves) : ''
  const total = waves.reduce<number | null>(
    (n, w) => (n == null || w.count == null ? null : n + w.count),
    0
  )
  const count = first ? total : draft.activeContacts
  const listLabel =
    draft.listName ?? (draft.listId ? `list ${draft.listId}` : '')
  const who =
    count == null
      ? `everyone on ${listLabel}`
      : `${count} contact${count === 1 ? '' : 's'}`
  const spacing = draft.waves?.spacingMinutes ?? 0

  useEffect(() => {
    // Focus lands on Cancel, so a stray Enter never sends.
    cancelRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onCancel])

  return (
    <div
      className={`${styles.overlay} ${closing ? motion.fadeOut : motion.fade}`}
      onClick={onCancel}
      inert={closing}
    >
      <div
        className={`${styles.dialog} ${closing ? motion.riseOut : motion.rise}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-send-title"
        onClick={e => e.stopPropagation()}
      >
        <h2 id="confirm-send-title" className={styles.dialogTitle}>
          {first
            ? waves.length === 1
              ? `Send wave ${first.wave} of “${draft.name}”?`
              : `Send “${draft.name}” in ${label}?`
            : `Send “${draft.name}”?`}
        </h2>
        {/* In the order the inbox shows them: sender, subject, preview line. */}
        <dl className={styles.dialogFacts}>
          <dt>From</dt>
          <dd>
            {draft.fromName} &lt;{draft.fromEmail}&gt;
          </dd>
          {draft.abTest ? (
            // A subject line A/B test: each half of the list, at random.
            (['a', 'b'] as const).map(h => (
              <Fragment key={h}>
                <dt>Half {h.toUpperCase()}</dt>
                <dd>
                  {draft.abTest![h].subject}
                  {draft.abTest![h].preview && (
                    <span className={styles.muted}>
                      {' '}
                      · {draft.abTest![h].preview}
                    </span>
                  )}
                </dd>
              </Fragment>
            ))
          ) : (
            <>
              <dt>Subject</dt>
              <dd>{draft.subject}</dd>
              {draft.preview && (
                <>
                  <dt>Preview</dt>
                  <dd className={styles.muted}>{draft.preview}</dd>
                </>
              )}
            </>
          )}
          <dt>To</dt>
          <dd>
            {listLabel}
            {count != null && (
              <span className={styles.muted}>
                {' '}
                · {count.toLocaleString('en-US')} active contact
                {count === 1 ? '' : 's'}
                {first &&
                  ` in ${waves.length === 1 ? '1 wave' : `${waves.length} waves`}`}
              </span>
            )}
          </dd>
          {/* Every wave this schedules, with when it starts. */}
          {waves.map(w => {
            const at = schedule.find(s => s.wave === w.wave)?.startsAt
            return (
              <Fragment key={w.wave}>
                <dt>Wave {w.wave}</dt>
                <dd>
                  {at != null ? waveTimeBoth(at) : 'time unknown'}
                  <span className={styles.muted}> · {people(w.count)}</span>
                </dd>
              </Fragment>
            )
          })}
        </dl>
        {(groups.length > 0 || holds.length > 0 || changed.length > 0) && (
          <div className={styles.dialogChecks}>
            {changed.length > 0 && (
              <fieldset className={styles.dialogCheck}>
                <legend>Listings changed since this email was built</legend>
                <ul className={styles.warningList}>
                  {changed.map(a => (
                    <li key={a.key}>
                      {a.title}
                      {a.hold && ` (Newsletter hold: ${a.hold})`}
                    </li>
                  ))}
                </ul>
                <label className={styles.checkRow}>
                  <input
                    type="checkbox"
                    checked={changedOk}
                    onChange={e => setChangedOk(e.target.checked)}
                  />
                  Send it as it is anyway
                </label>
              </fieldset>
            )}
            {holds.length > 0 && (
              <fieldset className={styles.dialogCheck}>
                <legend>
                  {first ? `Wave ${first.wave} is held` : 'This send is held'}
                </legend>
                <ul className={styles.warningList}>
                  {holds.map(h => (
                    <li key={h}>{h}</li>
                  ))}
                </ul>
                <label className={styles.fitLabel}>
                  To send it anyway, say why (kept with the send)
                  <GrowingTextarea
                    maxLength={500}
                    value={reason}
                    onChange={e => setReason(e.target.value)}
                  />
                </label>
              </fieldset>
            )}
            {groups.map(g => (
              <fieldset key={g.kind} className={styles.dialogCheck}>
                <legend>{g.title}</legend>
                <WarningItems items={g.items} />
                <label className={styles.checkRow}>
                  <input
                    type="checkbox"
                    checked={ticked.has(g.kind)}
                    onChange={e =>
                      setTicked(t => {
                        const next = new Set(t)
                        if (e.target.checked) next.add(g.kind)
                        else next.delete(g.kind)
                        return next
                      })
                    }
                  />
                  I’ve checked {g.items.length === 1 ? 'this' : 'these'}
                </label>
              </fieldset>
            ))}
          </div>
        )}
        {first && (
          <p className={styles.dialogNote}>
            {waves.length > 1 &&
              `Each wave starts at the time shown, ${durationLabel(spacing)} after the one before. `}
            Until a wave starts you can cancel it on this page (the waves after
            it go too); while it’s sending you can pause or stop it under Recent
            sends. If a wave’s 18-hour check comes back red, the send watcher
            cancels the waves after it. Emails already delivered can’t be
            recalled.
          </p>
        )}
        <div className={styles.dialogActions}>
          <button
            ref={cancelRef}
            type="button"
            className={styles.button}
            onClick={onCancel}
          >
            Cancel
          </button>
          <button
            type="button"
            className={styles.buttonPrimary}
            onClick={() =>
              onConfirm(
                draft.warnings.map(w => w.id),
                holds.length > 0 ? reason.trim() : null
              )
            }
            disabled={!allTicked}
            title={
              allTicked
                ? undefined
                : reasonOk
                  ? 'Tick the checks above first'
                  : 'Say why these waves should go anyway'
            }
          >
            {first ? `Schedule ${label}` : `Send to ${who}`}
          </button>
        </div>
      </div>
    </div>
  )
}

/** The list's waves on an issue: each with its people and, once it has a
 *  campaign, its time and state ("Wave 2 · Fri 9 Oct, 21:30 · 1,002 people
 *  · scheduled"); sent ones with their numbers; Cancel on the ones that
 *  haven't started (the later ones go with it). On a small list the
 *  approver may send to everyone at once instead of in waves. */
function WavePanel({
  draftId,
  issue,
  plan,
  choice,
  canChoose,
  onChoose,
  canCancel,
  stopBusyId,
  onCancel,
}: {
  draftId: string
  /** The issue's name, for the Cancel dialog. */
  issue: string
  plan: WavePlan
  choice: Choice | null
  /** An approver, the draft passes its checks, and nothing is on its way:
   *  the choice between waves and the whole list may be made. */
  canChoose: boolean
  onChoose: (c: Choice) => void
  /** An approver: waves that haven't started get a Cancel button. */
  canCancel: boolean
  stopBusyId: string | null
  onCancel: (target: StopTarget) => void
}) {
  const left =
    plan.active != null ? Math.max(0, plan.active - plan.reached) : null
  const last = plan.waves.length
  return (
    <fieldset className={styles.waves}>
      <legend className={styles.wavesTitle}>
        Warm-up waves
        {plan.waves.length > 0 && (
          <span className={styles.muted}>
            {' '}
            · {plan.active?.toLocaleString('en-US') ?? '?'} active ·{' '}
            {plan.reached.toLocaleString('en-US')} have this issue ·{' '}
            {left?.toLocaleString('en-US') ?? '?'} still to get it
          </span>
        )}
      </legend>
      {plan.error && <p className={styles.noticeError}>{plan.error}</p>}
      {plan.wholeList && plan.next != null && (
        <ul className={styles.waveList}>
          <li className={styles.waveRow}>
            <label className={styles.waveChoice}>
              <input
                type="radio"
                name={`wave-${draftId}`}
                checked={choice === plan.next}
                disabled={!canChoose}
                onChange={() => onChoose(plan.next!)}
              />
              In {wavesLabel(plan.next, last)},{' '}
              {durationLabel(plan.spacingMinutes)} apart
            </label>
          </li>
          <li className={styles.waveRow}>
            <label className={styles.waveChoice}>
              <input
                type="radio"
                name={`wave-${draftId}`}
                checked={choice === 'all'}
                disabled={!canChoose}
                onChange={() => onChoose('all')}
              />
              Everyone on the list at once · {people(plan.active)}
            </label>
          </li>
        </ul>
      )}
      <ul className={styles.waveList}>
        {plan.waves.map(w => {
          const s = w.sent
          const at = s ? (s.scheduledAt ?? s.finishedAt) : null
          const toApprove = plan.next != null && w.wave >= plan.next
          return (
            <li key={w.segmentId} className={styles.waveRow}>
              <span
                className={`${styles.waveLine} ${s || toApprove ? '' : styles.waveLater}`}
              >
                Wave {w.wave}
                {at && (
                  <span title={waveTimeUtc(at)}> · {waveTime(at)}</span>
                )} · {people(w.count)}
                {s && (
                  <span className={waveStatusClass(s.status)}>
                    {' '}
                    · {s.status}
                  </span>
                )}
                {canCancel && s?.canCancel && (
                  <button
                    type="button"
                    className={styles.rowButton}
                    disabled={stopBusyId != null}
                    onClick={() =>
                      onCancel({
                        id: s.campaignId,
                        name: `${issue} · wave ${w.wave}/${w.waves}`,
                        wave: { wave: w.wave, waves: w.waves },
                        scheduledAt: s.scheduledAt,
                        later: plan.waves
                          .filter(x => x.wave > w.wave && x.sent?.canCancel)
                          .map(x => x.wave),
                      })
                    }
                  >
                    {stopBusyId === s.campaignId ? 'Working…' : 'Cancel'}
                  </button>
                )}
              </span>
              {s &&
                s.status !== 'scheduled' &&
                s.status !== 'held for review' && <WaveNumbers sent={s} />}
            </li>
          )
        })}
      </ul>
      {plan.wait && <p className={styles.notice}>{plan.wait}.</p>}
      {plan.blocked && <p className={styles.noticeError}>{plan.blocked}.</p>}
      {plan.holds.map(h => (
        <p key={h} className={styles.warningsTitle}>
          Held: {h}.
        </p>
      ))}
    </fieldset>
  )
}

/** A wave's state in its color: sent and sending green, stopped red, the
 *  rest (scheduled, held, paused) amber. */
function waveStatusClass(status: string): string {
  if (status === 'sent' || status === 'sending') return styles.statusOk
  if (status === 'stopped' || status === 'disabled') return styles.statusBad
  return styles.statusWait
}

/** A wave's numbers once it has started, as the send watcher judges them. */
function WaveNumbers({ sent }: { sent: NonNullable<WaveInfo['sent']> }) {
  const n = (v: number | null) => (v == null ? '?' : v.toLocaleString('en-US'))
  return (
    <p className={styles.waveNumbers}>
      Campaign {sent.campaignId} · {n(sent.sent)} sent · {n(sent.bounces)}{' '}
      bounced · {n(sent.unsubscribes)} unsubscribed · {n(sent.verifiedOpens)}{' '}
      opened · {n(sent.spamComplaints)} spam complaints
      {sent.health && (
        <span
          className={
            sent.health === 'red'
              ? styles.statusBad
              : sent.health === 'amber'
                ? styles.statusWait
                : styles.statusOk
          }
        >
          {' '}
          · watcher: {sent.health}
        </span>
      )}
    </p>
  )
}

/** Consecutive rows of one issue on one list (the server puts them next to
 *  each other). */
function groupRecent(rows: Recent[]): Recent[][] {
  const out: Recent[][] = []
  for (const r of rows) {
    const last = out[out.length - 1]
    if (last && last[0].group === r.group) last.push(r)
    else out.push([r])
  }
  return out
}

const STOP_LABELS: Record<StopAction, string> = {
  cancel: 'Cancel this send',
  pause: 'Pause',
  stop: 'Stop',
  resume: 'Resume',
}

/** One newsletter's numbers in the Lined up block, and the listings behind
 *  them, always shown (Bryce, 25 Nov 2026: no "Show listings" toggle). Each
 *  name opens its card on the live page in a new tab: every site card
 *  carries its record id as an anchor, which ScrollToHash finds once the
 *  page has rendered. Funding has a second number: closing in the next two
 *  weeks. Events and Training name the listings on hold too, uncounted, so
 *  one that starts soon isn't forgotten (24 Dec 2026). */
function LineupCounts({
  section,
  caption,
  page,
}: {
  section: Extract<LineupSection, { items: unknown }>
  caption: string
  page: string
}) {
  const groups: Array<{
    title: string | null
    items: Array<{
      id: string
      name: string
      starts?: string | null
      soon?: boolean
    }>
  }> = [
    { title: section.closing ? 'New' : null, items: section.items },
    { title: 'Closing in the next two weeks', items: section.closing ?? [] },
    { title: 'Held until details are out', items: section.held ?? [] },
  ].filter(g => g.items.length > 0)
  return (
    <>
      <div className={styles.lineupCounts}>
        <div className={styles.lineupStat}>
          <span className={styles.lineupCount}>{section.items.length}</span>
          <span className={styles.lineupSince}>
            {caption}
            {section.since && ` ${section.since}`}
          </span>
        </div>
        {section.closing && (
          <div className={styles.lineupStat}>
            <span className={styles.lineupCount}>{section.closing.length}</span>
            <span className={styles.lineupSince}>
              closing in the next two weeks
            </span>
          </div>
        )}
      </div>
      {groups.length > 0 && (
        <div className={styles.lineupList}>
          {groups.map(g => (
            <div key={g.title ?? 'items'}>
              {g.title && <p className={styles.lineupGroup}>{g.title}</p>}
              <ul>
                {g.items.map(item => (
                  <li key={item.id}>
                    <a
                      href={`https://aisafety.com${page}#${item.id}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Open its card on the site"
                    >
                      {item.name}
                    </a>
                    {item.starts && ` · ${item.starts}`}
                    {item.soon && (
                      <span className={styles.lineupSoon}> · starts soon</span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </>
  )
}

/** One issue's rows in Recent sends. A single whole-list send is one row; an
 *  issue sent in waves gets a row with its total, then a row per wave. Sends
 *  to a test list are dimmed and tagged, so the real ones stand out. */
function SendRows({
  rows,
  canSend,
  stopBusyId,
  onStop,
}: {
  rows: Recent[]
  canSend: boolean
  stopBusyId: string | null
  onStop: (row: Recent, action: StopAction) => void
}) {
  const first = rows[0]
  const waved = rows.length > 1 || rows.some(r => r.wave)
  const { newsletter, issue } = splitIssueName(first.baseName)
  const isTest = first.listNames.some(n => /\btest\b/i.test(n))
  // The list only when it isn't the newsletter's own ("AISafety.com
  // Funding"); a test list's name is in the Test tag's tooltip.
  const otherList =
    first.listNames.length === 0
      ? 'no list'
      : isTest ||
          (first.listNames.length === 1 &&
            first.listNames[0] === `AISafety.com ${newsletter}`)
        ? null
        : first.listNames.join(', ')

  // The issue opens its web version (Bryce, 20 Oct 2026), which shows an
  // issue once a send of it has reached readers on the newsletter's own
  // list (reachedReaders in src/lib/admin/newsletter.ts); before that, or
  // for a test send, the page would only say it isn't online.
  const reached = (r: Recent) =>
    r.status === 'sending' ||
    r.status === 'sent' ||
    ((r.status === 'paused' || r.status === 'stopped') && r.sentTo > 0)
  const webHref =
    !isTest && otherList == null && rows.some(reached)
      ? webPath(first.baseName)
      : null

  const nameParts = (
    <>
      {newsletter && (
        <>
          <span
            className={`${styles.dot} ${NEWSLETTER_DOTS[newsletter] ?? ''}`}
            aria-hidden="true"
          />
          <span className={styles.newsletterName}>{newsletter}</span>
        </>
      )}
      <span className={webHref ? styles.issueLinkText : undefined}>
        {issue}
      </span>
      {isTest && (
        <span
          className={styles.tag}
          title={`Sent to the test list ${first.listNames.join(', ')}`}
        >
          Test
        </span>
      )}
    </>
  )
  const issueCell = (sub: string | null) => (
    <td>
      {webHref ? (
        <a
          href={webHref}
          target="_blank"
          rel="noopener noreferrer"
          className={`${styles.issueName} ${styles.issueLink}`}
          title="Open the web version"
        >
          {nameParts}
        </a>
      ) : (
        <span className={styles.issueName}>{nameParts}</span>
      )}
      {(otherList || sub) && (
        <span className={styles.subline}>
          {[otherList && `to ${otherList}`, sub].filter(Boolean).join(' · ')}
        </span>
      )}
    </td>
  )

  // "sent" needs no word: the date says it. Anything else gets a label.
  const statusLabel = (r: Recent) =>
    r.status === 'sent' ? null : r.status === 'stopped' ||
      r.status === 'disabled' ? (
      <span className={`${styles.pill} ${styles.pillBad}`}>
        {r.status === 'stopped' ? 'Stopped' : 'Disabled'}
      </span>
    ) : r.status === 'held' ? (
      <span
        className={`${styles.pill} ${styles.pillWait}`}
        title="ActiveCampaign is reviewing this send; it goes out once they approve it"
      >
        Held for review
      </span>
    ) : (
      <span
        className={`${styles.pill} ${r.status === 'sending' ? styles.pillOk : styles.pillWait}`}
      >
        {r.status[0].toUpperCase() + r.status.slice(1)}
      </span>
    )
  const sentCell = (r: Recent) => (
    <td>
      <span className={styles.sentLine}>
        {statusLabel(r)}
        {r.status === 'scheduled' ? (
          <span title={when(r.scheduledAt ?? r.scheduledFor)}>
            {whenShort(r.scheduledAt ?? r.scheduledFor)}
            {r.scheduledAt && <Countdown to={r.scheduledAt} />}
          </span>
        ) : (
          r.sentAt && <span title={when(r.sentAt)}>{whenShort(r.sentAt)}</span>
        )}
      </span>
      {r.segmentLost && (
        // A wave's name, but no segment in ActiveCampaign: the approval
        // deletes such a send at once, unless it was cut off first.
        <span className={`${styles.subline} ${styles.statusBad}`}>
          No wave segment:{' '}
          {['sent', 'stopped', 'disabled'].includes(r.status)
            ? 'it went'
            : 'it goes'}{' '}
          to the whole list
        </span>
      )}
      {canSend && r.actions.length > 0 && (
        <span className={styles.rowActions}>
          {r.actions.map(a => (
            <button
              key={a}
              type="button"
              className={styles.rowButton}
              disabled={stopBusyId != null}
              onClick={() => onStop(r, a)}
            >
              {stopBusyId === r.id ? 'Working…' : STOP_LABELS[a]}
            </button>
          ))}
        </span>
      )}
    </td>
  )
  /** A count, its zero dimmed so the numbers that matter stand out. */
  const count = (n: number | null) =>
    n == null ? (
      <span className={styles.muted}>—</span>
    ) : n === 0 ? (
      <span className={styles.muted}>0</span>
    ) : (
      n.toLocaleString('en-US')
    )
  const rowClass = (extra?: string) =>
    [isTest && styles.testRow, extra].filter(Boolean).join(' ') || undefined

  if (!waved) {
    return (
      <tr className={rowClass()}>
        {issueCell(null)}
        {sentCell(first)}
        <td className={styles.num}>{count(first.sentTo)}</td>
      </tr>
    )
  }
  const newestSent = rows
    .map(r => r.sentAt)
    .filter((s): s is string => s != null)
    .sort()
    .pop()
  const waves = first.wave?.waves
  return (
    <>
      <tr className={rowClass(styles.groupRow)}>
        {issueCell(
          `${rows.length} ${rows.length === 1 ? 'send' : 'sends'}${waves ? ` of ${waves} waves` : ''}`
        )}
        <td>
          {newestSent && (
            <span className={styles.sentLine} title={when(newestSent)}>
              {whenShort(newestSent)}
            </span>
          )}
        </td>
        <td className={styles.num}>
          {count(rows.reduce((n, r) => n + r.sentTo, 0))}
        </td>
      </tr>
      {rows.map(r => (
        <tr key={r.id} className={rowClass(styles.waveSubRow)}>
          <td>
            {r.wave ? `Wave ${r.wave.wave} of ${r.wave.waves}` : 'Whole list'}
            <span className={styles.subline}>campaign {r.id}</span>
          </td>
          {sentCell(r)}
          <td className={styles.num}>{count(r.sentTo)}</td>
        </tr>
      ))}
    </>
  )
}

/** " · sends in 8:41", counting down each second; " · going out now"
 *  after; nothing for a send more than two days away. */
function Countdown({ to }: { to: string }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(t)
  }, [])
  const left = Date.parse(to) - now
  // Days away (a send scheduled in ActiveCampaign itself): the due time
  // beside it says enough.
  if (Number.isNaN(left) || left > 48 * 3_600_000) return null
  if (left <= 0)
    return <span className={styles.countdown}> · going out now</span>
  const h = Math.floor(left / 3_600_000)
  const m = Math.floor((left % 3_600_000) / 60_000)
  const s = Math.floor((left % 60_000) / 1000)
  const two = (n: number) => String(n).padStart(2, '0')
  return (
    <span className={styles.countdown}>
      {' '}
      · sends in {h > 0 ? `${h}:${two(m)}` : m}:{two(s)}
    </span>
  )
}

/** Confirmation for a draft's Delete button. Focus starts on "Go back". */
function ConfirmDelete({
  draft,
  closing = false,
  onCancel,
  onConfirm,
}: {
  /** Playing its closing animation: shown, but no longer usable. */
  closing?: boolean
  draft: Draft
  onCancel: () => void
  onConfirm: () => void
}) {
  const backRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    backRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onCancel])
  const midWaves =
    !draft.alreadySent && (draft.waves?.waves.some(w => w.sent) ?? false)
  return (
    <div
      className={`${styles.overlay} ${closing ? motion.fadeOut : motion.fade}`}
      onClick={onCancel}
      inert={closing}
    >
      <div
        className={`${styles.dialog} ${closing ? motion.riseOut : motion.rise}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-delete-title"
        onClick={e => e.stopPropagation()}
      >
        <h2 id="confirm-delete-title" className={styles.dialogTitle}>
          Delete “{draft.name}”?
        </h2>
        <p className={styles.dialogNote}>
          The draft comes off this page and out of ActiveCampaign. Nothing is
          sent. To get it back, have Pen build the issue again.
          {midWaves &&
            ' Waves already sent aren’t affected, but its remaining waves can’t be approved without it.'}
        </p>
        <div className={styles.dialogActions}>
          <button
            ref={backRef}
            type="button"
            className={styles.button}
            onClick={onCancel}
          >
            Go back
          </button>
          <button
            type="button"
            className={styles.buttonPrimary}
            onClick={onConfirm}
          >
            Delete draft
          </button>
        </div>
      </div>
    </div>
  )
}

/** Confirmation for Remove on a card row or a section. An Events or Training
 *  card offers to keep its listing out of every issue (24 Dec 2026): left
 *  unticked, Pen would offer it again each week until it starts. Focus
 *  starts on "Go back". */
function ConfirmRemove({
  question,
  note,
  canNever = false,
  confirmLabel,
  closing = false,
  onCancel,
  onConfirm,
}: {
  question: string
  /** What removing does, in plain words, when that isn't plain already. */
  note?: string
  canNever?: boolean
  confirmLabel: string
  /** Playing its closing animation: shown, but no longer usable. */
  closing?: boolean
  onCancel: () => void
  onConfirm: (never: boolean) => void
}) {
  const [never, setNever] = useState(false)
  const backRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    backRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onCancel])
  return (
    <div
      className={`${styles.overlay} ${closing ? motion.fadeOut : motion.fade}`}
      onClick={onCancel}
      inert={closing}
    >
      <div
        className={`${styles.dialog} ${closing ? motion.riseOut : motion.rise}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-remove-card-title"
        onClick={e => e.stopPropagation()}
      >
        <h2 id="confirm-remove-card-title" className={styles.dialogTitle}>
          {question}
        </h2>
        {note && <p className={styles.dialogNote}>{note}</p>}
        {canNever && (
          <fieldset
            className={styles.dialogChoice}
            aria-labelledby="confirm-remove-card-title"
          >
            {(
              [
                [false, 'Leave it out of this issue'],
                [true, 'Never put it in a newsletter'],
              ] as const
            ).map(([value, text]) => (
              <label key={text} className={styles.checkRow}>
                <input
                  type="radio"
                  name="remove-card-how"
                  checked={never === value}
                  onChange={() => setNever(value)}
                />
                {text}
              </label>
            ))}
          </fieldset>
        )}
        <div className={styles.dialogActions}>
          <button
            ref={backRef}
            type="button"
            className={styles.button}
            onClick={onCancel}
          >
            Go back
          </button>
          <button
            type="button"
            className={styles.buttonPrimary}
            onClick={() => onConfirm(never)}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}

/** Confirmation for a Stop button (Recent sends, or Cancel on an issue's
 *  wave): what the action does to this send, in plain words. Focus starts on
 *  "Go back". */
function ConfirmStop({
  target: row,
  action,
  closing = false,
  onCancel,
  onConfirm,
}: {
  /** Playing its closing animation: shown, but no longer usable. */
  closing?: boolean
  target: StopTarget
  action: StopAction
  onCancel: () => void
  onConfirm: () => void
}) {
  const backRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    backRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onCancel])
  const name = `“${row.name}”`
  // A wave takes the later ones that haven't started with it.
  const later = row.wave ? row.later.filter(w => w > row.wave!.wave) : []
  const waves =
    row.wave && later.length
      ? wavesLabel(row.wave.wave, Math.max(...later))
      : null
  const issue = row.name.replace(/ · wave \d+\/\d+$/, '')
  const text: Record<StopAction, { title: string; body: string; go: string }> =
    {
      cancel: waves
        ? {
            title: `Cancel ${waves} of “${issue}”?`,
            body: `They haven’t gone to anyone yet${
              row.scheduledAt
                ? ` (wave ${row.wave!.wave} is due ${when(row.scheduledAt)})`
                : ''
            }. Canceling deletes them in ActiveCampaign, so nobody gets them: waves go in order, so the ones after wave ${row.wave!.wave} go too. The draft stays, so you can approve them again.`,
            go: `Cancel ${waves}`,
          }
        : {
            title: `Cancel ${name}?`,
            body: `It hasn’t gone to anyone yet${
              row.scheduledAt ? ` (it’s due ${when(row.scheduledAt)})` : ''
            }. Canceling deletes the send in ActiveCampaign, so nobody gets it.${
              row.wave
                ? ' The draft stays, so this wave can be approved again.'
                : ''
            }`,
            go: 'Cancel this send',
          },
      pause: {
        title: `Pause ${name}?`,
        body: 'It stops going out partway. People who already got it keep it. You can then stop it for good or resume it.',
        go: 'Pause sending',
      },
      stop: {
        title: `Stop ${name} for good?`,
        body: `Nobody else gets it; people who already got it keep it. This can’t be undone.${
          row.wave
            ? ' A wave stopped after reaching people ends this issue’s waves: no later wave can be approved.'
            : ''
        }`,
        go: 'Stop for good',
      },
      resume: {
        title: `Resume ${name}?`,
        body: 'It carries on sending to everyone on its list who hasn’t got it yet.',
        go: 'Resume sending',
      },
    }
  const t = text[action]
  return (
    <div
      className={`${styles.overlay} ${closing ? motion.fadeOut : motion.fade}`}
      onClick={onCancel}
      inert={closing}
    >
      <div
        className={`${styles.dialog} ${closing ? motion.riseOut : motion.rise}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-stop-title"
        onClick={e => e.stopPropagation()}
      >
        <h2 id="confirm-stop-title" className={styles.dialogTitle}>
          {t.title}
        </h2>
        <p className={styles.dialogNote}>{t.body}</p>
        <div className={styles.dialogActions}>
          <button
            ref={backRef}
            type="button"
            className={styles.button}
            onClick={onCancel}
          >
            Go back
          </button>
          <button
            type="button"
            className={styles.buttonPrimary}
            onClick={onConfirm}
          >
            {t.go}
          </button>
        </div>
      </div>
    </div>
  )
}
