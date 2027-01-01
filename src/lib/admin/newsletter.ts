/*
  Server-side ActiveCampaign I/O for the newsletter approval page
  (/admin/newsletter).

  The weekly pipeline on Bryce's Mac (~/Newsletter/issue.py) turns a Pen draft
  into an ActiveCampaign DRAFT campaign whose message carries a hidden content
  marker: `<!--aisafety-issue:<checksum>-->`. This module is the other half:
  it lists those drafts, re-checks them exactly the way the pipeline's
  `ac.py verify` does, and on approval schedules the send.

  Guardrails mirrored from ac.py (see ~/Newsletter/PLAN.md "Two verified traps"):
  - the campaign must still be a draft, wired to exactly ONE list (per-list
    one-click unsubscribe depends on it), with one message;
  - the message's marker must be present and match a fresh checksum of its
    HTML — a missing marker means someone saved the email in AC's visual
    designer (which silently wipes code-injected HTML); a mismatch means the
    content changed outside the pipeline. Either way: refuse to send.

  Sending: AC's v1 API has no "send now" for an existing draft, so approval
  creates the sending campaign from the verified message (status 1, sdate
  sendDelayMinutes out, in the account's local time) and deletes the draft
  shell — straight away for a whole-list send; an issue sent in waves keeps
  it until its last wave has gone (see "Approve once"). Reads use the v3
  API; the writes use v1, the only API that can schedule a send (unlocked on
  the paid plan, 30 Aug 2026), except the stop calls (v3).

  Reordering (10 Sept 2026): the renderer wraps every card in
  `<!--card:gN:KEY-->…<!--/card-->` and ends the email with one
  `<!--aisafety-cards:BASE64(JSON)-->` manifest (groups + titles + the plain
  text as keyed segments). `reorderDraft()` moves the cards inside a group,
  rebuilds the text from the manifest, re-stamps the marker and writes the
  message back through the v3 API (which returns HTML byte-identical, checked
  10 Sept 2026). Same algorithm as ~/Newsletter/render.py `reorder_cards()`.
  Since 16 Nov 2026 the manifest is stored off the email: ActiveCampaign
  holds `<!--aisafety-cards-ref:<b>-->` and the JSON is on the Blob store
  (src/lib/newsletter-cards-store.ts). Every function here still works on
  the inline form: `cardsHtml()` puts it back after a read, and
  `rewriteDraft()` stores it again before the write.

  Editing (16 Sept 2026): a funding card's "Consider applying if" line can be
  rewritten from the same panel. `setFitHtml()` swaps the line inside the
  card, updates the manifest's text segment for it, rebuilds the plain text
  in the cards' current order and the draft is written back the same way.
  The manifest also carries Pen's original line per card (`fit`), so the page
  can show what was edited and offer it back. Mirrors render.py `set_fit()`;
  `issue.py build` carries edits over to a rebuild. Pen's other line, on a
  funder that takes no applications ("We’ll let you know when applications
  open."), goes the same way since 30 Dec 2026: `setNoteHtml()`.

  Test copies (29 Sept 2026): `sendTestCopy()` mails a draft to the approver
  alone through ActiveCampaign's own test send, so the issue can be read and
  clicked through in a real inbox before it goes to the list.

  Send safety (29 Sept 2026, before ~2,900 real readers join lists 6/7):
  - one approval at a time per list + issue, whole list or waves: an
    Upstash SET NX lock, held 15 minutes and released only when the approval
    fails before `campaign_create` (or every campaign it made is known to be
    deleted again), so two tabs, a reload or two approvers can't both send;
    card edits to the issue wait while it is held;
  - the campaigns are read again, uncached, right before the create, and any
    campaign of the same issue on the list counts as "already sent" unless
    it is a draft or was stopped/disabled before reaching anyone; the email
    is read again too, and must be the one the checks passed;
  - once `campaign_create` has been called, every error that can't be
    confirmed says "may have been scheduled – don't press again": the create
    may have landed even when the answer didn't;
  - `sendChecks()` refuses emails with missing footer tags, the wrong sender
    for the list, broken click-counter links, oversized HTML or an older issue
    still waiting, and asks the approver to tick leftover words (TEST,
    TODO…) and dates already past;
  - only production may send to (or edit drafts on) the real lists 6/7/8/9,
    and while NEWSLETTER_WARMUP is on a send to more than
    MAX_UNSEGMENTED_SEND people must name a wave;
  - every real-list approval is recorded in Upstash for the send watcher.

  Waves and stopping (29 Sept 2026, stage B of the same work):
  - the first sends go out in warm-up waves: saved segments in AC named
    "Newsletter wave 1" … "Newsletter wave N (everyone else)" (made by
    ~/Newsletter/waves.py; the WAVE CONTRACT is in its docstring). A wave's
    campaign carries the segment (`segmentid`), is named
    "<issue> · wave k/N", and is read back and deleted at once if AC didn't
    keep the segment (or can't be read back to show it did); Recent sends
    flags a wave-named send without one;
  - a real-list send goes out SEND_DELAY_MINUTES_REAL after approval, and
    the page can cancel it until then, then pause, stop or resume it
    (stopSend). The owner is emailed only when an approval may have gone out
    despite an error (notifyApproval).

  Approve once (8 Oct 2026): one press schedules every wave still to go,
  k…N, instead of one press per wave (approveAndSend with `waves`):
  - wave k starts at the later of sendDelayMinutes from now and the 18-hour
    gap after wave k−1 finished (plus VERDICT_LEAD_MINUTES while the send
    watcher's verdict on wave k−1 isn't in); each later wave starts
    WAVE_SPACING_HOURS after the one before (WAVE_SPACING_MINUTES_TEST on
    test lists 4/5). waveSchedule() in newsletter-warmup.ts is the rule,
    shared with the page's confirm dialog;
  - every wave's campaign is made exactly as one wave was before (name,
    segment read back, tracklinks none, status 1), the soonest last, and
    recorded for the watcher as it is made. All or nothing: when one fails,
    every campaign the press made is deleted again, and only what can't be
    confirmed gone answers "may have been scheduled";
  - holds that need a typed reason: a red verdict on wave k−1, a finish
    time AC doesn't give, and a verdict that should be in but isn't (the
    watcher would cancel the wave); the 18-hour gap itself only sets the
    time;
  - the draft stays until the last wave has gone (the send watcher deletes
    it then): a canceled wave is approved again from it. Card edits and the
    draft's Delete wait while any wave of the issue is still to go out;
  - canceling a wave (page) cancels the later scheduled waves of the issue
    too, and the issue offers "Approve waves j–N" again. The send watcher
    cancels the waves still scheduled after a red verdict, or when a wave
    is about to start without a verdict on the one before (newsletter-
    watch.ts), through cancelScheduledWave.
*/

import { createHash } from 'node:crypto'
import { Redis } from '@upstash/redis'
import { newsletterApprovalMail, sendAdminMail } from '@/lib/admin/mail'
import {
  FAIL_CLOSED_MINUTES,
  HEALTH_CHECK_LISTS,
  MAX_UNSEGMENTED_SEND,
  NEWSLETTER_WARMUP,
  VERDICT_LEAD_MINUTES,
  WAVE_SPACING_HOURS,
  WAVE_SPACING_MINUTES_TEST,
  waveSchedule,
  type WaveSlot,
  wavesLabel,
} from '@/lib/admin/newsletter-warmup'
import {
  type CampaignClicks,
  LINKS_BASE,
  LIST_ID_RE,
  noteSendTime,
  noteTestCopy,
  readClicks,
} from '@/lib/newsletter-clicks'
import {
  abHalves,
  abListProblems,
  abTestOf,
  abVariants,
  type AbHalf,
  type AbTest,
} from '@/lib/admin/newsletter-ab'
import {
  sameSubject,
  setSubjectEdit,
  subjectAfterEdit,
  subjectEditOf,
  subjectEditRefusal,
  subjectProblems,
  type SubjectEdit,
} from '@/lib/admin/newsletter-subject'
import { minReadersOnList } from '@/lib/newsletter-archive'
import {
  keepRemovalCopy,
  readRemovalCopy,
  readSectionCopy,
} from '@/lib/admin/newsletter-removed'
import {
  CardsStoreError,
  inlineCards,
  storeCards,
} from '@/lib/newsletter-cards-store'
import { siteRowOf, type SiteRow } from '@/lib/admin/newsletter-site-rows'
import {
  LinkError,
  linkTarget,
  newCardHref,
  newTextHref,
} from '@/lib/admin/newsletter-card-link'
import { cleanIntro, introLink, type Intro } from '@/lib/admin/newsletter-intro'
import { decode, parseInline } from '@/lib/newsletter-text'
import {
  EditBusyError,
  inTurn,
  noteDraftVersion,
} from '@/lib/admin/newsletter-live'

/** Re-exported for callers that already import them from here. */
export {
  MAX_UNSEGMENTED_SEND,
  NEWSLETTER_WARMUP,
  VERDICT_LEAD_MINUTES,
  WAVE_SPACING_HOURS,
  WAVE_SPACING_MINUTES_TEST,
  waveSchedule,
  type WaveSlot,
}

const MARKER_RE = /<!--aisafety-issue:([0-9a-f]{16})-->/
/** Minutes between approval and the send. On the real lists that is a short
 *  window to cancel the send under Recent sends before anyone gets it (one
 *  since 23 Oct 2026, the owner's call; it was five). The test lists keep two
 *  (AC rejects sdates in the past and runs its scheduler about once a
 *  minute); a real-list time AC reads as past just sends at once
 *  (`sendingNow`). */
const SEND_DELAY_MINUTES_REAL = 1
const SEND_DELAY_MINUTES_TEST = 2

export function sendDelayMinutes(listId: string): number {
  return isRealList(listId) ? SEND_DELAY_MINUTES_REAL : SEND_DELAY_MINUTES_TEST
}
/** Used for the account's local time when AC's own timestamps can't be read
 *  (account set up from Colombia, 2026). */
const FALLBACK_UTC_OFFSET = '-05:00'
/** Replaces %SENDER-INFO-SINGLELINE% in previews; AC fills the real one. */
const SENDER_INFO =
  'AISafety.com, 2810 N Church St PMB 49028, Wilmington, DE 19802-4447, US'

/** Wave k+1 starts no sooner than this after wave k finished sending: the
 *  send watcher judges each wave 18 hours after it ends, and a red verdict
 *  holds the next one (real lists; WAVE_SPACING_MINUTES_TEST on the test
 *  lists, which the watcher never judges). */
export const WAVE_MIN_GAP_HOURS = 18
/** The shortest reason accepted for sending a held wave anyway. */
const OVERRIDE_MIN_CHARS = 10
const MINUTE_MS = 60_000
const HOUR_MS = 60 * MINUTE_MS

/** How one list's waves are timed. */
export interface WaveTiming {
  /** A wave starts no sooner than this after the one before it finished… */
  gapMs: number
  /** …plus this while the watcher's verdict on that wave isn't in. */
  leadMs: number
  /** The send watcher judges this list's waves (HEALTH_CHECK_LISTS), and
   *  cancels the ones after a red or missing verdict. */
  judged: boolean
  /** From approval to the first send (sendDelayMinutes). */
  delayMs: number
  /** From one wave's start to the next one's. */
  spacingMs: number
}

export function waveTiming(listId: string): WaveTiming {
  const real = isRealList(listId)
  const judged = HEALTH_CHECK_LISTS.includes(listId)
  return {
    gapMs: real
      ? WAVE_MIN_GAP_HOURS * HOUR_MS
      : WAVE_SPACING_MINUTES_TEST * MINUTE_MS,
    leadMs: judged ? VERDICT_LEAD_MINUTES * MINUTE_MS : 0,
    judged,
    delayMs: sendDelayMinutes(listId) * MINUTE_MS,
    spacingMs: real
      ? WAVE_SPACING_HOURS * HOUR_MS
      : WAVE_SPACING_MINUTES_TEST * MINUTE_MS,
  }
}

/** Pure: when waves `from`…`waves` of an approval on `listId` start, at
 *  `now` (epoch ms), given the earliest the first may start (`notBefore`,
 *  WaveProgress.startFrom). */
export function scheduleWaves(
  listId: string,
  from: number,
  waves: number,
  now: number,
  notBefore: number | null
): WaveSlot[] {
  const t = waveTiming(listId)
  return waveSchedule({
    from,
    waves,
    now,
    notBefore,
    delayMs: t.delayMs,
    spacingMs: t.spacingMs,
  })
}
/** The saved segments that are waves, by name (~/Newsletter/waves.py makes
 *  them): "Newsletter wave 1" … "Newsletter wave N (everyone else)" for the
 *  real lists, and the test run's "SWEEP TEST wave …" for test lists 4/5. */
const WAVE_PREFIX_REAL = 'Newsletter wave '
const WAVE_PREFIX_TEST = 'SWEEP TEST wave '

/** The real newsletter lists: the campaign name each issue carries in front
 *  ("Events · Week 41, 2026") and the one sender allowed on it. Updates
 *  (list 9, since its move from Substack in November 2026) is the odd one:
 *  its issues are a few paragraphs with no cards (so no card panel, no card
 *  checks) and its subject is a headline, while its name is still
 *  "Updates · Issue #5, 2026". Nothing here reads an issue's subject to
 *  tell what issue it is: the name does that. */
const REAL_LISTS: Record<string, { prefix: string; from: string }> = {
  '6': { prefix: 'Events', from: 'events@news.aisafety.com' },
  '7': { prefix: 'Training', from: 'training@news.aisafety.com' },
  '8': { prefix: 'Funding', from: 'funding@news.aisafety.com' },
  '9': { prefix: 'Updates', from: 'updates@news.aisafety.com' },
}
/** Bryce's test lists (aliases only): exempt from the name/sender pairing,
 *  and sendable from any copy of the site. No other list can be sent to. */
const TEST_LISTS = new Set(['4', '5'])
/** The authenticated sending domain; From and Reply-To must be on it. */
const SENDING_DOMAIN = '@news.aisafety.com'

export function isRealList(listId: string): boolean {
  return Object.prototype.hasOwnProperty.call(REAL_LISTS, listId)
}

/** Only the production site may send to, or edit drafts on, the real lists:
 *  every worktree's .env.local holds the full ActiveCampaign key, so a
 *  localhost or preview copy must not be a way round the checks here. A dev
 *  server never counts, even with VERCEL_ENV=production pulled into its
 *  .env.local (`vercel env pull --environment=production` writes it). */
export function canWriteRealListsHere(): boolean {
  return (
    process.env.VERCEL_ENV === 'production' &&
    process.env.NODE_ENV !== 'development'
  )
}

/** Why this copy of the site may not send to `listId`, or null. */
function listRefusal(listId: string): string | null {
  if (isRealList(listId)) {
    return canWriteRealListsHere()
      ? null
      : `list ${listId} is a real newsletter list: only aisafety.com itself can send to it or change its drafts, not a local or preview copy`
  }
  return TEST_LISTS.has(listId)
    ? null
    : `list ${listId} isn’t a newsletter list (Events 6, Training 7, Funding 8, Updates 9, or test lists 4/5)`
}

/** One approval per list + issue at a time; long enough to cover the
 *  slowest approval and to make a second press soon after a sent one fail. */
const APPROVE_LOCK_SECONDS = 15 * 60
/** An approval of several waves makes no new campaign this long after it
 *  began (the route allows 300 seconds): it takes back the ones it made
 *  instead, leaving the rest of the time for that. */
const PRESS_CREATE_BY_MS = 120_000
/** Writes give up after this and are never retried (the write may have
 *  landed); reads give up after READ_TIMEOUT_MS per attempt. */
const WRITE_TIMEOUT_MS = 25_000
const READ_TIMEOUT_MS = 20_000
/** Gmail clips an email at about 102 KB; stay under it. Measured on the email
 *  as ActiveCampaign holds it and sends it, so since 16 Nov 2026 without the
 *  card data, which is stored off the email (newsletter-cards-store.ts): it
 *  used to count too, 18.9 KB of the week 46 Events issue's 120.6 KB, and
 *  readers never see it. Google doesn't say whether "102 KB" means 102,000
 *  or 104,448 bytes, and at send time ActiveCampaign adds the open pixel and
 *  the filled-in merge tags (under 1 KB; its link tracking is off since
 *  28 Sept 2026), so 100,000 bytes stays under either reading: about 27
 *  Events cards fit since January 2027 (18 before the cards got lighter).
 *  It was 96 KiB with the card data in (15 cards). The week 46
 *  oversize trial (12 Nov 2026) sent 19 cards at 123 KB; Gmail's cut fell
 *  below the last card, in the card data and the footer, and the bottom
 *  cards were clicked as much as an unclipped issue's. Keep
 *  SITE_MAX_HTML_BYTES in ~/Newsletter/issue.py in step. */
const MAX_HTML_BYTES = 100_000
/** How many campaigns one read covers (AC's page maximum). */
export const CAMPAIGN_READ_WINDOW = 100

export function isNewsletterConfigured(): boolean {
  return Boolean(
    process.env.ACTIVECAMPAIGN_URL && process.env.ACTIVECAMPAIGN_KEY
  )
}

function base(): string {
  return (process.env.ACTIVECAMPAIGN_URL ?? '').replace(/\/+$/, '')
}

function apiKey(): string {
  return process.env.ACTIVECAMPAIGN_KEY ?? ''
}

/** The account's v3 API root; every v3 call is resolved under it. */
function v3root(): string {
  return `${base()}/api/3/`
}

/** Resolve `path` under the v3 API root and refuse anything that escapes it,
 *  so an id that arrived in a request can never point a call at another path
 *  or host (the same guard as `airtableRequest`). */
function v3url(path: string): URL {
  const root = v3root()
  const url = new URL(path, root)
  if (url.origin !== new URL(root).origin || !url.href.startsWith(root)) {
    throw new Error('ActiveCampaign request path escapes the API')
  }
  return url
}

/** ActiveCampaign ids are plain numbers. Ids reach these helpers from request
 *  bodies and query strings (the routes check them too); anything else is
 *  refused before it can become part of a URL. */
function acId(id: string): string {
  if (!/^\d{1,12}$/.test(id))
    throw new Error(`not an ActiveCampaign id: ${id.slice(0, 20)}`)
  return id
}

/** Saved segments (segmentsV2) have UUIDs; same guard as acId. */
export const SEGMENT_ID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function segmentId(id: string): string {
  if (!SEGMENT_ID_RE.test(id))
    throw new Error(`not an ActiveCampaign segment id: ${id.slice(0, 40)}`)
  return id
}

/** Gateway errors ActiveCampaign's edge returns for a few seconds at a time
 *  (a 502 page from Cloudflare, 25 Sept 2026; an empty 511 from Cloudflare
 *  when several reads arrive at once, 8 Oct 2026), and its rate limit (429,
 *  five requests a second). Reads retry them; writes never retry, because a
 *  write may have landed before the error came back. */
const TRANSIENT_STATUSES = new Set([429, 502, 503, 504, 511])
const READ_RETRY_DELAYS_MS = [1000, 3000]

/** Tighter limits for a caller with less time than a page request (the send
 *  watcher, which runs inside a two-minute function): `readMs` and
 *  `writeMs` replace READ_TIMEOUT_MS and WRITE_TIMEOUT_MS, and `retry:
 *  false` skips the read retries. */
export interface CallLimits {
  readMs?: number
  writeMs?: number
  retry?: boolean
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function v3<T = any>(path: string, limits: CallLimits = {}): Promise<T> {
  const retryDelays = limits.retry === false ? [] : READ_RETRY_DELAYS_MS
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(v3url(path), {
      headers: { 'Api-Token': apiKey() },
      cache: 'no-store',
      signal: AbortSignal.timeout(limits.readMs ?? READ_TIMEOUT_MS),
    })
    if (res.ok) return res.json() as Promise<T>
    const delay = retryDelays[attempt]
    if (TRANSIENT_STATUSES.has(res.status) && delay !== undefined) {
      console.warn(
        `[newsletter] ActiveCampaign ${path.split('?')[0]}: ${res.status}, retrying in ${delay} ms`
      )
      await new Promise(r => setTimeout(r, delay))
      continue
    }
    // AC's gateway errors are whole HTML pages; keep the log line readable.
    const text = TRANSIENT_STATUSES.has(res.status)
      ? 'gateway error from ActiveCampaign'
      : (await res.text()).slice(0, 500)
    throw new Error(
      `ActiveCampaign ${path.split('?')[0]}: ${res.status} ${text}`
    )
  }
}

/** PUT, returning what ActiveCampaign answers — for a message, the message
 *  as stored, so a write needs no separate read to check it. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function v3put<T = any>(path: string, body: unknown): Promise<T> {
  const res = await fetch(v3url(path), {
    method: 'PUT',
    headers: { 'Api-Token': apiKey(), 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    cache: 'no-store',
    signal: AbortSignal.timeout(WRITE_TIMEOUT_MS),
  })
  if (!res.ok) {
    throw new Error(
      `ActiveCampaign PUT ${path.split('?')[0]}: ${res.status} ${(await res.text()).slice(0, 500)}`
    )
  }
  return (await res.json().catch(() => ({}))) as T
}

/** DELETE through the v3 API (never retried, like every write). AC answers
 *  `{ succeeded: 1 }` or `{ succeeded: 0, message }` with a 200 either way. */
async function v3delete(
  path: string,
  limits: CallLimits = {}
): Promise<Record<string, unknown>> {
  const res = await fetch(v3url(path), {
    method: 'DELETE',
    headers: { 'Api-Token': apiKey() },
    cache: 'no-store',
    signal: AbortSignal.timeout(limits.writeMs ?? WRITE_TIMEOUT_MS),
  })
  if (!res.ok) {
    throw new Error(
      `ActiveCampaign DELETE ${path.split('?')[0]}: ${res.status} ${(await res.text()).slice(0, 300)}`
    )
  }
  return (await res.json().catch(() => ({}))) as Record<string, unknown>
}

/* ─── Fewer, parallel reads ───────────────────────────────────────────────
   ActiveCampaign can take 10+ seconds per request (25 Sept 2026), so the page
   asks as little as it can, side by side: the drafts and the recent sends
   (read at the same time) share one campaigns read and one lists read, a sent
   campaign's lists are remembered (they never change), and per-draft reads
   run a few at a time — never more, AC allows five requests a second. */

const shared = new Map<string, { at: number; value: Promise<unknown> }>()

function sharedRead<T>(
  key: string,
  ttlMs: number,
  read: () => Promise<T>
): Promise<T> {
  const hit = shared.get(key)
  if (hit && Date.now() - hit.at < ttlMs) return hit.value as Promise<T>
  const value = read()
  shared.set(key, { at: Date.now(), value })
  value.catch(() => shared.delete(key))
  return value
}

/** After a create, cancel, pause…: the page's next read (it rereads at once)
 *  sees ActiveCampaign as it is now, not the few seconds' shared copy from
 *  before — which could still list a deleted draft, or offer a wave that
 *  was just approved. On this server instance; others keep theirs for at
 *  most a few seconds. */
function forgetSharedCampaigns(ids: string[] = []): void {
  shared.delete('campaigns')
  for (const id of ids) shared.delete(`campaign:${id}`)
}

async function mapLimit<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>
): Promise<R[]> {
  const out = new Array<R>(items.length)
  let next = 0
  async function worker() {
    while (next < items.length) {
      const i = next++
      out[i] = await fn(items[i])
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, worker)
  )
  return out
}

const sentListIds = new Map<string, string[]>()

/** A v1 call and ActiveCampaign's answer as it came, refusals included
 *  (`result_code` 0, reason in `result_message`). Every v1 call here is a
 *  write: one attempt, WRITE_TIMEOUT_MS, never retried. */
async function v1answer(
  action: string,
  fields: Record<string, string | number>,
  limits: CallLimits = {}
): Promise<Record<string, unknown>> {
  const qs = new URLSearchParams({
    api_action: action,
    api_output: 'json',
    api_key: apiKey(),
  })
  const body = new URLSearchParams()
  for (const [k, v] of Object.entries(fields)) body.set(k, String(v))
  const res = await fetch(`${base()}/admin/api.php?${qs}`, {
    method: 'POST',
    body,
    cache: 'no-store',
    signal: AbortSignal.timeout(limits.writeMs ?? WRITE_TIMEOUT_MS),
  })
  if (!res.ok) {
    // AC's gateway errors are whole HTML pages; the status says enough.
    throw new Error(`ActiveCampaign ${action}: HTTP ${res.status}`)
  }
  return (await res.json()) as Record<string, unknown>
}

/** A v1 report (a read: GET, READ_TIMEOUT_MS, no retry). Null when AC has
 *  nothing to say (`result_code` 0) or the read fails; the numbers it feeds
 *  are shown, never decided on. */
async function v1report(
  action: string,
  params: Record<string, string>
): Promise<Record<string, unknown> | null> {
  const qs = new URLSearchParams({
    api_action: action,
    api_output: 'json',
    api_key: apiKey(),
    ...params,
  })
  try {
    // A busy or gateway answer is tried again, as v3 reads are.
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(`${base()}/admin/api.php?${qs}`, {
        cache: 'no-store',
        signal: AbortSignal.timeout(READ_TIMEOUT_MS),
      })
      const delay = READ_RETRY_DELAYS_MS[attempt]
      if (!res.ok && TRANSIENT_STATUSES.has(res.status) && delay != null) {
        await new Promise(r => setTimeout(r, delay))
        continue
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const out = (await res.json()) as Record<string, unknown>
      return Number(out.result_code) === 1 ? out : null
    }
  } catch (err) {
    console.warn(
      `[newsletter] ActiveCampaign ${action} unreadable: ${err instanceof Error ? err.message : String(err)}`
    )
    return null
  }
}

async function v1(
  action: string,
  fields: Record<string, string | number>
): Promise<Record<string, unknown>> {
  const out = await v1answer(action, fields)
  if (Number(out.result_code) !== 1) {
    throw new Error(
      `ActiveCampaign ${action} failed: ${String(out.result_message)}`
    )
  }
  return out
}

/** Checksum of the message content, ignoring the marker itself. Identical to
 *  ac.py `content_digest()`: AC decodes `&amp;` one level and appends a
 *  trailing newline when it stores HTML, so both are canonicalised away —
 *  anything else still changes the digest. */
export function contentDigest(html: string): string {
  let s = html.replace(MARKER_RE, '')
  while (s.includes('&amp;')) s = s.replace(/&amp;/g, '&')
  s = s.replace(/\s+$/, '')
  return createHash('sha256').update(s, 'utf8').digest('hex').slice(0, 16)
}

interface RawCampaign {
  id: string
  name: string
  status: string
  cdate: string | null
  sdate: string | null
  ldate: string | null
  send_amt: string | null
  uniqueopens?: string | null
  unsubscribes?: string | null
  /** 'none' when ActiveCampaign's click tracker is off (always, for ours). */
  tracklinks?: string | null
  /** '0' when AC adds no utm tags of its own. */
  tracklinksanalytics?: string | null
  /** '0' for a whole-list send; a wave's campaign carries the id of the
   *  hidden segment row AC made from the wave's saved segment. */
  segmentid?: string | null
  hardbounces?: string | null
  softbounces?: string | null
  /** Opens by people, without Apple Mail's automatic image loads. */
  verified_unique_opens?: string | null
}

interface RawMessage {
  id: string
  subject: string
  fromemail: string
  fromname: string
  reply2?: string | null
  html: string | null
  text?: string | null
}

export interface DraftSummary {
  id: string
  name: string
  subject: string
  fromEmail: string
  fromName: string
  createdAt: string | null
  messageId: string | null
  /** The checksum of its email: another one means the email has changed (what
   *  an open page goes by, newsletter-live.ts). */
  version: string
  listId: string | null
  listName: string | null
  /** Active contacts on the list right now (who would receive the send). */
  activeContacts: number | null
  /** Empty when the draft passes the pipeline's checks (still a draft, one
   *  list, content untouched): it can then be previewed, tested and edited. */
  problems: string[]
  /** Reasons it may not be sent even so (sendChecks, the list, the
   *  warm-up); empty when Approve may be pressed. */
  blocks: string[]
  /** What the approver must tick in the confirm dialog before it sends. */
  warnings: SendWarning[]
  /** This issue already went to this list as another campaign — the whole
   *  list (sent or still to go), or every one of its waves, all finished:
   *  Approve stays off. Waves still to go show under `waves` instead. */
  alreadySent: { campaignId: string; status: string } | null
  /** The list's warm-up waves and how far this issue has got through them;
   *  null when the list has none (then it can only go out whole). */
  waves: WavePlan | null
  /** Minutes between approval and the send on this list. */
  sendDelayMinutes: number
  /** Card edits may be saved into this draft from this copy of the site. */
  editable: boolean
  /** The draft may be deleted from this copy of the site, now: not while a
   *  send of the issue is still to go out (a canceled wave is approved
   *  again from the draft). */
  deletable: boolean
  /** Why card edits are off just now (a send of the issue is scheduled or
   *  going out and shares this draft's email), or null. */
  editLock: string | null
  /** The inbox preview line (the email's hidden preheader), as Gmail shows it
   *  after the subject. Null when the email has none. */
  preview: string | null
  /** The paragraphs above the first section, which the page can rewrite.
   *  Null when the email has none. */
  intro: IntroInfo | null
  /** The subject can be rewritten on the page (newsletter-subject.ts):
   *  whether it has been, and the subject the cards make. Null when its
   *  subject isn't made from highlights (a closing alert, Updates, an A/B
   *  test issue). */
  subjectEdit: SubjectEdit | null
  /** A subject line A/B test (newsletter-ab.ts): what each half of the list
   *  sees in the inbox, as it would go out now. Null for a usual issue, or
   *  when the test can't be made (its block says why). */
  abTest: { a: AbHalf; b: AbHalf } | null
  /** The last issue sent on its list ("Week 45, 2026") when the email's
   *  design has changed since (designChangedSince): a Send test is worth it.
   *  Null when it hasn't, or when that can't be told. */
  designChangedSince: string | null
  /** The email's cards by section, in their current order — what the
   *  Reorder panel edits. Null for emails built before card markers existed. */
  cards: CardGroup[] | null
  /** Cards taken out of it on this page, oldest first (Put back). */
  removed: RemovedCard[]
  /** Whole sections taken out of it on this page, oldest first. */
  removedSections: RemovedSection[]
}

export interface SentSummary {
  id: string
  name: string
  /** 'held' = ActiveCampaign's "Pending Approval" (its compliance team
   *  reviews some sends, e.g. a new account's first big one); it goes out
   *  once they approve it. */
  status:
    | 'scheduled'
    | 'sending'
    | 'sent'
    | 'stopped'
    | 'paused'
    | 'held'
    | 'disabled'
  scheduledFor: string | null
  /** When a scheduled send goes out, as an ISO instant (AC's own sdate is in
   *  the account's local time), for the countdown. */
  scheduledAt: string | null
  sentAt: string | null
  sentTo: number
  listNames: string[]
  /** The issue's name without any wave suffix. */
  baseName: string
  /** Which wave this campaign is, or null for a whole-list send. */
  wave: { wave: number; waves: number } | null
  /** Named as a wave, but ActiveCampaign holds no segment for it: it goes
   *  (or went) to the whole list. An approval deletes such a send at once,
   *  but not if it was cut off before its read back. */
  segmentLost: boolean
  /** Rows of one issue on one list share this: they are shown together. */
  group: string
  /** What may be done to it from the page right now (approvers only). */
  actions: StopAction[]
}

/** Cancel a scheduled or held send (it is deleted: nobody gets it), pause
 *  one that is sending, stop a sending or paused one for good, resume a
 *  paused one. */
export type StopAction = 'cancel' | 'pause' | 'stop' | 'resume'

/** One wave of the list, and this issue's campaign of it, if it has one. */
export interface WaveInfo {
  wave: number
  waves: number
  /** The saved segment's name ("Newsletter wave 2"). */
  label: string
  segmentId: string
  /** Active contacts on this list in the wave right now; null if unread. */
  count: number | null
  /** This issue's campaign of the wave: sent, sending, or still to go. */
  sent: WaveSent | null
}

/** This issue's campaign of a wave — sent, going out, or scheduled — with
 *  its numbers. */
export interface WaveSent {
  campaignId: string
  status: string
  /** When it starts (ISO), while it is scheduled or held. */
  scheduledAt: string | null
  /** It hasn't started, and an approver may cancel it from the page. */
  canCancel: boolean
  /** When it finished sending (ISO), once it has. */
  finishedAt: string | null
  sent: number
  /** Hard + soft bounces. */
  bounces: number | null
  unsubscribes: number | null
  /** Opens by people (ActiveCampaign's verified_unique_opens). */
  verifiedOpens: number | null
  /** Non-Gmail complaints only: Gmail doesn't tell ActiveCampaign. */
  spamComplaints: number | null
  /** The send watcher's 18-hour verdict, once it has one. */
  health: 'green' | 'amber' | 'red' | null
}

/** A list's waves and where one issue stands in them. */
export interface WavePlan {
  /** The waves couldn't be read or don't fit the wave contract; the list
   *  can't be sent in waves until that's fixed. */
  error: string | null
  waves: WaveInfo[]
  /** Active on the list now, and how many this issue has reached so far
   *  (send_amt over its waves): the rest are still to get it. */
  active: number | null
  reached: number
  /** The first wave the next approval schedules (it schedules that one and
   *  every one after it), or null when none may be approved now. */
  next: number | null
  /** The gap after the previous wave ends at this instant (ISO). */
  notBefore: string | null
  /** The earliest the next wave may start (ISO): the gap, plus room for the
   *  send watcher's verdict while it isn't in; null = as soon as approved.
   *  The page's confirm dialog times the waves from it (waveSchedule). */
  startFrom: string | null
  /** Minutes from one wave's start to the next one's. */
  spacingMinutes: number
  /** Reasons the next wave is held that a typed reason can override (the
   *  watcher flagged the previous wave red, say), as of the read. */
  holds: string[]
  /** Why the next waves have to wait (one before them is still to go). */
  wait: string | null
  /** Why no further wave of this issue can go (a wave was stopped, the
   *  waves changed, it already went to the whole list). */
  blocked: string | null
  /** It may still go to the whole list at once instead (small lists only
   *  while the warm-up is on). */
  wholeList: boolean
  /** A wave of this issue is scheduled, sending, paused or held: the page
   *  shows the schedule. */
  going: boolean
}

// ActiveCampaign's campaign statuses (0 = draft is handled separately). 6 and
// 7 are "Disabled" and "Pending Approval" in AC's API reference.
const STATUS_NAMES: Record<string, SentSummary['status']> = {
  '1': 'scheduled',
  '2': 'sending',
  '3': 'paused',
  '4': 'stopped',
  '5': 'sent',
  '6': 'disabled',
  '7': 'held',
}

/** Pure: has this campaign gone, is it going, or could it still go out to
 *  anyone? Everything but a draft counts — scheduled, sending, paused, sent,
 *  held for review, and any status code this file doesn't know — except a
 *  stopped or disabled campaign that provably reached nobody (send_amt 0).
 *  A stop after 1,200 people got it still counts: approving the issue again
 *  would send it to them twice. */
export function isLiveCampaign(c: {
  status: string
  send_amt?: string | null
}): boolean {
  if (c.status === '0') return false
  if (c.status === '4' || c.status === '6') {
    const sent = String(c.send_amt ?? '').trim()
    return !(sent !== '' && Number(sent) === 0)
  }
  return true
}

/* ─── Waves (warm-up) ─────────────────────────────────────────────────────
   A wave's campaign is named `${issue} · wave ${k}/${N}` ("Events · Week 41,
   2026 · wave 2/4"); the issue's base name is that name without the suffix.
   Clicks, Recent sends and Analytics group by the base name. */

const WAVE_SUFFIX_RE = / · wave (\d+)\/(\d+)$/

/** Pure: the issue's name without any wave suffix. */
export function baseIssueName(name: string): string {
  return name.replace(WAVE_SUFFIX_RE, '')
}

/** Pure: the campaign name for wave `wave` of `waves`. */
export function waveCampaignName(
  issueName: string,
  wave: number,
  waves: number
): string {
  return `${baseIssueName(issueName)} · wave ${wave}/${waves}`
}

/** Pure: which wave a campaign name carries, or null for a whole-list send. */
export function waveOf(name: string): { wave: number; waves: number } | null {
  const m = WAVE_SUFFIX_RE.exec(name)
  return m ? { wave: Number(m[1]), waves: Number(m[2]) } : null
}

/** Other live campaigns of this issue (same base name) — candidates for
 *  "this issue already went out" (the caller checks they were on the same
 *  list; a test-list send of the same issue doesn't count). With `wave`,
 *  only the ones that reached that wave's readers: a whole-list send or the
 *  same wave; without, any of them. */
export function liveCampaignsNamed<
  C extends {
    id: string
    name: string
    status: string
    send_amt?: string | null
  },
>(
  campaigns: C[],
  draftId: string,
  name: string,
  wave: number | null = null
): C[] {
  const issue = baseIssueName(name)
  return campaigns.filter(c => {
    if (c.id === draftId || !isLiveCampaign(c)) return false
    if (baseIssueName(c.name) !== issue) return false
    if (wave == null) return true
    const theirs = waveOf(c.name)
    return theirs == null || theirs.wave === wave
  })
}

/** A saved segment that is one wave of a list. */
export interface WaveSegment {
  wave: number
  waves: number
  name: string
  segmentId: string
  /** The wave's tag (waves 1…N−1); null for the last, "everyone else". */
  tagId: string | null
}

/** Pure: the waves among the account's saved segments, in order, or why
 *  they don't make a set: named `${prefix}1` … `${prefix}${N-1}` and
 *  `${prefix}${N} (everyone else)`, N from 2 to 9, each number once. */
export function parseWaveSegments(
  prefix: string,
  saved: Array<{ name: string; segmentId: string }>
):
  | Array<{ wave: number; name: string; segmentId: string; last: boolean }>
  | {
      error: string
    } {
  const re = new RegExp(
    `^${prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\d+)( \\(everyone else\\))?$`
  )
  const found = saved
    .map(s => ({ s, m: re.exec(s.name) }))
    .filter(x => x.m && x.s.name.startsWith(prefix))
    .map(({ s, m }) => ({
      wave: Number(m![1]),
      name: s.name,
      segmentId: s.segmentId,
      last: Boolean(m![2]),
    }))
    .sort((a, b) => a.wave - b.wave)
  if (found.length === 0) return []
  const names = found.map(f => `“${f.name}”`).join(', ')
  const n = found.length
  const numbered = found.every((f, i) => f.wave === i + 1)
  const lastOnly = found.every((f, i) => f.last === (i === n - 1))
  if (n < 2 || n > 9 || !numbered || !lastOnly)
    return {
      error: `the wave segments in ActiveCampaign (${names}) aren’t numbered 1 to N with only the last one “(everyone else)” – ask Claude to check ~/Newsletter/waves.py`,
    }
  if (found.some(f => !SEGMENT_ID_RE.test(f.segmentId)))
    return { error: `a wave segment has an unexpected id (${names})` }
  return found
}

/** Pure: each wave's tag, read from its segment's conditions, or why they
 *  don't fit the wave contract: wave k < N has exactly "has tag T_k"; the
 *  last has "doesn't have tag T" for every earlier wave's tag and nothing
 *  else, all joined with AND — so nobody is in two waves or in none. */
export function waveTags(
  defs: Array<{
    wave: number
    name: string
    last: boolean
    conditions: Array<{ field: string; op: string; value: string }>
    groupOps: string[]
  }>
): { tags: Array<string | null> } | { error: string } {
  const tags: Array<string | null> = []
  for (const d of defs) {
    if (d.last) continue
    const c = d.conditions
    if (
      c.length !== 1 ||
      c[0].field !== 'tagid' ||
      c[0].op !== '=' ||
      !/^\d+$/.test(c[0].value)
    )
      return {
        error: `the segment “${d.name}” isn’t “has tag X” – ask Claude to check ~/Newsletter/waves.py`,
      }
    tags.push(c[0].value)
  }
  if (new Set(tags).size !== tags.length)
    return { error: 'two wave segments use the same tag' }
  const last = defs[defs.length - 1]
  const excluded = last.conditions.map(c => c.value)
  if (
    !last.last ||
    last.conditions.some(c => c.field !== 'tagid' || c.op !== '!=') ||
    last.groupOps.some(op => op.toLowerCase() !== 'and') ||
    excluded.length !== tags.length ||
    !tags.every(t => excluded.includes(t as string))
  )
    return {
      error: `the segment “${last.name}” doesn’t leave out exactly the earlier waves’ tags, so some people could get an issue twice or never – ask Claude to check ~/Newsletter/waves.py`,
    }
  return { tags: [...tags, null] }
}

/** A campaign of this issue on the list, as waveProgress reads it. */
export interface IssueSend {
  id: string
  name: string
  status: string
  send_amt?: string | null
  ldate?: string | null
}

/** The send watcher's 18-hour verdict on a wave (its HealthRecord; only
 *  these fields are read). */
export interface WaveHealth {
  verdict?: string
  reasons?: string[]
  /** Too few recipients to judge. */
  smallSample?: boolean
}

export interface WaveProgress {
  /** The first wave the next approval schedules (it schedules every wave
   *  from there to the last), or null when none may be approved now. */
  next: number | null
  /** Epoch ms when the gap after the previous wave ends. */
  notBefore: number | null
  /** Epoch ms: the earliest the next wave may start — notBefore, plus the
   *  timing's lead while the watcher's verdict on the previous wave isn't
   *  in (waveSchedule's `notBefore`). Null: as soon as it is approved. */
  startFrom: number | null
  /** The watcher judges this list, and hasn't judged the previous wave yet
   *  (holdsAt holds the next one once that is overdue). */
  verdictPending: boolean
  holds: string[]
  wait: string | null
  blocked: string | null
  /** Every wave has gone and finished (or the issue went to the whole
   *  list): there is nothing left to approve or to wait for. */
  done: boolean
  /** A campaign of this issue hasn't finished: scheduled, sending, paused,
   *  held, or a status this file doesn't know. */
  going: boolean
  /** This issue's live campaign for each wave (index = wave − 1). */
  byWave: Array<IssueSend | null>
}

/** Sent, stopped or disabled: nothing more happens to it. */
const FINISHED = new Set(['4', '5', '6'])
/** The send watcher runs this often (vercel.json). */
const WATCHER_EVERY_MINUTES = 10

/** Pure: where this issue stands in the list's `waves` waves, given its live
 *  campaigns on the list (`live`, as sentOnList returns them) and the
 *  watcher's verdicts. An approval schedules every wave from `next` on;
 *  `next` needs every wave before it finished sending (status 5), and the
 *  first of them starts no sooner than `startFrom` (the timing's gap after
 *  the previous wave finished, plus room for the watcher's verdict while
 *  it isn't in). A wave that was stopped after reaching people ends the
 *  issue's run. `offset` is the account's UTC offset: a finish time written
 *  without a zone is read in it, never in the server's own zone. */
export function waveProgress(
  waves: number,
  live: IssueSend[],
  health: Map<string, WaveHealth> = new Map(),
  offset: string = FALLBACK_UTC_OFFSET,
  timing: WaveTiming = waveTiming('6')
): WaveProgress {
  const out: WaveProgress = {
    next: null,
    notBefore: null,
    startFrom: null,
    verdictPending: false,
    holds: [],
    wait: null,
    blocked: null,
    done: false,
    going: live.some(c => !FINISHED.has(c.status)),
    byWave: Array.from({ length: waves }, () => null),
  }
  const whole = live.find(c => waveOf(c.name) == null)
  if (whole) {
    out.blocked = `this issue already went to the whole list as campaign ${whole.id} (${statusLabel(whole.status)})`
    out.done = true
    return out
  }
  for (const c of live) {
    const w = waveOf(c.name)!
    if (w.waves !== waves) {
      out.blocked = `the waves changed after this issue started going out: campaign ${c.id} was wave ${w.wave} of ${w.waves}, and there are ${waves} waves now – ask Claude before sending more`
      return out
    }
    if (w.wave < 1 || w.wave > waves) {
      out.blocked = `campaign ${c.id} is named as wave ${w.wave} of ${w.waves}, which can’t be – ask Claude before sending more`
      return out
    }
    const had = out.byWave[w.wave - 1]
    if (had) {
      out.blocked = `wave ${w.wave} of this issue went out twice (campaigns ${had.id} and ${c.id}) – ask Claude before sending more`
      return out
    }
    out.byWave[w.wave - 1] = c
  }
  let highest = 0
  out.byWave.forEach((c, i) => {
    if (c) highest = i + 1
  })
  const missing = out.byWave.findIndex((c, i) => !c && i < highest)
  if (missing >= 0) {
    out.blocked = `wave ${missing + 1} of this issue never went out, but wave ${highest} did – ask Claude before sending more`
    return out
  }
  // A wave stopped (or disabled) after reaching people ends the run, whatever
  // came after it.
  const ended = out.byWave.findIndex(
    c => c != null && (c.status === '4' || c.status === '6')
  )
  if (ended >= 0) {
    const c = out.byWave[ended]!
    out.blocked = `wave ${ended + 1} was ${statusLabel(c.status)} after reaching ${Number(c.send_amt ?? 0) || 'some'} people, so no further wave of this issue goes out (see ~/Newsletter/ROLLBACK.md)${out.going ? ' – cancel the waves still scheduled' : ''}`
    return out
  }
  if (highest === waves) {
    // Every wave has its campaign: done once they have all finished.
    out.done = !out.going
    return out
  }
  out.next = highest + 1
  if (highest === 0) return out
  // Every wave before the next one has to have finished: the last of them
  // that hasn't is the one to wait for.
  const pending = out.byWave
    .slice(0, highest)
    .reverse()
    .find(c => c != null && !FINISHED.has(c.status))
  if (pending) {
    out.wait = `${wavesLabel(out.next, waves)} can go once wave ${waveOf(pending.name)!.wave} has finished sending (it is ${statusLabel(pending.status)} now)`
    return out
  }
  const prev = out.byWave[highest - 1]!
  const finished = instantMs(prev.ldate ?? null, offset)
  if (Number.isNaN(finished))
    out.holds.push(
      `ActiveCampaign doesn’t say when wave ${highest} finished, so the gap after it can’t be checked`
    )
  else out.notBefore = finished + timing.gapMs
  const h = health.get(prev.id)
  out.verdictPending = timing.judged && h == null
  if (h?.verdict === 'red' && !h.smallSample)
    out.holds.push(
      `the send watcher flagged wave ${highest} red${h.reasons?.length ? `: ${h.reasons.join('; ')}` : ''}`
    )
  out.startFrom =
    out.notBefore == null
      ? null
      : out.notBefore + (out.verdictPending ? timing.leadMs : 0)
  return out
}

/** Pure: what holds the next wave at `now` (a typed reason sends it
 *  anyway): the progress's own holds, and a verdict on the previous wave
 *  that the watcher should have given by now — without it the watcher would
 *  cancel the wave before it starts (FAIL_CLOSED_MINUTES). The gap after
 *  the previous wave holds nothing: it only sets the time (startFrom). */
export function holdsAt(p: WaveProgress, now: Date): string[] {
  const overdue =
    p.verdictPending &&
    p.next != null &&
    p.notBefore != null &&
    p.startFrom != null &&
    p.startFrom - now.getTime() <=
      (FAIL_CLOSED_MINUTES + WATCHER_EVERY_MINUTES) * MINUTE_MS
  return overdue
    ? [
        ...p.holds,
        `the send watcher hasn’t checked wave ${p.next! - 1} yet (it was due ${formatUtc(new Date(p.notBefore!))}), so it would cancel wave ${p.next} before it starts`,
      ]
    : p.holds
}

/** "8 October 2026, 14:32 UTC". */
function formatUtc(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${formatDay(d)}, ${p(d.getUTCHours())}:${p(d.getUTCMinutes())} UTC`
}

/** Pure: what the page may do to a send in this state. Only the newsletter
 *  lists' single-list campaigns (lists 5–9); status 1 or 7 can only be
 *  canceled (AC deletes it), 2 paused, 3 stopped for good or resumed. */
export function stopActionsFor(
  status: string,
  listIds: string[]
): StopAction[] {
  if (listIds.length !== 1 || !STOPPABLE_LISTS.has(listIds[0])) return []
  if (status === '1' || status === '7') return ['cancel']
  if (status === '2') return ['pause']
  if (status === '3') return ['stop', 'resume']
  return []
}

const STOPPABLE_LISTS = new Set(['5', '6', '7', '8', '9'])
/** Scheduled, sending, paused, held: not finished, so a Stop button may
 *  still apply. */
const STILL_GOING = new Set(['1', '2', '3', '7'])

/** The live campaigns of this issue that went to `listId`, newest first. */
async function sentOnList(
  campaigns: RawCampaign[],
  draftId: string,
  name: string,
  listId: string,
  wave: number | null
): Promise<RawCampaign[]> {
  const candidates = liveCampaignsNamed(campaigns, draftId, name, wave)
  const lists = await mapLimit(candidates, 3, c => knownListIds(c))
  return candidates
    .filter((_, i) => lists[i].includes(listId))
    .sort((a, b) => Number(b.id) - Number(a.id))
}

/** A campaign's lists; a sent campaign's are remembered (they never change). */
async function knownListIds(c: RawCampaign): Promise<string[]> {
  const known = sentListIds.get(c.id)
  if (known) return known
  const ids = await campaignListIds(c.id)
  if (c.status === '5') sentListIds.set(c.id, ids)
  return ids
}

function statusLabel(status: string): string {
  return status === '7'
    ? 'held for review'
    : (STATUS_NAMES[status] ?? `status ${status}`)
}

async function campaignListIds(
  campaignId: string,
  limits: CallLimits = {}
): Promise<string[]> {
  const data = await v3<{ campaignLists: Array<{ list: string }> }>(
    `campaigns/${acId(campaignId)}/campaignLists`,
    limits
  )
  return (data.campaignLists ?? []).map(l => String(l.list))
}

async function campaignMessageIds(
  campaignId: string,
  limits: CallLimits = {}
): Promise<string[]> {
  const data = await v3<{ campaignMessages: Array<{ messageid: string }> }>(
    `campaigns/${acId(campaignId)}/campaignMessages`,
    limits
  )
  return (data.campaignMessages ?? []).map(m => String(m.messageid))
}

async function message(
  messageId: string,
  limits: CallLimits = {}
): Promise<RawMessage> {
  const data = await v3<{ message: RawMessage }>(
    `messages/${acId(messageId)}`,
    limits
  )
  return data.message
}

async function listNames(): Promise<Map<string, string>> {
  return sharedRead('lists', 5 * 60_000, async () => {
    const data = await v3<{ lists: Array<{ id: string; name: string }> }>(
      'lists?limit=100'
    )
    return new Map((data.lists ?? []).map(l => [String(l.id), l.name]))
  })
}

/** Active contacts on a list — the number an approved send goes to. */
async function activeContactCount(listId: string): Promise<number | null> {
  return contactCount(
    `contacts?listid=${encodeURIComponent(listId)}&status=1&limit=1`
  )
}

/** How many contacts a contacts query matches (its meta.total); null when
 *  it can't be read, which every caller treats as "unknown", never 0. */
async function contactCount(query: string): Promise<number | null> {
  try {
    const data = await v3<{ meta?: { total?: string | number } }>(query)
    const total = data.meta?.total
    return total == null ? null : Number(total)
  } catch (err) {
    console.warn(
      `[newsletter] counting ${query.split('&limit')[0]} failed: ${err instanceof Error ? err.message : String(err)}`
    )
    return null
  }
}

/* ─── Waves: what ActiveCampaign holds ────────────────────────────────────
   ~/Newsletter/waves.py tags the contacts and makes one saved segment per
   wave (the WAVE CONTRACT in its docstring). Here the segments are found by
   name, their conditions checked, and each wave counted on the list. */

function wavePrefix(listId: string): string | null {
  if (isRealList(listId)) return WAVE_PREFIX_REAL
  if (TEST_LISTS.has(listId)) return WAVE_PREFIX_TEST
  return null
}

/** The list's waves with their tags; null when it has none; `{ error }`
 *  when they can't be used. `fresh` skips the minute's sharing (approval). */
async function readWaveSegments(
  listId: string,
  { fresh = false } = {}
): Promise<WaveSegment[] | { error: string } | null> {
  const prefix = wavePrefix(listId)
  if (!prefix) return null
  const read = async (): Promise<WaveSegment[] | { error: string } | null> => {
    let saved: Array<{ name: string; segmentId: string }>
    try {
      const data = await v3<{
        data?: Array<{
          id?: string
          attributes?: { name?: string; segment_id?: string }
        }>
      }>(`audiences?search=${encodeURIComponent(prefix.trim())}&page_size=100`)
      saved = (data.data ?? []).map(d => ({
        name: String(d.attributes?.name ?? ''),
        segmentId: String(d.attributes?.segment_id ?? d.id ?? ''),
      }))
    } catch (err) {
      // 404 = no saved segment matches: an empty result, not an error.
      if (err instanceof Error && /: 404 /.test(err.message)) saved = []
      else throw err
    }
    const found = parseWaveSegments(prefix, saved)
    if (!Array.isArray(found)) return found
    if (found.length === 0) return null
    const defs = await mapLimit(found, 3, async f => ({
      ...f,
      ...(await segmentConditions(f.segmentId, fresh)),
    }))
    const tags = waveTags(defs)
    if ('error' in tags) return tags
    return found.map((f, i) => ({
      wave: f.wave,
      waves: found.length,
      name: f.name,
      segmentId: f.segmentId,
      tagId: tags.tags[i],
    }))
  }
  return fresh ? read() : sharedRead(`waves:${prefix}`, 60_000, read)
}

/** A saved segment's conditions as (field, operator, value), and how its
 *  groups are joined. A condition on anything but a tag, or one that counts
 *  (field_aggregate), comes back under another field name, so it can never
 *  pass for a wave's. */
async function segmentConditions(
  id: string,
  fresh: boolean
): Promise<{
  conditions: Array<{ field: string; op: string; value: string }>
  groupOps: string[]
}> {
  const read = async () => {
    const r = await v3<{ data?: unknown }>(`segmentsV2/${segmentId(id)}`)
    const d = (Array.isArray(r.data) ? r.data[0] : r.data) as
      | {
          attributes?: {
            segment_conditions?: Array<{
              object_type?: string
              field_aggregate?: unknown
              fields?: Array<{
                name?: string
                operator?: string
                value?: unknown
              }>
            }>
            segment_condition_groups?: Array<{ operator?: string }>
            segment_condition_group_operator?: string
          }
        }
      | undefined
    const at = d?.attributes ?? {}
    const conditions = (at.segment_conditions ?? []).flatMap(c =>
      (c.fields ?? []).map(f => ({
        field:
          c.object_type === 'tag' && c.field_aggregate == null
            ? String(f.name ?? '')
            : `${String(c.object_type)}.${String(f.name ?? '')}${c.field_aggregate == null ? '' : '(aggregate)'}`,
        op: String(f.operator ?? ''),
        value: String(f.value ?? ''),
      }))
    )
    const groupOps = [
      ...(at.segment_condition_groups ?? []).map(g => String(g.operator ?? '')),
      String(at.segment_condition_group_operator ?? 'and'),
    ]
    return { conditions, groupOps }
  }
  // A segment's conditions can be edited in ActiveCampaign's app, so even
  // the page's copy is only kept for ten minutes.
  return fresh ? read() : sharedRead(`segment:${id}`, 10 * 60_000, read)
}

/** Each wave's active contacts on the list, by the wave contract: a tagged
 *  wave is contacts?listid&status=1&tagid (the segmentid filter ignores
 *  listid), the last wave the rest of the list's active contacts. */
async function waveCounts(
  listId: string,
  segments: WaveSegment[],
  active: number | null,
  { fresh = false } = {}
): Promise<Array<number | null>> {
  const count = (tagId: string) => {
    const query = `contacts?listid=${encodeURIComponent(listId)}&status=1&tagid=${encodeURIComponent(tagId)}&limit=1`
    // The page rereads every 30 seconds; the approval counts afresh.
    return fresh
      ? contactCount(query)
      : sharedRead(`count:${query}`, 30_000, () => contactCount(query))
  }
  const tagged = await mapLimit(
    segments.filter(s => s.tagId != null),
    3,
    s => count(s.tagId!)
  )
  const known = tagged.every(n => n != null)
  const rest =
    active != null && known
      ? active - tagged.reduce<number>((a, n) => a + (n ?? 0), 0)
      : null
  return [...tagged, rest != null && rest >= 0 ? rest : null]
}

/** Where the send watcher keeps its 18-hour verdict on each wave. */
const HEALTH_PREFIX = 'aisafety:newsletter:health:'

/** The watcher's verdicts on these campaigns (none on a laptop without
 *  Upstash, or before the watcher has judged them). */
async function readHealth(ids: string[]): Promise<Map<string, WaveHealth>> {
  const redis = kv()
  const out = new Map<string, WaveHealth>()
  if (!redis || ids.length === 0) return out
  const got = await Promise.all(
    ids.map(id => redis.get<WaveHealth>(HEALTH_PREFIX + id))
  )
  ids.forEach((id, i) => {
    const h = got[i]
    if (h && typeof h === 'object') out.set(id, h)
  })
  return out
}

/** A wave's numbers: the campaign read on its own (the list read can lag),
 *  and its complaints from the v1 report, shared for a minute. */
async function waveSentInfo(
  c: RawCampaign,
  health: WaveHealth | undefined,
  offset: string,
  listId: string
): Promise<WaveSent> {
  const [full, totals] = await Promise.all([
    sharedRead(`campaign:${c.id}`, 60_000, () =>
      v3<{ campaign?: RawCampaign }>(`campaigns/${acId(c.id)}`).then(
        d => d.campaign ?? c
      )
    ).catch(err => {
      console.warn(
        `[newsletter] reading campaign ${c.id}'s numbers failed: ${err instanceof Error ? err.message : String(err)}`
      )
      return c
    }),
    sharedRead(`unsubtotals:${c.id}`, 60_000, () =>
      v1report('campaign_report_unsubscription_totals', { campaignid: c.id })
    ),
  ])
  const num = (v: unknown) =>
    v == null || String(v).trim() === '' || Number.isNaN(Number(v))
      ? null
      : Number(v)
  const hard = num(full.hardbounces)
  const soft = num(full.softbounces)
  const finished =
    full.status === '5' ? instantMs(full.ldate ?? null, offset) : NaN
  const verdict = health?.verdict
  return {
    campaignId: c.id,
    status: statusLabel(full.status),
    scheduledAt:
      full.status === '1' || full.status === '7'
        ? sdateInstant(full.sdate ?? null, offset)
        : null,
    canCancel: stopActionsFor(full.status, [listId]).includes('cancel'),
    finishedAt: Number.isNaN(finished)
      ? null
      : new Date(finished).toISOString(),
    sent: num(full.send_amt) ?? 0,
    bounces: hard == null && soft == null ? null : (hard ?? 0) + (soft ?? 0),
    unsubscribes: num(full.unsubscribes),
    verifiedOpens: num(full.verified_unique_opens),
    spamComplaints: totals ? num(totals.spam_complaints) : null,
    health:
      verdict === 'green' || verdict === 'amber' || verdict === 'red'
        ? verdict
        : null,
  }
}

/** Pure: why card edits must wait, or null: a send of this issue that shares
 *  the draft's email (every wave is made from the draft's message) is still
 *  scheduled, sending, paused or held, and an edit would change what it
 *  sends after the checks were ticked. With approve once that is from the
 *  approval until the last wave has gone: the email is frozen as approved. */
export function editLockFor(live: IssueSend[]): string | null {
  const going = live
    .filter(c => isLiveCampaign(c) && !FINISHED.has(c.status))
    .sort((a, b) => (waveOf(a.name)?.wave ?? 0) - (waveOf(b.name)?.wave ?? 0))
  if (going.length === 0) return null
  if (going.length === 1) {
    const [c] = going
    const w = waveOf(c.name)
    return `${w ? `Wave ${w.wave} of this issue` : 'This issue'} (campaign ${c.id}) is ${statusLabel(c.status)} and uses this draft’s email, so card edits are off until it has finished sending`
  }
  return `${capitalize(waveList(going.map(c => waveOf(c.name)?.wave ?? 0)))} of this issue are scheduled or going out and send this draft’s email as it was approved, so card edits are off until the last of them has gone (or the rest are canceled)`
}

/** Pure: why the issue's draft must stay, or null: waves of the issue are
 *  still to go out (scheduled, sending, paused or held), and a canceled one
 *  is approved again from the draft. Deleting it wouldn't stop them either:
 *  they send the draft's message, which stays. */
export function wavesStillToGo(live: IssueSend[]): string | null {
  const going = live
    .filter(
      c =>
        waveOf(c.name) != null && isLiveCampaign(c) && !FINISHED.has(c.status)
    )
    .map(c => waveOf(c.name)!.wave)
  if (going.length === 0) return null
  return `${capitalize(waveList(going))} of this issue ${going.length === 1 ? 'is' : 'are'} still to go out, and a canceled wave is approved again from this draft. Deleting it wouldn’t stop them: to stop the issue, cancel its waves (under Recent sends)`
}

/** Pure: "waves 2–4" for a run of numbers, "waves 2, 4" otherwise, "wave 3"
 *  for one. */
export function waveList(numbers: number[]): string {
  const n = [...numbers].sort((a, b) => a - b)
  if (n.length === 1) return `wave ${n[0]}`
  const run = n.every((x, i) => i === 0 || x === n[i - 1] + 1)
  return run ? wavesLabel(n[0], n[n.length - 1]) : `waves ${n.join(', ')}`
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1)
}

/** The list's waves and where this issue stands in them, for the page:
 *  null when the list has no waves. `live` = this issue's live campaigns on
 *  the list; `active` = the list's active contacts; `offset` = the
 *  account's UTC offset (accountUtcOffset); `now` = the read's time, for
 *  the holds. */
async function wavePlanFor(
  listId: string,
  live: RawCampaign[],
  active: number | null,
  offset: string,
  now: Date
): Promise<{ plan: WavePlan; progress: WaveProgress | null } | null> {
  const wholeList = warmupRefusal(listId, active, null) == null && !live.length
  const timing = waveTiming(listId)
  const spacingMinutes = Math.round(timing.spacingMs / MINUTE_MS)
  const empty = (error: string): { plan: WavePlan; progress: null } => ({
    plan: {
      error,
      waves: [],
      active,
      reached: 0,
      next: null,
      notBefore: null,
      startFrom: null,
      spacingMinutes,
      holds: [],
      wait: null,
      blocked: null,
      wholeList,
      going: live.some(c => !FINISHED.has(c.status)),
    },
    progress: null,
  })
  let segs: WaveSegment[] | { error: string } | null
  try {
    segs = await readWaveSegments(listId)
  } catch (err) {
    console.warn(
      `[newsletter] reading the wave segments failed: ${err instanceof Error ? err.message : String(err)}`
    )
    return empty(
      'the wave segments couldn’t be read just now – try again in a minute'
    )
  }
  if (segs == null) return null
  if ('error' in segs) return empty(segs.error)
  const waves = segs
  const waveIds = live.filter(c => waveOf(c.name)).map(c => c.id)
  let healthUnread = false
  const [counts, health] = await Promise.all([
    waveCounts(listId, waves, active),
    readHealth(waveIds).catch(err => {
      console.warn(
        `[newsletter] reading the watcher's verdicts failed: ${err instanceof Error ? err.message : String(err)}`
      )
      healthUnread = true
      return new Map<string, WaveHealth>()
    }),
  ])
  const progress = waveProgress(waves.length, live, health, offset, timing)
  const sent = await mapLimit(progress.byWave, 3, c =>
    c
      ? waveSentInfo(c as RawCampaign, health.get(c.id), offset, listId)
      : Promise.resolve(null)
  )
  const iso = (ms: number | null) =>
    ms == null ? null : new Date(ms).toISOString()
  // Without the verdicts nothing tells a missing one from an unread one, and
  // the approval would fail on the same read: wait rather than call the
  // watcher late.
  const unread = healthUnread && progress.next != null && progress.next > 1
  return {
    plan: {
      error: null,
      waves: waves.map((s, i) => ({
        wave: s.wave,
        waves: s.waves,
        label: s.name,
        segmentId: s.segmentId,
        count: counts[i],
        sent: sent[i],
      })),
      active,
      reached: sent.reduce((n, s) => n + (s?.sent ?? 0), 0),
      next: progress.next,
      notBefore: iso(progress.notBefore),
      startFrom: iso(progress.startFrom),
      spacingMinutes,
      holds: unread ? progress.holds : holdsAt(progress, now),
      wait: unread
        ? 'the send watcher’s verdicts couldn’t be read just now – reload the page in a minute'
        : progress.wait,
      blocked: progress.blocked,
      wholeList,
      going: progress.going,
    },
    progress,
  }
}

/** How many campaigns ActiveCampaign held at the last read (its
 *  meta.total), so Analytics can say when the read window left some out. */
let campaignTotal: number | null = null

/** The newest CAMPAIGN_READ_WINDOW campaigns, newest first. AC ignores
 *  `orders[cdate]` (it returned the OLDEST first, 29 Sept 2026) but honours
 *  `orders[id]`, and ids only grow. `fresh` skips the few seconds' sharing
 *  between reads: the approval path reads right before it creates. */
async function allCampaigns({ fresh = false } = {}): Promise<RawCampaign[]> {
  const read = async () => {
    const data = await v3<{
      campaigns: RawCampaign[]
      meta?: { total?: string | number }
    }>(`campaigns?limit=${CAMPAIGN_READ_WINDOW}&orders[id]=DESC`)
    const total = Number(data.meta?.total ?? 0)
    campaignTotal = Number.isFinite(total) ? total : null
    if (total > CAMPAIGN_READ_WINDOW) {
      console.warn(
        `[newsletter] ActiveCampaign has ${total} campaigns; only the newest ${CAMPAIGN_READ_WINDOW} are read`
      )
    }
    return data.campaigns ?? []
  }
  return fresh ? read() : sharedRead('campaigns', 5_000, read)
}

/** How far back Analytics reads campaigns, a page of CAMPAIGN_READ_WINDOW
 *  at a time, at most. */
export const CAMPAIGN_READ_MAX = 2_000
/** Each later page starts this many campaigns before the one before ended,
 *  so a campaign deleted between two page reads (an approval deletes an
 *  issue's draft) can't push another one past both. */
const CAMPAIGN_PAGE_OVERLAP = 10
/** An issue's sending campaigns are made at most this long before it first
 *  goes out (approve once makes every wave at the press, the first five
 *  minutes later; a canceled wave approved again is made later still), so
 *  reading back to a week before a range finds every send of the issues
 *  first sent in it, and the earlier waves of any issue only some of whose
 *  waves fall in it. */
const MADE_BEFORE_FIRST_SEND_MS = 7 * 24 * HOUR_MS

/** Pure: whether Analytics should read another, older page of campaigns:
 *  ActiveCampaign holds more than the `read` so far (`total`, its
 *  meta.total; null = unknown, read no more), `max` isn't reached, and the
 *  oldest one read (`oldestMs`, its creation) isn't before `fromMs` (null =
 *  all of them). */
export function wantsOlderCampaigns(
  read: number,
  total: number | null,
  oldestMs: number,
  fromMs: number | null,
  max: number = CAMPAIGN_READ_MAX
): boolean {
  if (total == null || read >= total || read >= max) return false
  return fromMs == null || Number.isNaN(oldestMs) || oldestMs >= fromMs
}

/** The campaigns, newest first, back to the first one made before `fromMs`
 *  (every one for null), at most about CAMPAIGN_READ_MAX. The newest page
 *  is the one every other reader shares; the older ones are kept a minute.
 *  `complete` is false when the cap stopped the read short of `fromMs`. */
async function campaignsBackTo(
  fromMs: number | null
): Promise<{ campaigns: RawCampaign[]; complete: boolean }> {
  const newest = await allCampaigns()
  const byId = new Map(newest.map(c => [c.id, c]))
  const oldest = () => {
    const t = [...byId.values()]
      .map(c => timeOfCampaign(c.cdate))
      .filter(t => !Number.isNaN(t))
      .reduce((a, b) => Math.min(a, b), Infinity)
    return Number.isFinite(t) ? t : NaN
  }
  let end = newest.length
  let exhausted = newest.length < CAMPAIGN_READ_WINDOW
  while (
    !exhausted &&
    wantsOlderCampaigns(end, campaignTotal, oldest(), fromMs)
  ) {
    const offset = Math.max(0, end - CAMPAIGN_PAGE_OVERLAP)
    const page = await sharedRead(`campaigns@${offset}`, 60_000, async () => {
      const data = await v3<{ campaigns: RawCampaign[] }>(
        `campaigns?limit=${CAMPAIGN_READ_WINDOW}&offset=${offset}&orders[id]=DESC`
      )
      return data.campaigns ?? []
    })
    // A newer page's copy of a campaign is the fresher one.
    for (const c of page) if (!byId.has(c.id)) byId.set(c.id, c)
    end = offset + page.length
    exhausted = page.length < CAMPAIGN_READ_WINDOW
  }
  return {
    campaigns: [...byId.values()].sort((a, b) => Number(b.id) - Number(a.id)),
    complete:
      exhausted ||
      !wantsOlderCampaigns(end, campaignTotal, oldest(), fromMs, Infinity),
  }
}

/** The checks `ac.py verify` runs, as a list of problems (empty = OK), on
 *  what has already been read. */
function draftProblems(
  campaign: RawCampaign,
  listIds: string[],
  messageIds: string[],
  msg: RawMessage | null,
  expectedListId: string | null
): string[] {
  const problems: string[] = []
  if (campaign.status !== '0') {
    problems.push(
      `campaign status is ${STATUS_NAMES[campaign.status] ?? campaign.status}, expected draft`
    )
  }
  if (listIds.length !== 1) {
    problems.push(
      `campaign is wired to ${listIds.length} lists, expected exactly one`
    )
  } else if (expectedListId != null && listIds[0] !== expectedListId) {
    problems.push(
      `campaign is wired to list ${listIds[0]}, expected ${expectedListId}`
    )
  }
  if (messageIds.length !== 1) {
    problems.push(
      `campaign has ${messageIds.length} messages, expected exactly one`
    )
  } else if (msg) {
    const html = msg.html ?? ''
    const m = MARKER_RE.exec(html)
    if (!m) {
      problems.push(
        'content marker missing — the email was probably saved in the ActiveCampaign designer, which wipes pipeline content; rebuild the issue'
      )
    } else if (m[1] !== contentDigest(html)) {
      problems.push(
        'checksum mismatch — the content was changed outside the pipeline; rebuild the issue'
      )
    }
  }
  return problems
}

/** Read a draft and run the checks. The campaign, its lists and its messages
 *  are read side by side; `knownMessageId` (the page sends the one it
 *  listed) lets the message be read alongside them too, confirmed against
 *  the campaign's own message list afterwards. */
async function readDraft(
  draftId: string,
  expectedListId: string | null,
  knownMessageId?: string
): Promise<{
  campaign: RawCampaign
  problems: string[]
  listIds: string[]
  messageId: string | null
  msg: RawMessage | null
}> {
  // A draft the page still lists can be gone by the time a button is pressed
  // (approved in another tab, or replaced by a rebuild): every one of these
  // reads then answers 404, and that is "not found", not a failure.
  const gone = (err: Error) => {
    if (/: 404 /.test(err.message)) return null
    throw err
  }
  const [campaign, listIds, messageIds, early] = await Promise.all([
    v3<{ campaign?: RawCampaign }>(`campaigns/${acId(draftId)}`)
      .then(d => d.campaign ?? null)
      .catch(gone),
    campaignListIds(draftId).catch(gone),
    campaignMessageIds(draftId).catch(gone),
    knownMessageId
      ? message(knownMessageId).catch(() => null)
      : Promise.resolve(null),
  ])
  if (!campaign || !listIds || !messageIds)
    throw new DraftProblemError(['draft campaign not found'])
  const messageId = messageIds.length === 1 ? messageIds[0] : null
  const msg =
    messageId == null
      ? null
      : early && messageId === knownMessageId
        ? early
        : await message(messageId)
  return {
    campaign,
    problems: draftProblems(campaign, listIds, messageIds, msg, expectedListId),
    listIds,
    messageId,
    msg,
  }
}

/* ─── Pre-send checks ─────────────────────────────────────────────────────
   Run on every listed draft (the page shows them) and again inside the
   approval, which refuses on any block and on any warning the approver
   didn't tick in the confirm dialog. The pipeline's `ac.verify()` checks the
   same email from the other side. */

/** Something the approver must look at and tick before the send. */
export interface SendWarning {
  /** Stable while the finding is the same; changes when the text changes,
   *  so a tick given to older text doesn't count for newer text. */
  id: string
  kind: 'words' | 'date'
  text: string
}

export interface SendChecks {
  /** Refusals, one line each. */
  blocks: string[]
  warnings: SendWarning[]
}

/** AC's merge tags the pipeline writes on purpose; any other %TAG% is a
 *  leftover. */
const KNOWN_TAGS = new Set([
  'UNSUBSCRIBELINK',
  'WEBCOPY',
  'SENDER-INFO-SINGLELINE',
  // The reader's settings key in the footer's "Manage subscriptions" link
  // (src/lib/newsletter-manage.ts).
  'MANAGE_KEY',
])
/** Words a finished issue never contains (the 28 Sept 2026 Training
 *  rehearsal went out with "TEST" and "test" typed into two cards).
 *  Standalone only: "test-time compute" and "Testing" pass. So does a
 *  lowercase "test" that runs on into its sentence ("datasets that test how
 *  well AI…", Funding #32, 30 December 2026): one typed in to try an edit
 *  stands alone, ends its text or is typed twice. */
const LEFTOVER_RE =
  /(?<![\w-])(?:TEST|test(?!\s+(?!test\b)[a-z])|TODO|TBD|FIXME|lorem|Lorem|LOREM|xxx|XXX)(?![\w-])|\{\{|\}\}/g
const TAG_RE = /%([A-Z][A-Z0-9_-]*)%/g
/** Card lines that carry an event's dates or an application deadline. */
const DATE_FIELD_LABELS = new Set([
  'Dates',
  'Applications',
  'Accepting applications',
])
/** Older drafts (no field markers): the plain-text lines with a deadline. */
const DEADLINE_LINE_RE = /^\s+(?:Deadline:|Apply by|Closes\b|Applications? )/i

/** The words around a match, for the approver to find it by: whole words
 *  only, with "…" where the text goes on. */
function wordsAround(s: string, at: number, length: number): string {
  const flat = (t: string) => t.replace(/\s+/g, ' ')
  const before = flat(s.slice(0, at))
  const after = flat(s.slice(at + length))
  let from = Math.max(0, before.length - 40)
  while (from > 0 && before[from - 1] !== ' ') from--
  let to = Math.min(after.length, 40)
  while (to < after.length && after[to] !== ' ') to++
  const quote = `${before.slice(from)}${s.slice(at, at + length)}${after.slice(0, to)}`
  const more = (t: string) => (t.trim() ? '…' : '')
  return more(before.slice(0, from)) + quote.trim() + more(after.slice(to))
}

function shortHash(s: string): string {
  return createHash('sha256').update(s, 'utf8').digest('hex').slice(0, 10)
}

/** What a reader sees of the HTML: no comments, head or styles, tags as
 *  spaces (so text in neighbouring cells can't run together), entities
 *  resolved. */
function visibleText(html: string): string {
  return stripHtml(
    html
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<head[\s\S]*?<\/head>/i, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
  )
}

const MONTH_NAMES =
  'January|February|March|April|May|June|July|August|September|October|November|December|Sept|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Oct|Nov|Dec'
const DAY_MONTH_RE = new RegExp(
  `\\b(\\d{1,2})\\s+(${MONTH_NAMES})\\b\\.?(?:,?\\s+(\\d{4}))?`,
  'gi'
)
const MONTH_INDEX: Record<string, number> = {
  jan: 0,
  feb: 1,
  mar: 2,
  apr: 3,
  may: 4,
  jun: 5,
  jul: 6,
  aug: 7,
  sep: 8,
  oct: 9,
  nov: 10,
  dec: 11,
}

/** Pure: today's date where the day starts last (UTC−12), as UTC midnight.
 *  A date or deadline is only "past" once it is past everywhere. */
export function todayAnywhere(now: Date): Date {
  const t = new Date(now.getTime() - 12 * 3_600_000)
  return new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate()))
}

/** Pure: the latest date a card line names, as UTC midnight ("Apply by 5
 *  October for priority, 25 October at the latest" → 25 October; "20–21
 *  November" → 21 November). A date without a year takes the year that puts
 *  it nearest `today`. Null when the line names no date. */
export function latestDateIn(line: string, today: Date): Date | null {
  let latest: Date | null = null
  for (const m of line.matchAll(DAY_MONTH_RE)) {
    const day = Number(m[1])
    const month = MONTH_INDEX[m[2].slice(0, 3).toLowerCase()]
    const years = m[3]
      ? [Number(m[3])]
      : [-1, 0, 1].map(d => today.getUTCFullYear() + d)
    let best: Date | null = null
    for (const y of years) {
      const d = new Date(Date.UTC(y, month, day))
      if (d.getUTCDate() !== day) continue // 31 September and the like
      if (
        !best ||
        Math.abs(d.getTime() - today.getTime()) <
          Math.abs(best.getTime() - today.getTime())
      )
        best = d
    }
    if (best && (!latest || best > latest)) latest = best
  }
  return latest
}

function formatDay(d: Date): string {
  return d.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

/** Pure: every check that needs nothing but the email itself. */
export function contentChecks(input: {
  name: string
  listId: string
  subject: string
  /** The email with its card data inline, as the card code reads it. */
  html: string
  /** The email as it is saved and sent (card data stored off it), for the
   *  size limit. Defaults to `html`. */
  sentHtml?: string
  text: string
  fromEmail: string
  replyTo: string | null
  now: Date
}): SendChecks {
  const { name, listId, html, text } = input
  const blocks: string[] = []
  const warnings: SendWarning[] = []

  // The footer: one-click unsubscribe and the postal address (CAN-SPAM).
  for (const [tag, what] of [
    ['%UNSUBSCRIBELINK%', 'unsubscribe link'],
    ['%SENDER-INFO-SINGLELINE%', 'postal address'],
  ]) {
    if (!html.includes(tag))
      blocks.push(`the HTML has no ${what} (${tag}) – rebuild the issue`)
    if (!text.includes(tag))
      blocks.push(
        `the plain-text version has no ${what} (${tag}) – rebuild the issue`
      )
  }

  // The sender: our authenticated domain, and the address that belongs to
  // the list (a Training issue from events@ on the Events list is a mix-up).
  const from = input.fromEmail.trim().toLowerCase()
  const replyTo = (input.replyTo ?? '').trim().toLowerCase()
  if (!from.endsWith(SENDING_DOMAIN))
    blocks.push(
      `it comes from ${from || 'no address'}, not an address on news.aisafety.com`
    )
  if (replyTo && !replyTo.endsWith(SENDING_DOMAIN))
    blocks.push(`replies go to ${replyTo}, not an address on news.aisafety.com`)
  const real = REAL_LISTS[listId]
  if (real) {
    if (!name.startsWith(`${real.prefix} · `))
      blocks.push(
        `“${name}” isn’t a ${real.prefix} issue, but list ${listId} is the ${real.prefix} list`
      )
    if (from !== real.from)
      blocks.push(
        `list ${listId} sends from ${real.from}, but this draft comes from ${from}`
      )
  } else if (!TEST_LISTS.has(listId)) {
    blocks.push(`list ${listId} isn’t a newsletter list`)
  }

  const bytes = Buffer.byteLength(
    (input.sentHtml ?? html).replace(MARKER_RE, ''),
    'utf8'
  )
  if (bytes > MAX_HTML_BYTES)
    blocks.push(
      `the email is ${Math.round(bytes / 1000)} KB, over the ${MAX_HTML_BYTES / 1000} KB limit (Gmail cuts emails off at about 102 KB) – shorten the issue`
    )

  // Card text changed by hand on this page isn't flagged: an edit is the
  // approver's own choice (Bryce, 7 Oct 2026). A typo or a "test" left in
  // it is still caught by the leftover-word check below.

  // Leftovers: TEST, TODO, {{…}}, merge tags we never use. Every place in
  // the subject and the email; the plain-text version (rebuilt from the same
  // cards) only for what the email didn't already show.
  const seen = new Set<string>()
  const found = new Set<string>()
  const scan = (where: string, s: string, repeats: boolean) => {
    const plain = s.replace(/https?:\/\/\S+/g, ' ')
    for (const m of plain.matchAll(LEFTOVER_RE)) {
      if (!repeats && found.has(m[0])) continue
      const around = wordsAround(plain, m.index ?? 0, m[0].length)
      const key = `${where}|${m[0]}|${around}`
      if (seen.has(key)) continue
      seen.add(key)
      found.add(m[0])
      warnings.push({
        id: `words:${shortHash(key)}`,
        kind: 'words',
        text: `“${m[0]}” in the ${where}: “${around}”`,
      })
    }
    for (const m of plain.matchAll(TAG_RE)) {
      if (KNOWN_TAGS.has(m[1]) || found.has(m[0])) continue
      found.add(m[0])
      warnings.push({
        id: `words:${shortHash(m[0])}`,
        kind: 'words',
        text: `${m[0]} in the ${where} (a merge tag the pipeline never writes)`,
      })
    }
  }
  scan('subject', input.subject, true)
  scan('email', visibleText(html), true)
  scan('plain-text version', text, false)

  // Dates and deadlines already past (a late wave carries last week's
  // deadlines), read from the card lines, or from the plain text on drafts
  // built before the lines were marked (25 Sept 2026).
  const today = todayAnywhere(input.now)
  const past = (line: string) => {
    const d = latestDateIn(line, today)
    return d && d < today ? d : null
  }
  const segments = new Map(
    (readManifest(html)?.text ?? [])
      .filter(s => s.c)
      .map(s => [s.c as string, s.t])
  )
  for (const g of cardGroups(html) ?? []) {
    for (const c of g.cards) {
      const lines = c.fields.length
        ? c.fields
            .filter(f => DATE_FIELD_LABELS.has(f.label))
            .map(f => ({ name: f.name, label: f.label, value: f.value }))
        : (segments.get(`${g.id}:${c.key}`) ?? '')
            .split('\n')
            .filter(l => DEADLINE_LINE_RE.test(l))
            .map((l, i) => ({
              name: `t${i}`,
              label: 'Deadline',
              value: l.trim(),
            }))
      for (const l of lines) {
        const d = past(l.value)
        if (!d) continue
        warnings.push({
          id: `date:${g.id}:${c.key}:${l.name}:${shortHash(l.value)}`,
          kind: 'date',
          text: `“${c.title}” – ${l.label}: “${l.value}” (${formatDay(d)} has passed)`,
        })
      }
    }
  }
  return { blocks, warnings }
}

/** Pure: the click-counter links in an email, by link list:
 *  https://aisafety.com/api/nl/<list>/<n>. Anything under /api/nl/ that
 *  isn't that shape comes back under `bad` (a truncated or mangled link). */
export function nlLinkRefs(
  html: string,
  text: string
): { lists: Map<string, number[]>; bad: string[] } {
  const lists = new Map<string, number[]>()
  const bad = new Set<string>()
  const re = /https:\/\/(?:www\.)?aisafety\.com\/api\/nl\/[^\s"'<>]*/g
  for (const m of `${html}\n${text}`.matchAll(re)) {
    const link = m[0].replace(/&amp;/g, '&')
    const parts =
      /^https:\/\/(?:www\.)?aisafety\.com\/api\/nl\/([^/?#]+)\/(\d+)(?:[?#].*)?$/.exec(
        link
      )
    if (!parts || !LIST_ID_RE.test(parts[1])) {
      bad.add(link)
      continue
    }
    const ns = lists.get(parts[1]) ?? []
    if (!ns.includes(Number(parts[2]))) ns.push(Number(parts[2]))
    lists.set(parts[1], ns)
  }
  return { lists, bad: [...bad] }
}

/** Pure: what's wrong with one link list, for the links that use it.
 *  `data` is the parsed JSON, or 'missing' / 'unreadable' / 'malformed'. */
export function linkListProblems(
  listId: string,
  used: number[],
  data: unknown
): string[] {
  if (data === 'missing')
    return [
      `link list ${listId} isn’t on the Blob store, so every counted link would land on the homepage – rebuild the issue`,
    ]
  if (data === 'unreadable')
    return [
      `link list ${listId} couldn’t be read just now – try again in a minute`,
    ]
  const d = data as { v?: unknown; links?: unknown } | null
  if (data === 'malformed' || !d || d.v !== 1 || !Array.isArray(d.links))
    return [`link list ${listId} is malformed – rebuild the issue`]
  const links = d.links as Array<{ u?: unknown } | null>
  const out: string[] = []
  for (const n of [...used].sort((a, b) => a - b)) {
    const entry = links[n]
    if (n >= links.length || !entry) {
      out.push(
        `link ${n} of list ${listId} doesn’t exist (the list has ${links.length}) – rebuild the issue`
      )
      continue
    }
    let ok = false
    try {
      const url = new URL(String(entry.u ?? ''))
      ok = url.protocol === 'https:' || url.protocol === 'http:'
    } catch {
      ok = false
    }
    if (!ok)
      out.push(
        `link ${n} of list ${listId} isn’t a web address (${String(entry.u ?? '').slice(0, 80)}) – fix it and rebuild`
      )
  }
  return out
}

/** Link lists never change once written: a good read is kept. */
const goodLinkLists = new Map<string, unknown>()

async function readLinkListRaw(listId: string): Promise<unknown> {
  const hit = goodLinkLists.get(listId)
  if (hit) return hit
  const url = new URL(`${listId}.json`, LINKS_BASE)
  if (!url.href.startsWith(LINKS_BASE)) return 'malformed'
  let res: Response
  try {
    res = await fetch(url, {
      cache: 'no-store',
      signal: AbortSignal.timeout(8_000),
    })
  } catch {
    return 'unreadable'
  }
  if (res.status === 404 || res.status === 403) return 'missing'
  if (!res.ok) return 'unreadable'
  let data: unknown
  try {
    data = await res.json()
  } catch {
    return 'malformed'
  }
  goodLinkLists.set(listId, data)
  return data
}

/** Every click-counter link in the email resolves to a real destination. */
async function linkListBlocks(html: string, text: string): Promise<string[]> {
  const { lists, bad } = nlLinkRefs(html, text)
  const out = bad.map(
    b =>
      `a click-counter link is malformed (${b.slice(0, 80)}) – rebuild the issue`
  )
  const ids = [...lists.keys()]
  const data = await Promise.all(ids.map(readLinkListRaw))
  ids.forEach((id, i) =>
    out.push(...linkListProblems(id, lists.get(id) ?? [], data[i]))
  )
  return out
}

/** Why a subject line A/B test issue can't go out as one: the marker,
 *  the halves made from the email as it is now, and the second link list
 *  (the same links as the email's own, so the halves' clicks count apart). */
async function abBlocks(msg: RawMessage): Promise<string[]> {
  const html = msg.html ?? ''
  const test = abTestOf(html)
  if (test == null) return []
  if (test === 'malformed')
    return ['the email’s A/B test note is unreadable – rebuild the issue']
  const made = abVariants(
    { subject: msg.subject, html, text: msg.text ?? '' },
    test
  )
  if (typeof made === 'string') return [made]
  const used = [...nlLinkRefs(html, msg.text ?? '').lists.keys()]
  if (used.length !== 1 || used[0] !== test.p)
    return [
      `the email’s links use ${used.length === 1 ? `link list ${used[0]}` : `${used.length} link lists`}, not the A/B test’s ${test.p} – rebuild the issue`,
    ]
  const [p, s] = await Promise.all([
    readLinkListRaw(test.p),
    readLinkListRaw(test.s),
  ])
  return abListProblems(test, p, s)
}

/** What each half of an A/B test issue sees in the inbox, for the page;
 *  null for a usual issue or one abBlocks refuses. */
function abTestShown(msg: RawMessage): DraftSummary['abTest'] {
  const html = msg.html ?? ''
  const test = abTestOf(html)
  if (test == null || test === 'malformed') return null
  const made = abVariants(
    { subject: msg.subject, html, text: msg.text ?? '' },
    test
  )
  if (typeof made === 'string') return null
  return abHalves(msg.subject, previewText(html), made.line)
}

/** Pure: an issue's place in its newsletter's run (year, then week or issue
 *  number), from "Events · Week 41, 2026" / "Funding · Issue #21, 2026".
 *  Null for names the pipeline didn't write. */
export function issueOrder(name: string): number | null {
  const m = /(?:Week|Issue #)\s*(\d+),\s*(\d{4})/.exec(baseIssueName(name))
  return m ? Number(m[2]) * 1000 + Number(m[1]) : null
}

/** Pure: a block for each draft of an OLDER issue still waiting on the same
 *  list (`others` are the other drafts on it). Clear the old one first, so
 *  last week's issue can't go out later by habit. */
export function olderIssueBlocks(
  name: string,
  others: Array<{ id: string; name: string }>
): string[] {
  const mine = issueOrder(name)
  if (mine == null) return []
  return others
    .filter(o => {
      const theirs = issueOrder(o.name)
      return (
        theirs != null &&
        theirs < mine &&
        baseIssueName(o.name).split(' · ')[0] ===
          baseIssueName(name).split(' · ')[0]
      )
    })
    .map(
      o =>
        `an older issue, “${o.name}” (campaign ${o.id}), is still waiting on this list – have it deleted first (ac.py delete-draft ${o.id}), so it can’t be sent later by mistake`
    )
}

/** Pipeline drafts waiting for approval: draft campaigns whose message carries
 *  the content marker. Hand-made drafts in AC never show here. */
export async function listDrafts(): Promise<DraftSummary[]> {
  const [campaigns, names] = await Promise.all([allCampaigns(), listNames()])
  const drafts = campaigns.filter(c => c.status === '0')
  const found = await mapLimit(drafts, 3, async c => {
    const [messageIds, listIds] = await Promise.all([
      campaignMessageIds(c.id),
      campaignListIds(c.id),
    ])
    if (messageIds.length === 0) return null
    const msg = await message(messageIds[0])
    if (!MARKER_RE.test(msg.html ?? '')) return null
    return { c, messageIds, listIds, msg }
  })
  const pipeline = found.filter(f => f !== null)
  const now = new Date()
  const offset = await accountUtcOffset(campaigns)
  return mapLimit(pipeline, 3, async ({ c, messageIds, listIds, msg }) => {
    const listId = listIds.length === 1 ? listIds[0] : null
    const problems = draftProblems(c, listIds, messageIds, msg, null)
    // The cards as the page shows them. Card data that can't be read leaves
    // the panel empty for now; sendChecks blocks the send and says why.
    const shown = await inlineCards(msg.html ?? '').catch(err => {
      if (!(err instanceof CardsStoreError)) throw err
      console.warn(
        `[newsletter] draft ${c.id}: card data unreadable: ${err.detail}`
      )
      return null
    })
    const sameList = pipeline
      .filter(
        o =>
          o.c.id !== c.id && o.listIds.length === 1 && o.listIds[0] === listId
      )
      .map(o => ({ id: o.c.id, name: o.c.name }))
    const [activeContacts, checks, sent, designSince] = listId
      ? await Promise.all([
          activeContactCount(listId),
          sendChecks({ name: c.name, listId }, msg, sameList, now),
          sentOnList(campaigns, c.id, c.name, listId, null),
          designChangedSince(campaigns, c.name, listId, msg.html ?? ''),
        ])
      : [null, { blocks: [], warnings: [] }, [], null]
    const refusal = listId ? listRefusal(listId) : null
    const waved = listId
      ? await wavePlanFor(listId, sent, activeContacts, offset, now)
      : null
    const plan = waved?.plan ?? null
    // With usable waves the warm-up only rules out the whole list (the page
    // offers the waves instead); without, it blocks the send.
    const usableWaves = plan != null && plan.error == null
    const warmup =
      listId && !usableWaves
        ? warmupRefusal(listId, activeContacts, null)
        : null
    // "Already sent": the whole list got it, or every wave did and they have
    // all finished. Waves still to go show as the issue's schedule instead,
    // and Approve comes back for any that are canceled.
    const done =
      waved?.progress?.done === true
        ? (sent.find(s => waveOf(s.name) == null) ?? sent[0] ?? null)
        : null
    const alreadySent = usableWaves ? done : (sent[0] ?? null)
    const editLock = editLockFor(sent)
    const row: DraftSummary = {
      id: c.id,
      name: c.name,
      subject: msg.subject,
      fromEmail: msg.fromemail,
      fromName: msg.fromname,
      createdAt: c.cdate,
      messageId: msg.id,
      version: contentDigest(msg.html ?? ''),
      listId,
      listName: listId ? (names.get(listId) ?? null) : null,
      activeContacts,
      problems,
      blocks: [
        ...(refusal ? [refusal] : []),
        ...checks.blocks,
        ...(warmup
          ? [
              warmup,
              plan?.error ??
                'no wave segments were found in ActiveCampaign (~/Newsletter/waves.py makes them after the import)',
            ]
          : []),
      ],
      warnings: checks.warnings,
      alreadySent: alreadySent
        ? {
            campaignId: alreadySent.id,
            status: statusLabel(alreadySent.status),
          }
        : null,
      waves: plan,
      sendDelayMinutes: listId ? sendDelayMinutes(listId) : 0,
      editable:
        problems.length === 0 &&
        listId != null &&
        (!isRealList(listId) || canWriteRealListsHere()) &&
        editLock == null,
      // Not while a wave of the issue is still to go: a canceled wave is
      // approved again from this draft (deleteDraft refuses then too).
      deletable: deleteRefusal(listIds) == null && wavesStillToGo(sent) == null,
      editLock,
      preview: previewText(msg.html ?? ''),
      intro: await introOf(msg.html ?? ''),
      subjectEdit: subjectEditOf(msg.html ?? ''),
      abTest: abTestShown(msg),
      designChangedSince: designSince,
      cards: shown == null ? null : cardGroups(shown),
      removed: shown == null ? [] : removedCards(shown),
      removedSections: shown == null ? [] : removedSections(shown),
    }
    return row
  })
}

/** Every pre-send check for one draft: the email's own (contentChecks), its
 *  click-counter links, and older issues still waiting on the same list
 *  (`sameListDrafts` = the other drafts on its list). */
async function sendChecks(
  draft: { name: string; listId: string },
  msg: RawMessage,
  sameListDrafts: Array<{ id: string; name: string }>,
  now: Date
): Promise<SendChecks> {
  const sent = msg.html ?? ''
  const text = msg.text ?? ''
  // The card checks read the card data; the size limit measures the email
  // as it goes out, without it.
  let html = sent
  const cardBlocks: string[] = []
  try {
    html = await inlineCards(sent)
  } catch (err) {
    if (!(err instanceof CardsStoreError)) throw err
    cardBlocks.push(err.detail)
  }
  const own = contentChecks({
    name: draft.name,
    listId: draft.listId,
    subject: msg.subject ?? '',
    html,
    sentHtml: sent,
    text,
    fromEmail: msg.fromemail ?? '',
    replyTo: msg.reply2 ?? null,
    now,
  })
  return {
    blocks: [
      ...cardBlocks,
      ...own.blocks,
      ...(await linkListBlocks(sent, text)),
      ...(await abBlocks(msg)),
      // Highlights as the subject (newsletter-subject.ts): a subject that
      // names the listings as they were before an edit.
      ...subjectProblems(msg.subject ?? '', sent),
      ...olderIssueBlocks(draft.name, sameListDrafts),
    ],
    warnings: own.warnings,
  }
}

/** Why a send to this many people must name a wave, or null. */
function warmupRefusal(
  listId: string,
  active: number | null,
  wave: number | null
): string | null {
  if (!NEWSLETTER_WARMUP || !isRealList(listId) || wave != null) return null
  if (active == null)
    return `couldn’t read how many people are on list ${listId} – try again in a minute`
  return active > MAX_UNSEGMENTED_SEND
    ? `the warm-up is on: list ${listId} has ${active} active contacts, more than ${MAX_UNSEGMENTED_SEND}, so this issue must go out in waves – choose a wave to send`
    : null
}

const PREHEADER_RE = /<div style="display:none[^"]*"[^>]*>([\s\S]*?)<\/div>/

/** The preheader the renderer hides at the top of the email: the text mail
 *  apps show after the subject in the inbox. Tags stripped, the invisible
 *  padding (nbsp + zero-width non-joiner, as entities or characters) and
 *  common entities resolved. */
export function previewText(html: string): string | null {
  const m = PREHEADER_RE.exec(html)
  if (!m) return null
  const text = stripHtml(m[1])
  return text || null
}

const DESIGN_RE = /<!--aisafety-design:([0-9a-f]{12})-->/

/** The design fingerprint the pipeline stamps on each email since 12 Nov
 *  2026 (~/Newsletter/design.py): the same sample issue drawn by the build's
 *  code, so it changes only when the email is drawn differently (shell,
 *  glow, footer, card layout), never with a week's listings or words. Null
 *  for an email without one. */
export function designOf(html: string): string | null {
  return DESIGN_RE.exec(html)?.[1] ?? null
}

/** The newest issue, other than `draftName`'s own, that has reached readers
 *  in the newsletter of the real list `listId`: its name without any wave
 *  suffix ("Events · Week 45, 2026"), or null. */
export function lastIssueSent(
  campaigns: Array<{
    id: string
    name: string
    status: string
    send_amt?: string | null
  }>,
  draftName: string,
  listId: string
): string | null {
  const real = REAL_LISTS[listId]
  if (!real) return null
  const prefix = `${real.prefix} · `
  const own = baseIssueName(draftName)
  const last = campaigns
    .filter(c => {
      const name = baseIssueName(c.name)
      return reachedReaders(c) && name.startsWith(prefix) && name !== own
    })
    .sort((a, b) => Number(b.id) - Number(a.id))[0]
  return last ? baseIssueName(last.name) : null
}

/** The last issue sent on the draft's list ("Week 45, 2026", without the
 *  newsletter's name) when its design differs from the draft's: then a Send
 *  test is worth it before approving (Bryce, 12 Nov 2026). Null when the
 *  design is the same, when either email has no fingerprint (built before
 *  12 Nov 2026), or when that issue can't be read just now: the note is a
 *  hint, so it never holds the page up. */
async function designChangedSince(
  campaigns: RawCampaign[],
  draftName: string,
  listId: string,
  html: string
): Promise<string | null> {
  const mine = designOf(html)
  const last = mine ? lastIssueSent(campaigns, draftName, listId) : null
  if (!mine || !last) return null
  try {
    const theirs = designOf(
      (await sentIssueHtmlIn(campaigns, last, listId)) ?? ''
    )
    return theirs && theirs !== mine
      ? last.slice(`${REAL_LISTS[listId].prefix} · `.length)
      : null
  } catch (err) {
    console.warn(`[newsletter] design check skipped for ${draftName}`, err)
    return null
  }
}

/** An HTML fragment as one line of plain text: tags dropped, the entities
 *  the renderer writes resolved, whitespace collapsed. */
function stripHtml(fragment: string): string {
  // Strip tags until none are left, so a tag split around another one
  // ("<scr<b>ipt>") can't survive a single pass.
  let text = fragment
  for (let prev = ''; prev !== text; ) {
    prev = text
    text = dropTags(text)
  }
  return text
    .replace(/&nbsp;|&zwnj;|&#8204;|\u00a0|\u200c/g, ' ')
    .replace(/&rsquo;/g, '\u2019')
    .replace(/&lsquo;/g, '\u2018')
    .replace(/&ndash;/g, '\u2013')
    .replace(/&mdash;/g, '\u2014')
    .replace(/&middot;/g, '\u00b7')
    .replace(/&#x([0-9a-f]+);/gi, (_, h: string) =>
      String.fromCodePoint(parseInt(h, 16))
    )
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim()
}

/** One pass of tag removal: everything from each "<" to the next ">" goes.
 *  The same result as replacing /<[^>]*>/g, read once from left to right so
 *  the time stays in step with the length whatever the text holds. */
function dropTags(text: string): string {
  let out = ''
  let at = 0
  for (;;) {
    const open = text.indexOf('<', at)
    const close = open === -1 ? -1 : text.indexOf('>', open + 1)
    if (close === -1) break
    out += text.slice(at, open)
    at = close + 1
  }
  return out + text.slice(at)
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

/** escapeHtml, plus double quotes, for text inside a double-quoted
 *  attribute such as a card's href. */
function escapeAttr(s: string): string {
  return escapeHtml(s).replace(/"/g, '&quot;')
}

/** The most recent sends (and anything scheduled or stuck), newest first.
 *  Their opens, clicks and the rest are on /admin/analytics' Newsletters
 *  tab (readSendStats). */
export async function listRecent(limit = 12): Promise<SentSummary[]> {
  const [campaigns, names] = await Promise.all([allCampaigns(), listNames()])
  // A send that can still be canceled, paused, stopped or resumed stays on
  // the page however old it is: one held for ActiveCampaign's review for
  // days must keep its Cancel button.
  const sends = campaigns
    .filter(c => c.status in STATUS_NAMES)
    .sort((a, b) =>
      String(b.ldate ?? b.sdate ?? '').localeCompare(
        String(a.ldate ?? a.sdate ?? '')
      )
    )
  const shown = sends.filter((c, i) => i < limit || STILL_GOING.has(c.status))
  // Every send of an issue that's shown, so its row adds up all its waves
  // (the newest 12 left out Training Week 41's first wave, 15 Oct 2026).
  const issues = new Set(
    shown.map(c => baseIssueName(c.name)).filter(n => n !== '')
  )
  const recent = sends.filter(
    c => shown.includes(c) || issues.has(baseIssueName(c.name))
  )
  const [lists, offset] = await Promise.all([
    mapLimit(recent, 3, knownListIds),
    accountUtcOffset(campaigns),
  ])
  const rows = recent.map((c, i): SentSummary => {
    const listIds = lists[i]
    const baseName = baseIssueName(c.name)
    return {
      id: c.id,
      name: c.name,
      status: STATUS_NAMES[c.status],
      scheduledFor: c.sdate,
      scheduledAt: sdateInstant(c.sdate, offset),
      sentAt: c.ldate,
      sentTo: Number(c.send_amt ?? 0),
      listNames: listIds.map(id => names.get(id) ?? `list ${id}`),
      baseName,
      wave: waveOf(c.name),
      // Only a segment id that is there and 0 counts: a list read without
      // the field says nothing either way.
      segmentLost:
        waveOf(c.name) != null &&
        c.segmentid != null &&
        String(c.segmentid).trim() === '0',
      group: `${listIds.join(',')}|${baseName}`,
      actions: stopActionsFor(c.status, listIds),
    }
  })
  return groupSends(rows)
}

/** Pure: rows of one issue on one list next to each other, where the
 *  newest of them stands, waves highest first; otherwise the order stays. */
export function groupSends<
  T extends { group: string; wave: { wave: number } | null },
>(rows: T[]): T[] {
  const order: string[] = []
  const by = new Map<string, T[]>()
  for (const r of rows) {
    const g = by.get(r.group)
    if (g) g.push(r)
    else {
      by.set(r.group, [r])
      order.push(r.group)
    }
  }
  return order.flatMap(g =>
    by.get(g)!.sort((a, b) => (b.wave?.wave ?? 0) - (a.wave?.wave ?? 0))
  )
}

/** Pure: AC's sdate as an ISO instant. The v3 API writes it with the
 *  account's offset; the v1 form (`YYYY-MM-DD HH:MM:SS`) is read in
 *  `offset`. Null when it's neither. */
export function sdateInstant(
  sdate: string | null,
  offset: string
): string | null {
  if (!sdate) return null
  const s = sdate.trim()
  const withZone = /[+-]\d{2}:\d{2}$|Z$/.test(s)
    ? s
    : /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}$/.test(s)
      ? `${s.replace(' ', 'T')}${offset}`
      : null
  const at = withZone ? Date.parse(withZone) : NaN
  return Number.isNaN(at) ? null : new Date(at).toISOString()
}

/** Pure: any AC timestamp (sdate, ldate…) as epoch ms, read the way
 *  sdateInstant reads it; NaN when it's missing or unreadable. */
function instantMs(stamp: string | null, offset: string): number {
  const iso = sdateInstant(stamp, offset)
  return iso == null ? NaN : Date.parse(iso)
}

/* ─── Reorderable cards ─────────────────────────────────────────────── */

const CARD_OPEN = '<!--card:g'
const CARD_CLOSE = '<!--/card-->'
const MANIFEST_RE = /<!--aisafety-cards:([A-Za-z0-9+/=]+)-->/

export interface CardInfo {
  key: string
  title: string
  /** Hosted logo PNG (the same one the email shows), when the listing has one. */
  logo: string | null
  /** The card's "Consider applying if" line as plain text ('' when the card
   *  has none yet). Null when the card cannot carry one (events, training,
   *  or a funding draft built before the manifest recorded it). */
  fit: string | null
  /** Pen's original line as plain text, from the manifest, so an edit can
   *  be recognised and undone. Null for drafts built before 16 Sept 2026. */
  pipelineFit: string | null
  /** Pen's own line on a funder that takes no applications, as plain text:
   *  the second paragraph of a "not open yet" card, the only one of a
   *  "Recently closed" card. '' once it has been emptied here; null when
   *  the card was built without one. */
  note: string | null
  /** That line as built, so an edit can be recognised and undone. */
  pipelineNote: string | null
  /** Every piece of text on the card that can be edited, in the order the
   *  email shows it (title, lines under it, description, rows at the
   *  bottom). Empty for drafts built before 25 Sept 2026. */
  fields: CardField[]
  /** The lines this kind of card can show that this one lacks (2 Dec 2026),
   *  which the editor offers as empty boxes; typing in one adds the line.
   *  `at` = the index in `fields` the box sits before (fields.length = after
   *  the last). */
  slots: CardSlot[]
  /** The manifest says the site's own card code drew this card: Funding
   *  cards since 28 Oct 2026, unless PEN_CARDS switched them back to Pen's
   *  wording. Events and Training cards never carry the flag (it would
   *  change their emails); theirs come from the site since 2 Oct 2026. */
  site: boolean
  /** Where the card links, as the email has it: a click-counter link
   *  (https://aisafety.com/api/nl/<list>/<n>), or the address itself in an
   *  email built before click counting. Null when the card isn't a link. */
  link: string | null
}

export interface CardSlot {
  /** The name the line gets once added (`bgrant`, `mtime`…). */
  name: string
  label: string
  at: number
}

export interface CardField {
  /** The marker name: `title`, `m0`… (lines under the title), `desc`,
   *  `b0`… (rows at the bottom). */
  name: string
  /** What the editor calls it ("Title", "Dates", "Stipend"…). */
  label: string
  /** The text now, plain. */
  value: string
  /** The text as the pipeline built it, when it has been edited since;
   *  null when it never was. */
  original: string | null
  /** The text carries a link, which a plain-text edit would drop. */
  hasLink: boolean
  /** The row's icon (`calendar`, `paper`…); null for the title and the
   *  description. Lets the listing check (newsletter-changes.ts) tell a
   *  changed line from a row that changed shape. */
  icon: string | null
  /** The icon the row was built with, once an edit here gave it another. */
  builtIcon?: string
  /** A line added on this page to a card that lacked it (its text as built
   *  is ''); emptying it takes it out again. */
  added: boolean
  /** The line of the site's listing this text is (newsletter-site-rows.ts),
   *  which "Use this … on the site too" writes; null when the listing has
   *  no such line. */
  site: SiteRow | null
}

export interface CardGroup {
  /** `g0`, `g1`… — the section's id in the card markers. */
  id: string
  /** The section heading ("New events", "Closing in the next two weeks"…). */
  label: string
  /** The heading as the pipeline built it: the same as `label` unless it
   *  was edited on this page. What tells the sections apart (the
   *  closing-soon count, a rebuild keeping the card order). */
  builtLabel: string
  /** The heading the email draws, which this page can rewrite (2 Dec
   *  2026); null when the email draws none there (a split issue's single
   *  section) or was built before headings could be edited. */
  heading: { value: string; original: string | null } | null
  /** In document order. */
  cards: CardInfo[]
}

interface ManifestCard {
  key: string
  title: string
  logo?: string | null
  /** Funding cards: Pen's "Consider applying if" HTML ('' when none). */
  fit?: string
  /** Pen's note line as built (HTML), recorded on its first edit. */
  note?: string
  /** Funding cards drawn by the site's funderCardProps (render.py, since
   *  28 Oct 2026); absent on Pen-worded cards. */
  site?: boolean
  /** Text as built, per field, recorded on the field's first edit. */
  o?: Record<string, string>
  /** A row's icon as built, recorded when an edit first changes it. */
  i?: Record<string, string>
}

interface Manifest {
  v: number
  /** `lo`: the heading as built, recorded on its first edit (setHeadingRaw). */
  groups: Array<{
    id: string
    label: string
    lo?: string
    cards: ManifestCard[]
  }>
  /** The plain-text email as segments; card segments carry `c` = `gN:KEY`,
   *  and an empty one `x` = `gN` where a removed section was. */
  text: TextSegment[]
  /** Cards taken out on this page, oldest first; a rebuild leaves them out
   *  too (render.py `merge_removals()`). */
  removed?: RemovedEntry[]
  /** Whole sections taken out on this page (2 Dec 2026), oldest first; a
   *  rebuild leaves them out too (render.py `merge_section_removals()`). */
  removedSections?: RemovedSectionEntry[]
}

interface TextSegment {
  t: string
  c?: string
  x?: string
}

/** A section on the manifest's `removedSections` list: `label` its heading
 *  then, `built` its heading as built (what a rebuild finds it by), `b` the
 *  name of its removal copy, `titles` its cards then. */
interface RemovedSectionEntry {
  g: string
  label: string
  built: string
  b: string
  titles: string[]
}

/** A card on the manifest's `removed` list. `p` (its place in Pen's order,
 *  null when the manifest had no entry for it), `d` (its place in the email)
 *  and `b` (the name of its removal copy) since 29 Oct 2026: an older entry
 *  can't be put back from this page. */
interface RemovedEntry {
  g: string
  key: string
  title: string
  p?: number | null
  d?: number
  b?: string
}

function readManifest(html: string): Manifest | null {
  const m = MANIFEST_RE.exec(html)
  if (!m) return null
  try {
    const data = JSON.parse(
      Buffer.from(m[1], 'base64').toString('utf8')
    ) as Manifest
    if (
      data?.v !== 1 ||
      !Array.isArray(data.groups) ||
      !Array.isArray(data.text)
    )
      return null
    return data
  } catch {
    return null
  }
}

interface Block {
  gid: string
  key: string
  start: number
  end: number
  raw: string
}

/** Pure: every `<!--card:gN:KEY-->…<!--/card-->` block, in document order.
 *  N is digits, KEY at least one character with no `>` in it, and a block
 *  ends at the first closing marker after its opening one. Read in a single
 *  pass with indexOf, so the time it takes grows in step with the email's
 *  length whatever the email holds. */
export function cardBlocks(html: string): Block[] {
  const out: Block[] = []
  let from = 0
  for (;;) {
    const start = html.indexOf(CARD_OPEN, from)
    if (start < 0) break
    from = start + 1
    // N: digits (char codes 48–57), then a colon.
    const digits = start + CARD_OPEN.length
    let i = digits
    while (html.charCodeAt(i) >= 48 && html.charCodeAt(i) <= 57) i++
    if (i === digits || html[i] !== ':') continue
    // KEY: up to the `-->` that the first `>` after it closes.
    const keyStart = i + 1
    const gt = html.indexOf('>', keyStart)
    if (gt < 0) break
    if (gt < keyStart + 3 || !html.startsWith('--', gt - 2)) {
      // An opening marker beginning before this `>` would end at it too.
      from = gt + 1
      continue
    }
    const close = html.indexOf(CARD_CLOSE, gt + 1)
    if (close < 0) break
    const end = close + CARD_CLOSE.length
    out.push({
      gid: html.slice(digits - 1, i),
      key: html.slice(keyStart, gt - 2),
      start,
      end,
      raw: html.slice(start, end),
    })
    from = end
  }
  return out
}

/** The cards as they currently sit in the email, grouped by section. Null
 *  when the email carries no markers (built before 10 Sept 2026). */
export function cardGroups(html: string): CardGroup[] | null {
  const manifest = readManifest(html)
  if (!manifest) return null
  const info = new Map<
    string,
    {
      title: string
      logo: string | null
      fit: string | null
      note: string | null
      site: boolean
      o: Record<string, string>
      i: Record<string, string>
    }
  >()
  for (const g of manifest.groups)
    for (const c of g.cards)
      info.set(`${g.id}:${c.key}`, {
        title: c.title,
        logo: typeof c.logo === 'string' && c.logo ? c.logo : null,
        fit: typeof c.fit === 'string' ? c.fit : null,
        note: typeof c.note === 'string' ? c.note : null,
        site: c.site === true,
        o: c.o && typeof c.o === 'object' ? c.o : {},
        i: c.i && typeof c.i === 'object' ? c.i : {},
      })
  const headings = new Map<string, string>()
  for (const m of html.matchAll(HEADING_RE)) headings.set(m[1], m[2])
  const groups = new Map<string, CardGroup>(
    manifest.groups.map(g => {
      const builtLabel = typeof g.lo === 'string' ? g.lo : g.label
      const heading = headings.get(g.id)
      return [
        g.id,
        {
          id: g.id,
          label: g.label,
          builtLabel,
          heading:
            heading === undefined
              ? null
              : {
                  value: stripHtml(heading),
                  original: g.label !== builtLabel ? builtLabel : null,
                },
          cards: [],
        },
      ]
    })
  )
  for (const b of cardBlocks(html)) {
    const g = groups.get(b.gid)
    if (!g) continue
    const meta = info.get(`${b.gid}:${b.key}`)
    const fit = FIT_HTML_RE.exec(b.raw)
    const pipelineFit = meta?.fit ?? null
    const note = findNote(b.raw)
    const pipelineNote = meta?.note ?? (note?.html || null)
    const kind = cardKind(manifest, b.gid, b.key)
    const fields = cardFields(b.raw, meta, kind)
    g.cards.push({
      key: b.key,
      title: meta?.title ?? b.key,
      logo: meta?.logo ?? null,
      fit: fit ? stripHtml(fit[1]) : pipelineFit != null ? '' : null,
      pipelineFit: pipelineFit != null ? stripHtml(pipelineFit) : null,
      note: pipelineNote != null ? stripHtml(note?.html ?? '') : null,
      pipelineNote: pipelineNote != null ? stripHtml(pipelineNote) : null,
      fields,
      slots: meta ? cardSlots(b.raw, kind, fields) : [],
      site: meta?.site ?? false,
      link: cardLink(b.raw),
    })
  }
  const out = [...groups.values()].filter(g => g.cards.length > 0)
  return out.length > 0 ? out : null
}

export class ReorderError extends Error {}

/** Pure: the email with each listed group's cards in the given order, plus
 *  the plain-text version rebuilt to match. Throws ReorderError when `order`
 *  is not exactly a permutation of a group's cards. Mirrors render.py
 *  `reorder_cards()`. */
export function reorderHtml(
  html: string,
  order: Record<string, string[]>
): { html: string; text: string } {
  const manifest = readManifest(html)
  if (!manifest) throw new ReorderError('no card manifest in this email')
  let blocks = cardBlocks(html)
  for (const [gid, keys] of Object.entries(order)) {
    const mine = blocks.filter(b => b.gid === gid)
    if (mine.length === 0) throw new ReorderError(`unknown group ${gid}`)
    const want = [...keys].sort()
    const have = mine.map(b => b.key).sort()
    if (
      want.length !== have.length ||
      new Set(keys).size !== keys.length ||
      want.some((k, i) => k !== have[i])
    ) {
      throw new ReorderError(
        `group ${gid}: the keys must be exactly its cards, each once`
      )
    }
    const first = mine[0]
    const last = mine[mine.length - 1]
    const span = html.slice(first.start, last.end)
    if (span !== mine.map(b => b.raw).join(''))
      throw new ReorderError(`group ${gid}: cards are not contiguous`)
    const byKey = new Map(mine.map(b => [b.key, b.raw]))
    html =
      html.slice(0, first.start) +
      keys.map(k => byKey.get(k) ?? '').join('') +
      html.slice(last.end)
    blocks = cardBlocks(html)
  }
  return { html, text: rebuildText(manifest, order) }
}

/** A card the page can't take out; `detail` is written for the page (routes
 *  send it, never a caught error's message). */
export class RemoveCardError extends Error {
  readonly detail: string
  constructor(detail: string) {
    super(detail)
    this.detail = detail
  }
}

/** What Put back needs to bring a removed card back, kept off the email (the
 *  manifest goes to every reader, and an Events email is close to its 96 KB
 *  limit): its block, its manifest entry and its text segment, as one JSON
 *  file on the Blob store named by its content, like the link lists. */
export interface RemovalCopy {
  /** Where it is stored: `newsletter/removed/<b>.json`. */
  path: string
  /** The JSON, exactly as stored. */
  body: string
  /** Its name: the first 16 hex characters of its SHA-256. */
  b: string
}

/** The JSON a removal copy holds. */
export interface RemovedCopy {
  v: number
  g: string
  key: string
  block: string
  card: ManifestCard | null
  text: string | null
}

/** The i-th place (from 0) that isn't in `taken`: a card's place with the
 *  section's removed cards still in it. */
function fullPlace(i: number, taken: Set<number>): number {
  for (let p = 0; ; p++) {
    if (taken.has(p)) continue
    if (i === 0) return p
    i--
  }
}

function placesOf(
  removals: RemovedEntry[],
  gid: string,
  field: 'p' | 'd'
): Set<number> {
  const out = new Set<number>()
  for (const r of removals) {
    const v = r[field]
    if (r.g === gid && typeof v === 'number' && Number.isInteger(v)) out.add(v)
  }
  return out
}

/** The manifest's `removed` list, as render.py `card_removals()` reads it. */
function removalsOf(manifest: Manifest): RemovedEntry[] {
  const removed = manifest.removed as unknown
  return Array.isArray(removed)
    ? removed.filter(
        (r): r is RemovedEntry =>
          !!r && typeof r === 'object' && !!(r as RemovedEntry).key
      )
    : []
}

/** Pure: the copy Put back needs, from the email before the card goes.
 *  Mirrors render.py `removal_copy()` byte for byte (fixture
 *  newsletter-card-put-back.json). */
export function removalCopy(
  html: string,
  gid: string,
  key: string
): RemovalCopy {
  const manifest = readManifest(html)
  if (!manifest) throw new RemoveCardError('no card manifest in this email')
  const block = cardBlocks(html).find(b => b.gid === gid && b.key === key)
  if (!block) throw new RemoveCardError(`unknown card ${gid}:${key}`)
  const group = manifest.groups.find(g => g.id === gid)
  const card = group?.cards.find(c => c.key === key) ?? null
  const seg = manifest.text.find(s => s.c === `${gid}:${key}`)
  const copy: RemovedCopy = {
    v: 1,
    g: gid,
    key,
    block: block.raw,
    card,
    text: seg ? seg.t : null,
  }
  const body = JSON.stringify(copy)
  const b = createHash('sha256').update(body, 'utf8').digest('hex').slice(0, 16)
  return { path: `newsletter/removed/${b}.json`, body, b }
}

/** Pure: the email without one card — its block, its plain-text segment and
 *  its manifest entry — with the plain text rebuilt in the cards' current
 *  order, and the card added to the manifest's `removed` list so a rebuild
 *  leaves it out too. The last card of a section can't go: its heading (or
 *  the whole email) would have nothing under it. The entry names the card's
 *  removal copy (`removalCopy()` on the same email), which must be stored
 *  before this email goes anywhere. Mirrors render.py `remove_card()` byte
 *  for byte (fixtures newsletter-card-remove.json, …-put-back.json). */
export function removeCardHtml(
  html: string,
  gid: string,
  key: string
): { html: string; text: string } {
  const manifest = readManifest(html)
  if (!manifest) throw new RemoveCardError('no card manifest in this email')
  const mine = cardBlocks(html).filter(b => b.gid === gid)
  const block = mine.find(b => b.key === key)
  if (!block) throw new RemoveCardError(`unknown card ${gid}:${key}`)
  if (mine.length === 1)
    throw new RemoveCardError(
      'it’s the only card in its section, so it can’t be removed on its own'
    )
  const removals = removalsOf(manifest)
  let title = key
  let p: number | null = null
  for (const g of manifest.groups) {
    if (g.id !== gid) continue
    const i = g.cards.findIndex(c => c.key === key)
    if (i >= 0) {
      title = g.cards[i].title || key
      p = fullPlace(i, placesOf(removals, gid, 'p'))
    }
    g.cards = g.cards.filter(c => c.key !== key)
  }
  const d = fullPlace(mine.indexOf(block), placesOf(removals, gid, 'd'))
  const { b } = removalCopy(html, gid, key)
  manifest.text = manifest.text.filter(seg => seg.c !== `${gid}:${key}`)
  manifest.removed = [
    ...(manifest.removed ?? []),
    { g: gid, key, title, p, d, b },
  ]
  const encoded = Buffer.from(JSON.stringify(manifest), 'utf8').toString(
    'base64'
  )
  const out = (html.slice(0, block.start) + html.slice(block.end)).replace(
    MANIFEST_RE,
    () => `<!--aisafety-cards:${encoded}-->`
  )
  const order: Record<string, string[]> = {}
  for (const b of cardBlocks(out)) (order[b.gid] ??= []).push(b.key)
  return { html: out, text: rebuildText(manifest, order) }
}

/** A card the page can't put back; `detail` is written for the page. */
export class PutBackError extends Error {
  readonly detail: string
  constructor(detail: string) {
    super(detail)
    this.detail = detail
  }
}

/** Exactly one card block, nothing around it. */
const ONE_CARD_RE = /^<!--card:(g\d+):([^>]+?)-->([\s\S]*?)<!--\/card-->$/

/** Pure: the email with a removed card back where it was — its block in the
 *  email, its manifest entry in Pen's order, its text segment — off the
 *  `removed` list, and the plain text rebuilt in the cards' current order.
 *  `copy` is its removal copy as read back (the caller checks it against the
 *  entry's `b`). Mirrors render.py `restore_card()` byte for byte (fixture
 *  newsletter-card-put-back.json). */
export function restoreCardHtml(
  html: string,
  copy: RemovedCopy
): { html: string; text: string } {
  const manifest = readManifest(html)
  if (!manifest) throw new PutBackError('no card manifest in this email')
  const { g: gid, key } = copy
  const removals = removalsOf(manifest)
  const entry = removals.find(r => r.g === gid && r.key === key)
  if (!entry)
    throw new PutBackError(
      `${gid}:${key} isn’t on this email’s list of removed cards`
    )
  const d = entry.d
  if (typeof d !== 'number' || !Number.isInteger(d))
    throw new PutBackError(
      'it was removed before Put back existed, so its place wasn’t recorded'
    )
  const one = ONE_CARD_RE.exec(copy.block ?? '')
  if (
    !one ||
    cardBlocks(copy.block).length !== 1 ||
    one[1] !== gid ||
    one[2] !== key
  )
    throw new PutBackError(`the saved copy isn’t the card ${gid}:${key}`)
  const group = manifest.groups.find(g => g.id === gid)
  const mine = cardBlocks(html).filter(b => b.gid === gid)
  if (!group || mine.length === 0)
    throw new PutBackError(`the section ${gid} isn’t in this email any more`)
  if (mine.some(b => b.key === key))
    throw new PutBackError('it’s in the email already')
  const others = removals.filter(r => !(r.g === gid && r.key === key))
  // Where the card goes among the `n` there now: its place minus the
  // section's cards still out before it.
  const place = (field: 'p' | 'd', at: number, n: number) => {
    let ahead = 0
    for (const v of placesOf(others, gid, field)) if (v < at) ahead++
    return Math.min(Math.max(at - ahead, 0), n)
  }
  const at = place('d', d, mine.length)
  const pos = at < mine.length ? mine[at].start : mine[mine.length - 1].end
  let out = html.slice(0, pos) + copy.block + html.slice(pos)
  if (copy.card != null) {
    const cards = group.cards
    const p = entry.p
    const i =
      typeof p === 'number' && Number.isInteger(p)
        ? place('p', p, cards.length)
        : cards.length
    group.cards = [...cards.slice(0, i), copy.card, ...cards.slice(i)]
  }
  if (copy.text != null) {
    const segs = manifest.text
    const segAt = (k: string) => {
      const n = segs.findIndex(s => s.c === `${gid}:${k}`)
      return n >= 0 ? n : null
    }
    const keys = group.cards.map(c => c.key)
    let where: number | null = null
    const i = keys.indexOf(key)
    if (i >= 0) {
      // Beside its neighbour in Pen's order: after the one before it, else
      // before the next one.
      for (const k of keys.slice(0, i).reverse()) {
        const n = segAt(k)
        if (n != null) {
          where = n + 1
          break
        }
      }
      if (where == null)
        for (const k of keys.slice(i + 1)) {
          const n = segAt(k)
          if (n != null) {
            where = n
            break
          }
        }
    }
    if (where == null) {
      const ns = segs.flatMap((s, n) =>
        (s.c ?? '').split(':', 1)[0] === gid ? [n] : []
      )
      if (ns.length === 0)
        throw new PutBackError(
          `the text version has nothing for the section ${gid}`
        )
      where = ns[ns.length - 1] + 1
    }
    manifest.text = [
      ...segs.slice(0, where),
      { c: `${gid}:${key}`, t: copy.text },
      ...segs.slice(where),
    ]
  }
  const rest = (manifest.removed ?? []).filter(
    r => !(r && typeof r === 'object' && r.g === gid && r.key === key)
  )
  if (rest.length > 0) manifest.removed = rest
  else delete manifest.removed
  const encoded = Buffer.from(JSON.stringify(manifest), 'utf8').toString(
    'base64'
  )
  out = out.replace(MANIFEST_RE, () => `<!--aisafety-cards:${encoded}-->`)
  const order: Record<string, string[]> = {}
  for (const b of cardBlocks(out)) (order[b.gid] ??= []).push(b.key)
  return { html: out, text: rebuildText(manifest, order) }
}

/** A card taken out of the email on this page, for the Removed list under
 *  the Reorder panel. */
export interface RemovedCard {
  group: string
  key: string
  title: string
  /** Its place and copy were recorded (removed since 29 Oct 2026, or kept
   *  out of a rebuild since then), so Put back can bring it back. */
  canPutBack: boolean
}

/** The cards on the manifest's `removed` list, oldest first. */
export function removedCards(html: string): RemovedCard[] {
  const manifest = readManifest(html)
  if (!manifest) return []
  return removalsOf(manifest).map(r => ({
    group: r.g,
    key: r.key,
    title: r.title || r.key,
    canPutBack:
      typeof r.d === 'number' &&
      Number.isInteger(r.d) &&
      typeof r.b === 'string' &&
      /^[0-9a-f]{16}$/.test(r.b),
  }))
}

/** The `b` of a card's entry on the `removed` list, or null. */
export function removalName(
  html: string,
  gid: string,
  key: string
): string | null {
  const manifest = readManifest(html)
  const r = manifest
    ? removalsOf(manifest).find(e => e.g === gid && e.key === key)
    : null
  return r && typeof r.b === 'string' && /^[0-9a-f]{16}$/.test(r.b) ? r.b : null
}

/** The plain-text email from the manifest's segments, with each listed
 *  group's card segments in `order`. */
function rebuildText(
  manifest: Manifest,
  order: Record<string, string[]>
): string {
  const textByKey = new Map<string, string>()
  for (const seg of manifest.text) if (seg.c) textByKey.set(seg.c, seg.t)
  const slots = new Map<string, string[]>(
    Object.entries(order).map(([gid, keys]) => [gid, [...keys]])
  )
  return manifest.text
    .map(seg => {
      if (!seg.c) return seg.t
      const gid = seg.c.split(':', 1)[0]
      const queue = slots.get(gid)
      if (!queue || queue.length === 0) return seg.t
      return textByKey.get(`${gid}:${queue.shift()}`) ?? seg.t
    })
    .join('')
}

/* ─── Section headings ──────────────────────────────────────────────── */

// render.py draws each section heading as `<!--h:gN-->…<!--/h-->` (since 2
// December 2026; a split issue's single section draws none). Bryce asked to
// rewrite them here after issue #28 put a funder that was only new to
// /funding under "Newly announced": "we need to be able to edit the header
// to newly announced / newly added". `setHeadingRaw()` is the same algorithm
// as render.py `set_heading()` — keep them in step (fixture
// __fixtures__/newsletter-heading-edit.json, ~/Newsletter
// tests/make_heading_fixture.py).
const HEADING_RE = /<!--h:(g\d+)-->([\s\S]*?)<!--\/h-->/g

/** A section heading in the plain-text version. Mirrors render.py
 *  `heading_line()`. */
function headingLine(label: string): string {
  return `== ${label.toUpperCase()} ==`
}

/** The plain text's `== OLD ==` line of group `gid` becomes `== NEXT ==`:
 *  the nth such line outside the cards, n = the groups before it with the
 *  same label. Unchanged when it isn't there. */
function setHeadingLine(
  manifest: Manifest,
  gid: string,
  old: string,
  next: string
): void {
  const at = manifest.groups.findIndex(g => g.id === gid)
  let nth = manifest.groups.slice(0, at).filter(g => g.label === old).length
  const want = headingLine(old)
  for (const seg of manifest.text) {
    if (seg.c) continue
    const lines = seg.t.split('\n')
    for (let i = 0; i < lines.length; i++) {
      if (lines[i] !== want) continue
      if (nth === 0) {
        lines[i] = headingLine(next)
        seg.t = lines.join('\n')
        return
      }
      nth--
    }
  }
}

/** Pure: the email with one section's heading replaced by `headingHtml`
 *  (an HTML fragment), the manifest's label following it (the heading as
 *  built kept under `lo` on its first edit) and the plain-text email rebuilt
 *  in the cards' current order. Mirrors render.py `set_heading()`. */
export function setHeadingRaw(
  html: string,
  gid: string,
  headingHtml: string
): { html: string; text: string } {
  const manifest = readManifest(html)
  if (!manifest) throw new FieldError('no card manifest in this email')
  const m = [...html.matchAll(HEADING_RE)].find(h => h[1] === gid)
  if (!m || m.index === undefined)
    throw new FieldError(`section ${gid} has no heading to edit`)
  const group = manifest.groups.find(g => g.id === gid)
  if (!group)
    throw new FieldError(`section ${gid} is missing from the manifest`)
  if (headingHtml !== m[2]) {
    const next = stripHtml(headingHtml)
    if (!Object.prototype.hasOwnProperty.call(group, 'lo'))
      group.lo = group.label
    setHeadingLine(manifest, gid, group.label, next)
    group.label = next
  }
  const encoded = Buffer.from(JSON.stringify(manifest), 'utf8').toString(
    'base64'
  )
  const start = m.index + `<!--h:${gid}-->`.length
  const out = (
    html.slice(0, start) +
    headingHtml +
    html.slice(start + m[2].length)
  ).replace(MANIFEST_RE, () => `<!--aisafety-cards:${encoded}-->`)
  const order: Record<string, string[]> = {}
  for (const b of cardBlocks(out)) (order[b.gid] ??= []).push(b.key)
  return { html: out, text: rebuildText(manifest, order) }
}

/** `setHeadingRaw()` for plain text from the page: whitespace collapsed,
 *  escaped. A heading can't be emptied. */
export function setHeadingHtml(
  html: string,
  gid: string,
  heading: string
): { html: string; text: string } {
  const clean = heading.replace(/\s+/g, ' ').trim()
  if (!clean) throw new FieldError('a heading can’t be empty')
  return setHeadingRaw(html, gid, escapeHtml(clean))
}

/* ─── Removed sections ──────────────────────────────────────────────── */

// Bryce, 2 Dec 2026: "I need to be able to delete an entire section", when
// issue #28's "Recently closed" was down to its last card, which can't be
// removed on its own. The section's heading, Pen's notes under it and its
// cards leave the email, which keeps `<!--x:gN-->` where they were; the
// plain text loses the heading's lines and the cards' segments (an empty
// `{ t: '', x: gN }` segment holds the place); the manifest's group moves to
// `removedSections`. What went is kept on the Blob store like a removed
// card's copy, so Put back brings it back. `removeSectionHtml()` and
// `sectionRemovalCopy()` are render.py `remove_section()` and
// `section_copy()` byte for byte (fixture
// __fixtures__/newsletter-section-remove.json, ~/Newsletter
// tests/make_section_remove_fixture.py); `restoreSectionHtml()` is this
// page's alone (a rebuild keeps a section out, never puts one back). Only a
// section whose heading the email marks (builds since 2 Dec 2026) can go,
// and never the last section with cards.
const SECTION_OUT_RE = /<!--x:(g\d+)-->/
const OPEN_TAG_RE = /^<[A-Za-z][A-Za-z0-9]*(?:\s[^<>]*)?>$/

/** The JSON a section's removal copy holds. */
export interface RemovedSectionCopy {
  v: number
  g: string
  /** Its heading's element through its last card. */
  html: string
  /** Its manifest group as it was. */
  group: Manifest['groups'][number]
  /** Its heading's lines in the plain text, with Pen's notes under it. */
  head: string
  /** Its cards' plain-text segments. */
  segs: TextSegment[]
}

/** Section `gid` of the email: `html.slice(start, end)` is its heading's
 *  element through its last card, and its heading's line starts at `offset`
 *  in text segment `si`. Throws RemoveCardError for a section that can't be
 *  taken out. Mirrors render.py `_section_parts()`. */
function sectionParts(
  html: string,
  gid: string
): {
  manifest: Manifest
  gi: number
  start: number
  end: number
  si: number
  offset: number
} {
  const manifest = readManifest(html)
  if (!manifest) throw new RemoveCardError('no card manifest in this email')
  const gi = manifest.groups.findIndex(g => g.id === gid)
  if (gi < 0) throw new RemoveCardError(`unknown section ${gid}`)
  const cards = cardBlocks(html)
  const mine = cards.filter(b => b.gid === gid)
  if (mine.length === 0)
    throw new RemoveCardError(`section ${gid} has no cards in this email`)
  if (cards.every(b => b.gid === gid))
    throw new RemoveCardError(
      'it’s the only section with cards, so it can’t be removed'
    )
  const h = [...html.matchAll(HEADING_RE)].find(m => m[1] === gid)
  if (!h || h.index === undefined)
    throw new RemoveCardError(
      'this email was built before a section could be removed here: rebuild it first'
    )
  const start = h.index > 0 ? html.lastIndexOf('<', h.index - 1) : -1
  if (
    start < 0 ||
    h.index > mine[0].start ||
    !OPEN_TAG_RE.test(html.slice(start, h.index))
  )
    throw new RemoveCardError(
      `section ${gid}’s heading isn’t where it should be`
    )
  const end = mine[mine.length - 1].end
  const span = html.slice(start, end)
  if (
    [...span.matchAll(HEADING_RE)].length !== 1 ||
    SECTION_OUT_RE.test(span) ||
    cardBlocks(span).some(b => b.gid !== gid)
  )
    throw new RemoveCardError(`section ${gid} isn’t in one piece in this email`)
  // Its heading's line: the nth `== LABEL ==` outside the cards, n = the
  // sections before it with the same label.
  const label = manifest.groups[gi].label
  let nth = manifest.groups.slice(0, gi).filter(g => g.label === label).length
  const want = headingLine(label)
  for (let si = 0; si < manifest.text.length; si++) {
    const seg = manifest.text[si]
    if (seg.c) continue
    let offset = 0
    for (const line of seg.t.split('\n')) {
      if (line === want) {
        if (nth === 0) return { manifest, gi, start, end, si, offset }
        nth--
      }
      offset += line.length + 1
    }
  }
  throw new RemoveCardError(
    `the text version has no heading for section ${gid}`
  )
}

function inSection(seg: TextSegment, gid: string): boolean {
  return (seg.c ?? '').split(':', 1)[0] === gid
}

/** Pure: the copy Put back needs to bring section `gid` back, from the
 *  email before it goes. Mirrors render.py `section_copy()` byte for byte. */
export function sectionRemovalCopy(html: string, gid: string): RemovalCopy {
  const { manifest, gi, start, end, si, offset } = sectionParts(html, gid)
  const copy: RemovedSectionCopy = {
    v: 1,
    g: gid,
    html: html.slice(start, end),
    group: manifest.groups[gi],
    head: manifest.text[si].t.slice(offset),
    segs: manifest.text.filter(s => inSection(s, gid)),
  }
  const body = JSON.stringify(copy)
  const b = createHash('sha256').update(body, 'utf8').digest('hex').slice(0, 16)
  return { path: `newsletter/removed/${b}.json`, body, b }
}

/** Pure: the email without section `gid` (heading, notes, cards), with the
 *  plain text rebuilt in the cards' current order. Its copy
 *  (`sectionRemovalCopy()` on the same email) must be stored before this
 *  email goes anywhere. Mirrors render.py `remove_section()` byte for byte. */
export function removeSectionHtml(
  html: string,
  gid: string
): { html: string; text: string } {
  const { manifest, gi, start, end, si, offset } = sectionParts(html, gid)
  const { b } = sectionRemovalCopy(html, gid)
  const [group] = manifest.groups.splice(gi, 1)
  const keep = manifest.text[si].t.slice(0, offset)
  const segs: TextSegment[] = []
  manifest.text.forEach((seg, n) => {
    if (n === si) {
      if (keep) segs.push({ t: keep })
      segs.push({ t: '', x: gid })
    } else if (!inSection(seg, gid)) segs.push(seg)
  })
  manifest.text = segs
  manifest.removedSections = [
    ...(manifest.removedSections ?? []),
    {
      g: gid,
      label: group.label,
      built: Object.prototype.hasOwnProperty.call(group, 'lo')
        ? (group.lo as string)
        : group.label,
      b,
      titles: group.cards.map(c => c.title || c.key),
    },
  ]
  const encoded = Buffer.from(JSON.stringify(manifest), 'utf8').toString(
    'base64'
  )
  const out = (
    html.slice(0, start) +
    `<!--x:${gid}-->` +
    html.slice(end)
  ).replace(MANIFEST_RE, () => `<!--aisafety-cards:${encoded}-->`)
  const order: Record<string, string[]> = {}
  for (const c of cardBlocks(out)) (order[c.gid] ??= []).push(c.key)
  return { html: out, text: rebuildText(manifest, order) }
}

/** Pure: the email with a removed section back where it was — its heading
 *  through its last card in place of `<!--x:gN-->`, its group back in the
 *  manifest, its text back in place of its empty segment — off the
 *  `removedSections` list, and the plain text rebuilt in the cards' current
 *  order. `copy` is its removal copy as read back (the caller checks it
 *  against the entry's `b`). Cards removed from it one by one before stay
 *  on the `removed` list. Putting back what went last gives the email as it
 *  was before, byte for byte. */
export function restoreSectionHtml(
  html: string,
  copy: RemovedSectionCopy
): { html: string; text: string } {
  const manifest = readManifest(html)
  if (!manifest) throw new PutBackError('no card manifest in this email')
  const gid = copy.g
  const entries = manifest.removedSections ?? []
  if (!entries.some(r => r.g === gid))
    throw new PutBackError(
      `section ${gid} isn’t on this email’s list of removed sections`
    )
  if (manifest.groups.some(g => g.id === gid))
    throw new PutBackError('that section is in the email already')
  const mark = `<!--x:${gid}-->`
  const at = html.indexOf(mark)
  if (at < 0 || html.indexOf(mark, at + 1) >= 0)
    throw new PutBackError('the email doesn’t say where that section was')
  const blocks = cardBlocks(copy.html)
  const heads = [...copy.html.matchAll(HEADING_RE)]
  if (
    blocks.length === 0 ||
    blocks.some(b => b.gid !== gid) ||
    heads.length !== 1 ||
    heads[0][1] !== gid ||
    copy.group?.id !== gid
  )
    throw new PutBackError(`the saved copy isn’t the section ${gid}`)
  const here = new Set(cardBlocks(html).map(b => b.key))
  const twice = blocks.find(b => here.has(b.key))
  if (twice)
    throw new PutBackError(
      `one of its cards (${twice.key}) is in the email already, in another section`
    )
  const si = manifest.text.findIndex(s => !s.c && s.x === gid)
  if (si < 0)
    throw new PutBackError(
      'the text version doesn’t say where that section was'
    )
  // Its heading's lines rejoin the text in front of them when that text was
  // cut from the same segment (render.py writes a section's heading into
  // the segment before its first card).
  const prev = si > 0 ? manifest.text[si - 1] : null
  const back: TextSegment[] = [...copy.segs]
  if (prev && !prev.c && prev.x === undefined)
    manifest.text[si - 1] = { ...prev, t: prev.t + copy.head }
  else back.unshift({ t: copy.head })
  manifest.text.splice(si, 1, ...back)
  // Sections are numbered in the order the email draws them.
  const n = Number(gid.slice(1))
  const i = manifest.groups.findIndex(g => Number(g.id.slice(1)) > n)
  manifest.groups.splice(i < 0 ? manifest.groups.length : i, 0, copy.group)
  const rest = entries.filter(r => r.g !== gid)
  if (rest.length > 0) manifest.removedSections = rest
  else delete manifest.removedSections
  const encoded = Buffer.from(JSON.stringify(manifest), 'utf8').toString(
    'base64'
  )
  const out = (
    html.slice(0, at) +
    copy.html +
    html.slice(at + mark.length)
  ).replace(MANIFEST_RE, () => `<!--aisafety-cards:${encoded}-->`)
  const order: Record<string, string[]> = {}
  for (const c of cardBlocks(out)) (order[c.gid] ??= []).push(c.key)
  return { html: out, text: rebuildText(manifest, order) }
}

/** A section taken out of the email on this page, for the Removed list
 *  under the Reorder panel. */
export interface RemovedSection {
  group: string
  label: string
  /** Its cards' titles when it went. */
  titles: string[]
}

/** The sections on the manifest's `removedSections` list, oldest first. */
export function removedSections(html: string): RemovedSection[] {
  const manifest = readManifest(html)
  const list = manifest?.removedSections as unknown
  if (!Array.isArray(list)) return []
  return list
    .filter(
      (r): r is RemovedSectionEntry =>
        !!r && typeof r === 'object' && typeof r.g === 'string'
    )
    .map(r => ({
      group: r.g,
      label: r.label || r.g,
      titles: Array.isArray(r.titles) ? r.titles.map(String) : [],
    }))
}

/** The `b` of a section's entry on the `removedSections` list, or null. */
function sectionRemovalName(html: string, gid: string): string | null {
  const manifest = readManifest(html)
  const r = (manifest?.removedSections ?? []).find(e => e?.g === gid)
  return r && typeof r.b === 'string' && /^[0-9a-f]{16}$/.test(r.b) ? r.b : null
}

/* ─── "Consider applying if" on funding cards ────────────────────────── */

// Exactly what render.py writes under the description (fit_div(), on the
// site's funder cards and on Pen-worded ones alike), and the matching
// plain-text line — change both sides together.
const FIT_HTML_RE =
  /<div style="margin-top:12px;"><span style="font-weight:600;">Consider applying if<\/span>: ([\s\S]*?)<\/div>/
const FIT_TEXT_PREFIX = '  Consider applying if: '
/** A program sub-link line; a new fit line goes in front of the first one. */
const SUBLINK_OPEN = '<div style="margin-top:8px;">'
/** The description block the fit line lives in. */
const DESCRIPTION_OPEN_RE = /<div class="pb"[^>]*>/

/** A "Consider applying if" edit the page can't make; `detail` is written
 *  for the page (routes send it, never a caught error's message). */
export class FitError extends Error {
  readonly detail: string
  constructor(detail: string) {
    super(detail)
    this.detail = detail
  }
}

function fitDiv(fitHtml: string): string {
  return `<div style="margin-top:12px;"><span style="font-weight:600;">Consider applying if</span>: ${fitHtml}</div>`
}

/** Index of the `</div>` closing the div whose opening tag ends at `from`. */
function divEnd(html: string, from: number): number {
  const re = /<div\b|<\/div>/g
  re.lastIndex = from
  let depth = 1
  for (let m = re.exec(html); m; m = re.exec(html)) {
    depth += m[0] === '</div>' ? -1 : 1
    if (depth === 0) return m.index
  }
  return -1
}

/** A card with no fit line yet: put `line` at the end of its description
 *  block, ahead of any program sub-links (where the renderer puts it). */
function insertFit(card: string, line: string): string {
  const open = DESCRIPTION_OPEN_RE.exec(card)
  if (!open)
    throw new FitError('this card has no description to add the line to')
  const start = open.index + open[0].length
  const end = divEnd(card, start)
  if (end < 0) throw new FitError('malformed description block')
  const sub = card.indexOf(SUBLINK_OPEN, start)
  const at = sub >= 0 && sub < end ? sub : end
  return card.slice(0, at) + line + card.slice(at)
}

/** Where a line of Pen's goes in a card's plain-text lines: after the
 *  description, ahead of any sub-links and the card's address. */
function penLineIndex(lines: string[]): number {
  const i = lines.findIndex(
    (l, n) => n > 0 && (/^  (- |https?:\/\/)/.test(l) || l === '')
  )
  return i < 0 ? lines.length : i
}

/** The card's plain-text segment with its fit line replaced, removed
 *  (`plain` empty) or added after the description. */
function setFitLine(segment: string, plain: string): string {
  const lines = segment.split('\n')
  const at = lines.findIndex(l => l.startsWith(FIT_TEXT_PREFIX))
  if (at >= 0) {
    if (plain) lines[at] = FIT_TEXT_PREFIX + plain
    else lines.splice(at, 1)
  } else if (plain) {
    lines.splice(penLineIndex(lines), 0, FIT_TEXT_PREFIX + plain)
  }
  return lines.join('\n')
}

/** Pure: the email with one card's "Consider applying if" line set to `fit`
 *  (plain text; empty removes the line), the manifest's text segment for
 *  the card updated to match, and the plain-text email rebuilt in the
 *  cards' current order. Throws FitError for an unknown card or one the
 *  line cannot be added to. Mirrors render.py `set_fit()`. */
export function setFitHtml(
  html: string,
  gid: string,
  key: string,
  fit: string
): { html: string; text: string } {
  const manifest = readManifest(html)
  if (!manifest) throw new FitError('no card manifest in this email')
  const block = cardBlocks(html).find(b => b.gid === gid && b.key === key)
  if (!block) throw new FitError(`unknown card ${gid}:${key}`)
  const plain = fit.replace(/\s+/g, ' ').trim()
  const line = plain ? fitDiv(escapeHtml(plain)) : ''
  let card: string
  if (FIT_HTML_RE.test(block.raw)) {
    card = block.raw.replace(FIT_HTML_RE, () => line)
  } else if (!plain) {
    card = block.raw
  } else {
    card = insertFit(block.raw, line)
  }
  const seg = manifest.text.find(s => s.c === `${gid}:${key}`)
  if (seg) seg.t = setFitLine(seg.t, plain)
  const encoded = Buffer.from(JSON.stringify(manifest), 'utf8').toString(
    'base64'
  )
  const out = (
    html.slice(0, block.start) +
    card +
    html.slice(block.end)
  ).replace(MANIFEST_RE, () => `<!--aisafety-cards:${encoded}-->`)
  const order: Record<string, string[]> = {}
  for (const b of cardBlocks(out)) (order[b.gid] ??= []).push(b.key)
  return { html: out, text: rebuildText(manifest, order) }
}

/* ─── Pen's line on a funder that takes no applications ─────────────── */

// render.py `note_div()`: a paragraph at the end of the description block,
// like the fit line but with no label. A "Recently closed" card has no
// description, and `closed_card()` puts the line right under the header.
// Neither carries an `<!--f:…-->` marker, since the listing check
// (newsletter-changes.ts) would report a marked line the site's card lacks.
// Mirrors render.py `set_note()`: change both together.
const NOTE_OPEN = '<div style="margin-top:12px;">'
const FIT_LABEL = '<span style="font-weight:600;">Consider applying if</span>:'
const CLOSED_NOTE_RE = /<\/table>(<div style="font-size:[^"]*">)/

/** The line's text on a card (`start`–`end`, its HTML) and the whole
 *  paragraph around it (`from`–`to`); null when the card has none. */
function findNote(card: string): {
  html: string
  start: number
  end: number
  from: number
  to: number
  closed: boolean
} | null {
  const at = (open: number, tag: string, closed: boolean) => {
    const start = open + tag.length
    const end = divEnd(card, start)
    return end < 0
      ? null
      : {
          html: card.slice(start, end),
          start,
          end,
          from: open,
          to: end + '</div>'.length,
          closed,
        }
  }
  const desc = DESCRIPTION_OPEN_RE.exec(card)
  if (!desc) {
    const m = CLOSED_NOTE_RE.exec(card)
    return m ? at(m.index + '</table>'.length, m[1], true) : null
  }
  const stop = divEnd(card, desc.index + desc[0].length)
  for (
    let open = card.indexOf(NOTE_OPEN, desc.index);
    open >= 0 && open < stop;
    open = card.indexOf(NOTE_OPEN, open + 1)
  )
    if (!card.startsWith(FIT_LABEL, open + NOTE_OPEN.length))
      return at(open, NOTE_OPEN, false)
  return null
}

/** The card's plain-text segment with Pen's line `old` replaced, removed
 *  (`plain` empty) or, when there was none, added after the description. */
function setNoteLine(segment: string, old: string, plain: string): string {
  const lines = segment.split('\n')
  if (old) {
    const at = lines.findIndex((l, i) => i > 0 && l === '  ' + old)
    if (at < 0) return segment
    if (plain) lines[at] = '  ' + plain
    else lines.splice(at, 1)
  } else if (plain) {
    lines.splice(penLineIndex(lines), 0, '  ' + plain)
  }
  return lines.join('\n')
}

/** Pure: the email with Pen's line on one card that takes no applications
 *  set to `note` (plain text; empty takes it out), the line as built kept in
 *  the manifest on its first edit, and the plain-text email rebuilt in the
 *  cards' current order. Throws FitError for a card built without one.
 *  Mirrors render.py `set_note()`. */
export function setNoteHtml(
  html: string,
  gid: string,
  key: string,
  note: string
): { html: string; text: string } {
  const manifest = readManifest(html)
  if (!manifest) throw new FitError('no card manifest in this email')
  const block = cardBlocks(html).find(b => b.gid === gid && b.key === key)
  const entry = manifest.groups
    .find(g => g.id === gid)
    ?.cards.find(c => c.key === key)
  if (!block || !entry) throw new FitError(`unknown card ${gid}:${key}`)
  const now = findNote(block.raw)
  if (!now?.html && entry.note === undefined)
    throw new FitError('this card has no second paragraph to edit')
  const plain = note.replace(/\s+/g, ' ').trim()
  const line = escapeHtml(plain)
  if (now?.html === line) return withCard(html, block, block.raw, manifest)
  entry.note ??= now?.html ?? ''
  let card: string
  if (!now) {
    card = plain ? insertFit(block.raw, `${NOTE_OPEN}${line}</div>`) : block.raw
  } else if (plain || now.closed) {
    // A closed card keeps its paragraph when emptied: nothing else on the
    // card says where it goes or how it looks.
    card = block.raw.slice(0, now.start) + line + block.raw.slice(now.end)
  } else {
    card = block.raw.slice(0, now.from) + block.raw.slice(now.to)
  }
  const seg = manifest.text.find(s => s.c === `${gid}:${key}`)
  if (seg) seg.t = setNoteLine(seg.t, stripHtml(now?.html ?? ''), plain)
  return withCard(html, block, card, manifest)
}

/* ─── The intro ─────────────────────────────────────────────────────── */

// Bryce, 30 Dec 2026, on issue #32: "please make the intro paragraph
// editable", then "Same for all newsletters". The paragraphs above the first
// section are found by their markup (the <p>s that open the body cell), so
// an email built before this can be edited too, and so can one without cards
// (AISafety.com Updates). The page sends text runs with the addresses their
// links go to (newsletter-intro.ts); a new address gets a counted link of its
// own (Bryce, the same day, on adding links: "I need to be able to"). The
// first sentence is also the inbox preview line, which follows the edit. The
// paragraphs as built sit in `<!--aisafety-intro:BASE64(JSON)-->` right
// before them from the first edit on. `setIntroHtml()` is render.py
// `set_intro()` byte for byte: change both together (fixture
// __fixtures__/newsletter-intro-edit.json, ~/Newsletter
// tests/make_intro_fixture.py).
const INTRO_CELL_RE = /<td\b[^>]*\bclass="inner"[^>]*>/
const INTRO_P_RE = /(<p\b[^>]*>)([\s\S]*?)<\/p>/g
const INTRO_BUILT_RE = /<!--aisafety-intro:([A-Za-z0-9+/=]+)-->/
const INTRO_LINK_RE = /<a\b[^>]*?\shref="([^"]*)"[^>]*>/gi
/** A link in the email's text (render.py link_style()), for an intro that has
 *  none to copy. */
const INTRO_LINK_STYLE =
  'color:#a6dad9;text-decoration:underline;text-decoration-color:#325354;'
const PREHEADER_PAD_RE = /&nbsp;|&zwnj;|&#8204;|\u00a0|\u200c/
const PREHEADER_LEAD_RE =
  /^This (?:is a (?:weekly )?newsletter that lists|newsletter lists)\s+/i

/** The intro as the page's box shows it. */
export interface IntroInfo {
  value: Intro
  /** As built, once it was edited since; null when it wasn't. */
  original: Intro | null
}

/** The intro in the email: its paragraphs (HTML) now and as built, the first
 *  one's `<p …>`, and where they stand (the marker included). */
function findIntro(html: string): {
  now: string[]
  built: string[]
  open: string
  from: number
  to: number
} | null {
  const cell = INTRO_CELL_RE.exec(html)
  if (!cell) return null
  const at = cell.index + cell[0].length
  const ends = ['<div', '<!--card:', '<!--x:', '</td>']
    .map(s => html.indexOf(s, at))
    .filter(i => i >= 0)
  const region = html.slice(at, ends.length ? Math.min(...ends) : undefined)
  const ps = [...region.matchAll(INTRO_P_RE)]
  if (ps.length === 0) return null
  const now = ps.map(m => m[2])
  const mark = INTRO_BUILT_RE.exec(region.slice(0, ps[0].index))
  const last = ps[ps.length - 1]
  return {
    now,
    built: mark
      ? (JSON.parse(
          Buffer.from(mark[1], 'base64').toString('utf8')
        ) as string[])
      : now,
    open: ps[0][1],
    from: at + (mark ?? ps[0]).index,
    to: at + last.index + last[0].length,
  }
}

/** Where the intro's links send the reader: each href in it → that address,
 *  without tracking tags. A counter link whose list can't be read stands for
 *  itself. */
async function introLinks(paragraphs: string[]): Promise<Map<string, string>> {
  const hrefs = paragraphs.flatMap(h =>
    [...h.matchAll(INTRO_LINK_RE)].map(m => decode(m[1]))
  )
  return new Map(
    await Promise.all(
      [...new Set(hrefs)].map(async (href): Promise<[string, string]> => {
        const url = await linkTarget(href).then(
          t => t.url,
          () => href
        )
        return [href, introLink(url) ?? href]
      })
    )
  )
}

/** Paragraphs of the email as the page's box holds them. */
function introRuns(paragraphs: string[], links: Map<string, string>): Intro {
  return cleanIntro(
    paragraphs.map(h =>
      parseInline(h, /^(?:https?:\/\/|mailto:)/i).map(run =>
        run.href ? { ...run, href: links.get(run.href) ?? run.href } : run
      )
    )
  )
}

/** The page's paragraphs as the email's HTML: exactly a paragraph it has (or
 *  had, as built) when nothing in it changed, else escaped, with the email's
 *  own link for an address it links already and a new one for any other.
 *  Throws FieldError when a new link can't be made. */
async function introHtml(
  html: string,
  intro: { now: string[]; built: string[] },
  next: Intro
): Promise<string[]> {
  const sources = [...intro.now, ...intro.built]
  const links = await introLinks(sources)
  const same = new Map<string, string>()
  for (const h of sources) {
    const key = JSON.stringify(introRuns([h], links))
    if (!same.has(key)) same.set(key, h)
  }
  const anchors = new Map<string, string>()
  for (const m of sources.join('').matchAll(INTRO_LINK_RE)) {
    const address = links.get(decode(m[1]))
    if (address && !anchors.has(address)) anchors.set(address, m[0])
  }
  const model = anchors.values().next().value
  const out: string[] = []
  for (const paragraph of next) {
    const kept = same.get(JSON.stringify([paragraph]))
    if (kept !== undefined) {
      out.push(kept)
      continue
    }
    let made = ''
    let open: string | undefined
    for (const [i, run] of paragraph.entries()) {
      if (run.href !== open) {
        if (open) made += '</a>'
        open = run.href
        if (open) {
          let anchor = anchors.get(open)
          if (!anchor) {
            const rest = paragraph.slice(i)
            const end = rest.findIndex(r => r.href !== open)
            const words = end < 0 ? rest : rest.slice(0, end)
            let href: string
            try {
              href = await newTextHref(
                html,
                open,
                words.map(r => r.text).join('')
              )
            } catch (err) {
              if (err instanceof LinkError) throw new FieldError(err.detail)
              throw err
            }
            const attr = `href="${escapeAttr(href)}"`
            anchor = model
              ? model.replace(/(\s)href="[^"]*"/i, (_, gap) => gap + attr)
              : `<a style="${INTRO_LINK_STYLE}" ${attr}>`
            anchors.set(open, anchor)
          }
          made += anchor
        }
      }
      let piece = escapeHtml(run.text)
      if (run.em) piece = `<em>${piece}</em>`
      if (run.strong) piece = `<strong>${piece}</strong>`
      made += piece
    }
    out.push(open ? `${made}</a>` : made)
  }
  return out
}

const squash = (s: string) => s.replace(/\s+/g, '')

/** The plain text with the intro's lines, above the first heading, replaced;
 *  null when they aren't there. They are found by their letters: the text
 *  version can put a space after a link where the email has none. */
function setIntroLines(
  segment: string,
  old: string[],
  next: string[]
): string | null {
  const lines = segment.split('\n')
  const heading = lines.findIndex(l => l.startsWith('== '))
  const stop = heading < 0 ? lines.length : heading
  const want = squash(old.join(''))
  for (let a = 0; a < stop; a++) {
    let got = ''
    for (let b = a; b < stop; b++) {
      got += squash(lines[b])
      if (!got || !want.startsWith(got)) break
      if (got === want)
        return [
          ...lines.slice(0, a),
          next.join('\n\n'),
          ...lines.slice(b + 1),
        ].join('\n')
    }
  }
  return null
}

/** The inbox preview line an intro's first paragraph makes: its first
 *  sentence, without "This newsletter lists" (render.py `preview_line()`). */
function previewLine(paragraph: string): string {
  const first = /^(.+?[.!?])(?:\s|$)/.exec(paragraph)?.[1] ?? paragraph
  const rest = first.replace(PREHEADER_LEAD_RE, '')
  return rest && rest !== first
    ? rest.charAt(0).toUpperCase() + rest.slice(1)
    : first
}

/** The preview line follows the intro's first paragraph, when it was made
 *  from it (not the moved-from-Substack line). */
function setPreheader(html: string, old: string, next: string): string {
  const m = PREHEADER_RE.exec(html)
  if (!m) return html
  const pad = PREHEADER_PAD_RE.exec(m[1])
  const line = m[1].slice(0, pad?.index)
  if (squash(stripHtml(line)) !== squash(previewLine(old))) return html
  const start = m.index + m[0].length - '</div>'.length - m[1].length
  return (
    html.slice(0, start) +
    escapeHtml(previewLine(next)) +
    html.slice(start + line.length)
  )
}

/** The email's intro for the page; null when it has none. */
export async function introOf(html: string): Promise<IntroInfo | null> {
  const intro = findIntro(html)
  if (!intro) return null
  const links = await introLinks([...intro.now, ...intro.built])
  const edited =
    intro.now.length !== intro.built.length ||
    intro.now.some((h, i) => h !== intro.built[i])
  return {
    value: introRuns(intro.now, links),
    original: edited ? introRuns(intro.built, links) : null,
  }
}

/** The email with its intro as the page sends it (setIntroHtml(), its links
 *  made first). Throws FieldError for an empty intro, for an address that
 *  isn't one, and for an email that has no intro. */
export async function editIntro(
  html: string,
  typed: Intro,
  plainText: string
): Promise<{ html: string; text: string }> {
  const next = cleanIntro(
    typed.map(paragraph =>
      paragraph.map(run => {
        if (!run.href) return run
        const href = introLink(run.href)
        if (!href) throw new FieldError(`“${run.href}” isn’t a web address`)
        return { ...run, href }
      })
    )
  )
  const intro = findIntro(html)
  if (!intro) throw new FieldError('this email has no intro to edit')
  return setIntroHtml(html, await introHtml(html, intro, next), plainText)
}

/** Pure: the email with its intro set to `next` (each paragraph's HTML), the
 *  paragraphs as built kept in the marker, the preview line following, and
 *  the plain-text email: rebuilt from the card manifest, or `plainText`
 *  changed in an email without one. Throws FieldError for an empty intro and
 *  for an email that has none. */
export function setIntroHtml(
  html: string,
  next: string[],
  plainText: string
): { html: string; text: string } {
  const paragraphs = next.map(stripHtml)
  if (!paragraphs.length || paragraphs.some(p => !p))
    throw new FieldError('the intro can’t be empty')
  const intro = findIntro(html)
  if (!intro) throw new FieldError('this email has no intro to edit')
  const manifest = readManifest(html)
  if (
    next.some((h, i) => h !== intro.now[i]) ||
    next.length !== intro.now.length
  ) {
    const old = intro.now.map(stripHtml)
    const seg = manifest?.text.find(s => !s.c)
    const lines = setIntroLines(
      manifest ? (seg?.t ?? '') : plainText,
      old,
      paragraphs
    )
    if (lines === null)
      throw new FieldError('the intro isn’t in the email’s plain-text version')
    if (seg) seg.t = lines
    else plainText = lines
    const built = Buffer.from(JSON.stringify(intro.built), 'utf8').toString(
      'base64'
    )
    const later = intro.open.replace('margin:16px 0 0', 'margin:24px 0 0')
    html =
      html.slice(0, intro.from) +
      `<!--aisafety-intro:${built}-->` +
      next.map((h, i) => `${i ? later : intro.open}${h}</p>`).join('') +
      html.slice(intro.to)
    html = setPreheader(html, old[0], paragraphs[0])
  }
  if (!manifest) return { html, text: plainText }
  const encoded = Buffer.from(JSON.stringify(manifest), 'utf8').toString(
    'base64'
  )
  html = html.replace(MANIFEST_RE, () => `<!--aisafety-cards:${encoded}-->`)
  return { html, text: rebuildText(manifest, orderOf(html)) }
}

/* ─── Card text (title, lines, description, rows) ───────────────────── */

// render.py wraps every piece of text on a card in `<!--f:NAME-->…<!--/f-->`
// (rows: `<!--f:NAME:ICON-->`). `setFieldsHtml()` is the same algorithm as
// render.py `set_fields()` — keep them in step.
const FIELD_RE = /<!--f:([a-z]+\d*)(?::([a-z0-9-]+))?-->([\s\S]*?)<!--\/f-->/g

/** A text edit the page can't make; `detail` is written for the page. */
export class FieldError extends Error {
  readonly detail: string
  constructor(detail: string) {
    super(detail)
    this.detail = detail
  }
}

/** What a row is, from the icon the renderer chose for it. */
const ICON_LABELS: Record<string, string> = {
  pin: 'Location',
  computer: 'Location',
  calendar: 'Dates',
  person: 'Host',
  money: 'Stipend',
  'money-off': 'Stipend',
  timer: 'Time commitment',
  'timer-half': 'Time commitment',
  'entry-low': 'Entry bar',
  'entry-mid': 'Entry bar',
  'entry-high': 'Entry bar',
  paper: 'Applications',
  'paper-closed': 'Applications',
  // A funder's status row (funding/card.ts STATUS_ICONS). All three keep the
  // one label, which DATE_FIELD_LABELS checks for a passed deadline.
  'form-check': 'Accepting applications',
  'form-pause': 'Accepting applications',
  'paper-with-x': 'Accepting applications',
  team: 'Who can apply',
  'grant-size': 'Grant size',
  target: 'Detail',
}

function fieldLabel(name: string, icon: string | undefined, kind: CardKind) {
  if (name === 'title') return 'Title'
  if (name === 'desc') return 'Description'
  // A line added on this page is named after what it is.
  const slot = SLOT_BY_NAME.get(name)
  if (slot) return slot.label
  // Since 26 Nov 2026 an event's Cost row has the money icon too (site PR
  // 907), crossed out when free. Told from a program's stipend by the card,
  // never by its text: "Free" edited to "$20" is still the cost.
  if (kind === 'events' && (icon === 'money' || icon === 'money-off'))
    return 'Cost'
  // Funding drafts built before 28 Oct 2026 have a Type row; the site's
  // funder card, and Pen's fallback since (PEN_CARDS), have none.
  if (icon === 'tag') return kind === 'funding' ? 'Type' : 'Cost'
  // A timer line under an event's title is its time of day ("18:00 – 20:30",
  // events/card.ts); a training program's timer rows sit at the bottom (b…).
  if (name.startsWith('m') && (icon === 'timer' || icon === 'timer-half'))
    return 'Time'
  return (icon && ICON_LABELS[icon]) || 'Detail'
}

function cardFields(
  raw: string,
  entry: Pick<ManifestCard, 'o' | 'i'> | undefined,
  kind: CardKind
): CardField[] {
  const out: CardField[] = []
  for (const m of raw.matchAll(FIELD_RE)) {
    const orig = entry?.o?.[m[1]]
    const built = entry?.i?.[m[1]]
    const value = stripHtml(m[3])
    const label = fieldLabel(m[1], m[2], kind)
    out.push({
      name: m[1],
      label,
      value,
      original:
        typeof orig === 'string' && stripHtml(orig) !== value
          ? stripHtml(orig)
          : null,
      hasLink: /<a\s/i.test(m[3]),
      icon: m[2] ?? null,
      ...(typeof built === 'string' && built !== m[2]
        ? { builtIcon: built }
        : {}),
      added: SLOT_BY_NAME.has(m[1]) && orig === '',
      site: siteRowOf(kind, { name: m[1], label, value }),
    })
  }
  return out
}

/** The card's text segment with `old` swapped for `next` (both plain): a
 *  whole line first (after its "* " or "  " lead), then one whole
 *  " · "-separated part of a detail line, else the first occurrence inside
 *  a line; unchanged when `old` isn't there. Only the title itself may
 *  change the "* " title line: a location edit used to rewrite "Hong Kong"
 *  inside "ML4Good Governance: Hong Kong October 2026" (3 October 2026).
 *  Mirrors render.py `_replace_plain()`. */
function replacePlain(
  segment: string,
  old: string,
  next: string,
  isTitle = false
): string {
  if (!old || old === next) return segment
  const lines = segment.split('\n')
  const lockedTitle = (l: string) => !isTitle && l.startsWith('* ')
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]
    const lead = l.startsWith('* ') || l.startsWith('  ') ? l.slice(0, 2) : ''
    if (l.slice(lead.length) === old && !lockedTitle(l)) {
      lines[i] = lead + next
      return lines.join('\n')
    }
  }
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]
    if (!l.startsWith('  ')) continue
    const parts = l.slice(2).split(' · ')
    const at = parts.indexOf(old)
    if (at >= 0) {
      parts[at] = next
      lines[i] = '  ' + parts.join(' · ')
      return lines.join('\n')
    }
  }
  for (let i = 0; i < lines.length; i++) {
    if (lockedTitle(lines[i])) continue
    const at = lines[i].indexOf(old)
    if (at >= 0) {
      lines[i] = lines[i].slice(0, at) + next + lines[i].slice(at + old.length)
      return lines.join('\n')
    }
  }
  return segment
}

/** Pure: the email with text on one card replaced — `values` maps field
 *  names to HTML fragments — the manifest updated (the text as built is
 *  kept under `o` on a field's first edit, the title follows an edited
 *  title) and the plain-text email rebuilt in the cards' current order.
 *  Mirrors render.py `set_fields()`. */
export function setFieldsRaw(
  html: string,
  gid: string,
  key: string,
  values: Record<string, string>
): { html: string; text: string } {
  const manifest = readManifest(html)
  if (!manifest) throw new FieldError('no card manifest in this email')
  const block = cardBlocks(html).find(b => b.gid === gid && b.key === key)
  if (!block) throw new FieldError(`unknown card ${gid}:${key}`)
  const entry = manifest.groups
    .find(g => g.id === gid)
    ?.cards.find(c => c.key === key)
  if (!entry)
    throw new FieldError(`card ${gid}:${key} is missing from the manifest`)
  const names = new Set([...block.raw.matchAll(FIELD_RE)].map(m => m[1]))
  for (const name of Object.keys(values)) {
    if (!names.has(name))
      throw new FieldError(`card ${gid}:${key} has no '${name}' text`)
  }
  const seg = manifest.text.find(s => s.c === `${gid}:${key}`)
  const card = block.raw.replace(
    FIELD_RE,
    (whole, name: string, icon: string | undefined, old: string) => {
      const next = Object.prototype.hasOwnProperty.call(values, name)
        ? values[name]
        : undefined
      if (next === undefined || next === old) return whole
      entry.o ??= {}
      if (!Object.prototype.hasOwnProperty.call(entry.o, name))
        entry.o[name] = old
      if (seg)
        seg.t = replacePlain(
          seg.t,
          stripHtml(old),
          stripHtml(next),
          name === 'title'
        )
      if (name === 'title') entry.title = stripHtml(next)
      return `<!--f:${name}${icon ? `:${icon}` : ''}-->${next}<!--/f-->`
    }
  )
  const encoded = Buffer.from(JSON.stringify(manifest), 'utf8').toString(
    'base64'
  )
  const out = (
    html.slice(0, block.start) +
    card +
    html.slice(block.end)
  ).replace(MANIFEST_RE, () => `<!--aisafety-cards:${encoded}-->`)
  const order: Record<string, string[]> = {}
  for (const b of cardBlocks(out)) (order[b.gid] ??= []).push(b.key)
  return { html: out, text: rebuildText(manifest, order) }
}

/** `setFieldsRaw()` for plain text from the editor: whitespace collapsed,
 *  escaped. A field can't be emptied (a line with no text would still show
 *  its icon), except a line added on this page, which goes again. A name
 *  that is one of the card's empty slots (`cardSlots`) adds that line. A
 *  line's icon follows its text on every edit ("Free" → "$20" uncrosses the
 *  money), and the text as built brings back the icon as built. */
export function setFieldsHtml(
  html: string,
  gid: string,
  key: string,
  values: Record<string, string>
): { html: string; text: string } {
  const manifest = readManifest(html)
  if (!manifest) throw new FieldError('no card manifest in this email')
  const block = cardBlocks(html).find(b => b.gid === gid && b.key === key)
  if (!block) throw new FieldError(`unknown card ${gid}:${key}`)
  const entry = manifest.groups
    .find(g => g.id === gid)
    ?.cards.find(c => c.key === key)
  const kind = cardKind(manifest, gid, key)
  const present = new Map(
    [...block.raw.matchAll(FIELD_RE)].map(m => [
      m[1],
      { icon: m[2] ?? null, text: stripHtml(m[3]) },
    ])
  )
  const isAdded = (name: string) =>
    SLOT_BY_NAME.has(name) && entry?.o?.[name] === ''
  const open = new Set(cardSlots(block.raw, kind, null).map(s => s.name))
  const edits: Record<string, string> = {}
  const icons: Record<string, string> = {}
  const adds: Record<string, AddedRow> = {}
  const removes: string[] = []
  for (const [name, value] of Object.entries(values)) {
    const clean = value.replace(/\s+/g, ' ').trim()
    const slot = SLOT_BY_NAME.get(name)
    const now = present.get(name)
    if (now) {
      if (!clean) {
        if (!isAdded(name))
          throw new FieldError(`the ${name} text can't be empty`)
        removes.push(name)
        continue
      }
      edits[name] = escapeHtml(clean)
      if (now.icon === null || clean === now.text) continue
      const orig = entry?.o?.[name]
      const icon =
        typeof orig === 'string' && stripHtml(orig) === clean
          ? (entry?.i?.[name] ?? now.icon)
          : rowIcon(kind, name, now.icon, clean)
      if (icon !== now.icon) icons[name] = icon
    } else if (slot && open.has(name)) {
      if (clean)
        adds[name] = { icon: slot.icon(clean), html: escapeHtml(clean) }
    } else {
      throw new FieldError(`card ${gid}:${key} has no '${name}' text`)
    }
  }
  let out: { html: string; text: string } | null = null
  if (removes.length > 0) out = removeAddedRowsRaw(html, gid, key, removes)
  if (Object.keys(edits).length > 0)
    out = setFieldsRaw(out?.html ?? html, gid, key, edits)
  for (const [name, icon] of Object.entries(icons))
    out = swapRowIcon(out?.html ?? html, gid, key, name, icon)
  if (Object.keys(adds).length > 0)
    out = addRowsRaw(out?.html ?? html, gid, key, adds)
  if (out) return out
  // Nothing to write (an empty box left empty): the email as it is.
  const order: Record<string, string[]> = {}
  for (const b of cardBlocks(html)) (order[b.gid] ??= []).push(b.key)
  return { html, text: rebuildText(manifest, order) }
}

/* ─── Lines added to a card ─────────────────────────────────────────── */

// A card shows only the rows its listing has; the editor offers the others
// as empty boxes (Bryce, 2 Dec 2026: "I want to be able to edit fields which
// are missing … any field that may be displayed on the card"). A line typed
// into one is added under a name of its own (`bgrant`, `mtime`…, never a
// place like `b2`, so it keeps its name while other rows come and go), with
// its text as built recorded as '' in the card's `o`: every other path (the
// listing check, the edit counts, render.py `merge_fields`) then treats it
// as an edit, and a rebuild adds it again unless the listing has that line
// by then. Emptying the box takes the line out again. `addRowsRaw()` is the
// same algorithm as render.py `add_rows()` — keep them in step (fixture
// __fixtures__/newsletter-card-add-row.json, ~/Newsletter
// tests/make_add_row_fixture.py). Taking a line out happens here only, and
// so does working out the icon a text calls for (`Slot.icon`): a rebuild
// carries the icon over with the edit (render.py `merge_fields`).

type CardKind = 'funding' | 'events' | 'training'

interface Slot {
  /** The added line's field name; `m…` under the title, `b…` at the bottom. */
  name: string
  label: string
  /** The icons that row can have on the site's card. */
  icons: string[]
  /** The icon the site's card would give this text. Typed text can say what
   *  the site never does ("About 10 hours a week"): where it doesn't tell,
   *  the row keeps the icon it has (`now`; absent on a line being added). */
  icon: (text: string, now?: string) => string
}

interface AddedRow {
  icon: string
  /** The line's HTML fragment. */
  html: string
}

const PLACE_SLOT: Slot = {
  name: 'mplace',
  label: 'Location',
  icons: ['pin', 'computer'],
  // "Online & Berlin" is a place to go to; "Online (US evenings)" isn't.
  icon: t =>
    /^(online|remote|virtual)\b(?!\s*(&|\+|\/|and\b|or\b))/i.test(t)
      ? 'computer'
      : 'pin',
}
const DATES_SLOT: Slot = {
  name: 'mdate',
  label: 'Dates',
  icons: ['calendar'],
  icon: () => 'calendar',
}
/** "Applications open 5 February": a date to come, so not open now. */
const OPENS_LATER_RE =
  /\bopen (?:(?:on|in|from) )?(?:(?:early|mid|late)[ -])?(?:\d|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec))/i
const APPLY_SLOT: Slot = {
  name: 'bapply',
  label: 'Applications',
  icons: ['paper', 'paper-closed'],
  icon: t =>
    /\bnot (yet )?open|\bclosed\b|\bopen(s|ing)\b/i.test(t) ||
    OPENS_LATER_RE.test(t)
      ? 'paper-closed'
      : 'paper',
}

/** A cost that is free for everyone: "Free (cash prize available)", not
 *  "Free, Pay to attend" (the site's card crosses the money out only when
 *  every price is free). */
const FREE_RE =
  /^(?:free|no (?:cost|charge|fee))\b(?!.*(?:[,;]|\bor)\s*(?:pay\b|[$€£]))/i

/** Each kind of card's possible rows, in the order the site's card builders
 *  draw them (funding/card.ts funderMeta, events/card.ts and training/card.ts
 *  titleMetaFor + bottomMetaFor). An event's Cost row had the tag icon
 *  before 26 Nov 2026. Same list, order and icons as render.py SLOTS. */
const SLOTS: Record<CardKind, Slot[]> = {
  funding: [
    {
      name: 'bstatus',
      label: 'Accepting applications',
      icons: ['form-check', 'form-pause', 'paper-with-x'],
      icon: (t, now = 'form-check') =>
        /\bnot (currently |yet )?(accepting|open)|\b(closed|paused)\b/i.test(t)
          ? 'form-pause'
          : /\binvit(e|ation)[ -]only\b/i.test(t)
            ? 'paper-with-x'
            : /^(applications|apply|accepting|open|rolling)\b/i.test(t)
              ? 'form-check'
              : now,
    },
    {
      name: 'bwho',
      label: 'Who can apply',
      icons: ['team'],
      icon: () => 'team',
    },
    {
      name: 'bgrant',
      label: 'Grant size',
      icons: ['grant-size'],
      icon: () => 'grant-size',
    },
    { name: 'bfocus', label: 'Focus', icons: ['target'], icon: () => 'target' },
  ],
  events: [
    PLACE_SLOT,
    DATES_SLOT,
    {
      name: 'mtime',
      label: 'Time',
      icons: ['timer', 'timer-half'],
      icon: (_, now = 'timer') => now,
    },
    { name: 'bhost', label: 'Host', icons: ['person'], icon: () => 'person' },
    {
      name: 'bcost',
      label: 'Cost',
      icons: ['money', 'money-off', 'tag'],
      icon: (t, now) =>
        now === 'tag' ? now : FREE_RE.test(t) ? 'money-off' : 'money',
    },
    APPLY_SLOT,
  ],
  training: [
    PLACE_SLOT,
    DATES_SLOT,
    {
      name: 'bstipend',
      label: 'Stipend',
      icons: ['money', 'money-off'],
      icon: t =>
        /^(no|none|unpaid)\b|\bno stipend\b/i.test(t) ? 'money-off' : 'money',
    },
    {
      name: 'bhours',
      label: 'Time commitment',
      icons: ['timer', 'timer-half'],
      icon: (t, now = 'timer') =>
        /^part\b/i.test(t) ? 'timer-half' : /^full\b/i.test(t) ? 'timer' : now,
    },
    {
      name: 'bentry',
      label: 'Entry bar',
      icons: ['entry-low', 'entry-mid', 'entry-high'],
      icon: (t, now = 'entry-mid') =>
        /\blow\b/i.test(t)
          ? 'entry-low'
          : /\bhigh\b/i.test(t)
            ? 'entry-high'
            : /\b(mid|medium)\b/i.test(t)
              ? 'entry-mid'
              : now,
    },
    { name: 'bfocus', label: 'Focus', icons: ['target'], icon: () => 'target' },
    APPLY_SLOT,
  ],
}

const SLOT_BY_NAME = new Map(
  Object.values(SLOTS)
    .flat()
    .map(s => [s.name, s])
)

/** The names an added line can have, for the card API's body check. */
export const CARD_SLOT_NAMES: ReadonlySet<string> = new Set(SLOT_BY_NAME.keys())

/** The icon the page gives a line typed into a slot (exported for tests). */
export function slotIcon(name: string, text: string): string | null {
  return SLOT_BY_NAME.get(name)?.icon(text.replace(/\s+/g, ' ').trim()) ?? null
}

// A line on a card (icon + text). Two forms: a <tr> of one table per group of
// lines, its margin the icon's padding minus 3; and, in emails built before
// January 2027, a table of its own with a margin-top. Mirrors render.py
// ROW_RE, ROWS_OPEN and with_margin().
const ROW_RE =
  /<tr><td valign="top" style="padding-top:(\d+)px"><img [\s\S]*?<\/tr>|<table cellpadding="0" cellspacing="0" role="presentation" style="margin-top:(\d+)px;"><tr><td width="16"[\s\S]*?<\/tr><\/table>/g
const ROWS_OPEN =
  '<table cellpadding="0" cellspacing="0" role="presentation" style="font-size:13px;line-height:22px;font-weight:300;color:#aab2b3">'
const ROWS_CLOSE = '</table>'

/** One row's markup with `margin` px above it, in either form. */
function withMargin(row: string, margin: number): string {
  return row.startsWith('<tr>')
    ? row
        .replace(/padding-top:\d+px/, `padding-top:${margin + 3}px`)
        .replace(/padding:\d+px 0 0 8px/, `padding:${margin}px 0 0 8px`)
    : row.replace(
        /style="margin-top:\d+px;"/,
        `style="margin-top:${margin}px;"`
      )
}

const ROW_ICON_RE = /(\/icons\/)(?:v2\/)?[a-z0-9-]+(\.png)/
const FIELD_ONE_RE = new RegExp(FIELD_RE.source)
const LINKED_CARD_END = '<!--[if !mso]><!--></a><!--<![endif]-->'

/** Funding cards carry Pen's fit line in the manifest ('' = none);
 *  otherwise the section's heading as built says training. Mirrors
 *  render.py `card_kind()`. */
function cardKind(manifest: Manifest, gid: string, key: string): CardKind {
  const group = manifest.groups.find(g => g.id === gid)
  const entry = group?.cards.find(c => c.key === key)
  if (entry && entry.fit !== undefined) return 'funding'
  const label = group?.lo || group?.label || ''
  return label.toLowerCase().includes('training') ? 'training' : 'events'
}

interface Row {
  start: number
  end: number
  margin: number
  name: string
  icon: string | null
  inner: string
}

/** Every row on the card (icon + text line), in order. */
function cardRows(card: string): Row[] {
  const out: Row[] = []
  for (const m of card.matchAll(ROW_RE)) {
    const f = FIELD_ONE_RE.exec(m[0])
    if (!f) continue
    const start = m.index ?? 0
    out.push({
      start,
      end: start + m[0].length,
      margin: m[1] === undefined ? Number(m[2]) : Number(m[1]) - 3,
      name: f[1],
      icon: f[2] ?? null,
      inner: f[3],
    })
  }
  return out
}

/** A row's place in SLOTS[kind]: by its own name for an added line, else the
 *  first slot on its side of the card that takes its icon; null for a row
 *  no slot covers (Pen's "target" detail lines). */
function slotRank(
  kind: CardKind,
  name: string,
  icon: string | null
): number | null {
  const slots = SLOTS[kind]
  const own = slots.findIndex(s => s.name === name)
  if (own >= 0) return own
  const i = slots.findIndex(
    s => s.name[0] === name[0] && icon !== null && s.icons.includes(icon)
  )
  return i >= 0 ? i : null
}

/** The icon a row gets with the text `text`: its slot's, which keeps the one
 *  it has where the text doesn't tell; unchanged on a row no slot covers. */
function rowIcon(
  kind: CardKind,
  name: string,
  now: string,
  text: string
): string {
  const rank = slotRank(kind, name, now)
  return rank === null ? now : SLOTS[kind][rank].icon(text, now)
}

/** The slots this card lacks, where its editor shows them (`at` = the index
 *  in `fields` the box sits before). None on a card without a description
 *  (a "Recently closed" card), and lines under the title only next to
 *  another one there (the header's layout changes without one). `fields`
 *  null = names only. */
function cardSlots(
  raw: string,
  kind: CardKind,
  fields: CardField[] | null
): CardSlot[] {
  const names = [...raw.matchAll(FIELD_RE)].map(m => m[1])
  if (!names.includes('desc')) return []
  const rows = cardRows(raw)
  const filled = new Set(rows.map(r => slotRank(kind, r.name, r.icon)))
  const list = fields ?? names.map(name => ({ name }))
  const at = (slot: Slot, rank: number) => {
    const side = rows.filter(r => r.name[0] === slot.name[0])
    const next = side.find(r => {
      const s = slotRank(kind, r.name, r.icon)
      return s !== null && s > rank
    })
    const near = next ?? side[side.length - 1]
    const i = near ? list.findIndex(f => f.name === near.name) : -1
    if (i < 0) return list.length
    return next ? i : i + 1
  }
  return SLOTS[kind].flatMap((slot, rank) =>
    filled.has(rank) ||
    (slot.name[0] === 'm' && !rows.some(r => r.name[0] === 'm'))
      ? []
      : [{ name: slot.name, label: slot.label, at: at(slot, rank) }]
  )
}

/** The card's text segment with `value` put next to the row it follows
 *  (`after`) or precedes (`before`), both plain: as one more " · " part of
 *  the line that has it (a row's own text may hold " · ", like "9 days ·
 *  Starts 12 Oct 2026"), else as its own line before the description, else
 *  before the link line, else at the end. Mirrors render.py `_add_plain()`. */
function addPlain(
  segment: string,
  value: string,
  after: string | null,
  before: string | null,
  desc: string
): string {
  const lines = segment.split('\n')
  for (const [near, afterIt] of [
    [after, true],
    [before, false],
  ] as const) {
    if (!near) continue
    const want = near.split(' · ')
    for (let i = 0; i < lines.length; i++) {
      if (!lines[i].startsWith('  ')) continue
      const parts = lines[i].slice(2).split(' · ')
      let at = -1
      for (let j = 0; j + want.length <= parts.length; j++) {
        if (want.every((w, k) => parts[j + k] === w)) {
          at = j
          break
        }
      }
      if (at >= 0) {
        parts.splice(afterIt ? at + want.length : at, 0, value)
        lines[i] = '  ' + parts.join(' · ')
        return lines.join('\n')
      }
    }
  }
  let at = lines.findIndex((l, i) => i > 0 && desc !== '' && l === '  ' + desc)
  if (at < 0)
    at = lines.findIndex((l, i) => i > 0 && /^ {2}https?:\/\//.test(l))
  if (at < 0) {
    at = lines.length
    while (at > 1 && lines[at - 1] === '') at--
  }
  lines.splice(at, 0, '  ' + value)
  return lines.join('\n')
}

/** The card's text segment with an added line's text taken out again: its
 *  " · " parts, or its whole line when nothing else is on it. Unchanged when
 *  it isn't there (the text version is a best effort). */
function removePlain(segment: string, value: string): string {
  const want = value.split(' · ')
  const lines = segment.split('\n')
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].startsWith('  ') || lines[i].startsWith('* ')) continue
    const parts = lines[i].slice(2).split(' · ')
    for (let j = 0; j + want.length <= parts.length; j++) {
      if (!want.every((w, k) => parts[j + k] === w)) continue
      parts.splice(j, want.length)
      if (parts.length > 0) lines[i] = '  ' + parts.join(' · ')
      else lines.splice(i, 1)
      return lines.join('\n')
    }
  }
  return segment
}

/** The card with one row added where its slot goes: before the first row of
 *  a later slot on its side of the card, else after that side's last row,
 *  else (bottom rows only) at the end of the card. The new row is a copy of
 *  a row already in the email with its margin, icon and text swapped; one
 *  that becomes its side's first takes the old first row's margin, which
 *  moves to 4px. Also returns the plain text of the rows it follows and
 *  precedes. Mirrors render.py `_add_row()`. */
function addRow(
  html: string,
  card: string,
  kind: CardKind,
  name: string,
  row: AddedRow
): { card: string; after: string | null; before: string | null } {
  const side = name[0]
  const all = cardRows(card)
  const rows = all.filter(r => r.name[0] === side)
  const rank = slotRank(kind, name, row.icon) ?? -1
  const src = all.length > 0 ? card : html
  const found = all.length > 0 ? all : cardRows(html)
  if (found.length === 0)
    throw new FieldError('there is no row in this email to copy')
  const template = src.slice(found[0].start, found[0].end)
  const build = (margin: number) =>
    withMargin(template, margin)
      .replace(ROW_ICON_RE, (_, a: string, b: string) => `${a}${row.icon}${b}`)
      .replace(
        FIELD_ONE_RE,
        () => `<!--f:${name}:${row.icon}-->${row.html}<!--/f-->`
      )
  const next = rows.find(r => {
    const s = slotRank(kind, r.name, r.icon)
    return s !== null && s > rank
  })
  if (next) {
    const first = next === rows[0]
    const old = card.slice(next.start, next.end)
    const moved = first ? withMargin(old, 4) : old
    const prev = first ? null : rows[rows.indexOf(next) - 1]
    return {
      card:
        card.slice(0, next.start) +
        build(first ? next.margin : 4) +
        moved +
        card.slice(next.end),
      after: prev ? stripHtml(prev.inner) : null,
      before: stripHtml(next.inner),
    }
  }
  if (rows.length > 0) {
    const last = rows[rows.length - 1]
    return {
      card: card.slice(0, last.end) + build(4) + card.slice(last.end),
      after: stripHtml(last.inner),
      before: null,
    }
  }
  if (side !== 'b')
    throw new FieldError(
      'a line under the title can only go next to another one'
    )
  let at = card.lastIndexOf(LINKED_CARD_END)
  if (at < 0) at = card.lastIndexOf('</td></tr>')
  if (at < 0) throw new FieldError('can’t find the end of the card')
  // A card with no bottom rows has no table for them yet.
  const added = build(0)
  const group = added.startsWith('<tr>')
    ? ROWS_OPEN + added + ROWS_CLOSE
    : added
  return {
    card: card.slice(0, at) + group + card.slice(at),
    after: null,
    before: null,
  }
}

/** The card, its manifest entry and segment, for the row edits below. */
function rowEditTarget(html: string, gid: string, key: string) {
  const manifest = readManifest(html)
  if (!manifest) throw new FieldError('no card manifest in this email')
  const block = cardBlocks(html).find(b => b.gid === gid && b.key === key)
  if (!block) throw new FieldError(`unknown card ${gid}:${key}`)
  const entry = manifest.groups
    .find(g => g.id === gid)
    ?.cards.find(c => c.key === key)
  if (!entry)
    throw new FieldError(`card ${gid}:${key} is missing from the manifest`)
  const seg = manifest.text.find(s => s.c === `${gid}:${key}`)
  return { manifest, block, entry, seg }
}

/** The email with `card` in place of the block, the manifest re-encoded and
 *  the plain text rebuilt in the cards' current order. */
function withCard(
  html: string,
  block: Block,
  card: string,
  manifest: Manifest
): { html: string; text: string } {
  const encoded = Buffer.from(JSON.stringify(manifest), 'utf8').toString(
    'base64'
  )
  const out = (
    html.slice(0, block.start) +
    card +
    html.slice(block.end)
  ).replace(MANIFEST_RE, () => `<!--aisafety-cards:${encoded}-->`)
  const order: Record<string, string[]> = {}
  for (const b of cardBlocks(out)) (order[b.gid] ??= []).push(b.key)
  return { html: out, text: rebuildText(manifest, order) }
}

/* ─── A card's link ─────────────────────────────────────────────────── */

// The whole card is one link (`<a href="…" class="cardlink">`, and the same
// href on the title for Outlook), and its plain-text segment ends with the
// address on a line of its own. Changing it is this page's alone: render.py
// draws the listing's link again on a rebuild (newsletter-card-link.ts).

const CARD_LINK_RE = /<a href="([^"]+)" class="cardlink"/

/** Pure: the card's link as the email has it, or null when the card isn't
 *  a link. */
function cardLink(raw: string): string | null {
  const m = CARD_LINK_RE.exec(raw)
  return m ? m[1].replace(/&amp;/g, '&') : null
}

/** Pure: the email with one card's link swapped for `href` everywhere the
 *  card has it, and in its plain-text segment. Throws FieldError for an
 *  unknown card or one that isn't a link. */
export function setCardLinkRaw(
  html: string,
  gid: string,
  key: string,
  href: string
): { html: string; text: string } {
  const manifest = readManifest(html)
  if (!manifest) throw new FieldError('no card manifest in this email')
  const block = cardBlocks(html).find(b => b.gid === gid && b.key === key)
  if (!block) throw new FieldError(`unknown card ${gid}:${key}`)
  const old = cardLink(block.raw)
  if (!old) throw new FieldError('this card isn’t a link')
  const card = block.raw
    .split(`href="${escapeAttr(old)}"`)
    .join(`href="${escapeAttr(href)}"`)
  const seg = manifest.text.find(s => s.c === `${gid}:${key}`)
  if (seg) {
    const lines = seg.t.split('\n')
    const at = lines.findIndex(l => l.trim() === old)
    if (at >= 0) lines[at] = lines[at].replace(old, href)
    seg.t = at >= 0 ? lines.join('\n') : seg.t.replace(old, href)
  }
  return withCard(html, block, card, manifest)
}

/** Pure: lines added to one card — `rows` maps slot names to an icon and an
 *  HTML fragment, added in their slots' order — each recorded as built
 *  empty in the card's manifest entry and put in its plain-text segment,
 *  and the plain text rebuilt. Throws FieldError for an unknown card, a
 *  name that isn't one of the card's slots, a slot the card already fills,
 *  or a line under the title on a card with none. Mirrors render.py
 *  `add_rows()` byte for byte. */
export function addRowsRaw(
  html: string,
  gid: string,
  key: string,
  rows: Record<string, AddedRow>
): { html: string; text: string } {
  const { manifest, block, entry, seg } = rowEditTarget(html, gid, key)
  const kind = cardKind(manifest, gid, key)
  const order = SLOTS[kind].map(s => s.name)
  const desc = [...block.raw.matchAll(FIELD_RE)].find(m => m[1] === 'desc')
  const descText = desc ? stripHtml(desc[3]) : ''
  const rank = (n: string) => order.indexOf(n)
  let card = block.raw
  for (const name of Object.keys(rows).sort((a, b) => rank(a) - rank(b))) {
    if (!order.includes(name))
      throw new FieldError(`a ${kind} card has no '${name}' line`)
    const want = slotRank(kind, name, null)
    if (cardRows(card).some(r => slotRank(kind, r.name, r.icon) === want))
      throw new FieldError(`card ${gid}:${key} already has its '${name}' line`)
    const r = addRow(html, card, kind, name, rows[name])
    card = r.card
    entry.o ??= {}
    entry.o[name] = ''
    if (seg)
      seg.t = addPlain(
        seg.t,
        stripHtml(rows[name].html),
        r.after,
        r.before,
        descText
      )
  }
  return withCard(html, block, card, manifest)
}

/** Pure: lines added on this page taken out of one card again, with their
 *  text in the plain-text segment and their `o` entry; the next row on that
 *  side takes a removed first row's margin. Site only. */
function removeAddedRowsRaw(
  html: string,
  gid: string,
  key: string,
  names: string[]
): { html: string; text: string } {
  const { manifest, block, entry, seg } = rowEditTarget(html, gid, key)
  let card = block.raw
  for (const name of names) {
    if (entry.o?.[name] !== '')
      throw new FieldError(`the ${name} line wasn’t added here`)
    const rows = cardRows(card)
    const row = rows.find(r => r.name === name)
    if (!row) throw new FieldError(`card ${gid}:${key} has no '${name}' text`)
    const side = rows.filter(r => r.name[0] === name[0])
    const next = side[side.indexOf(row) + 1]
    card =
      next && side[0] === row
        ? card.slice(0, row.start) +
          card.slice(row.end, next.start) +
          withMargin(card.slice(next.start, next.end), row.margin) +
          card.slice(next.end)
        : // the last line of its group takes the group's empty table with it
          (card.slice(0, row.start) + card.slice(row.end)).replace(
            ROWS_OPEN + ROWS_CLOSE,
            ''
          )
    delete entry.o[name]
    if (Object.keys(entry.o).length === 0) delete entry.o
    if (seg) seg.t = removePlain(seg.t, stripHtml(row.inner))
  }
  return withCard(html, block, card, manifest)
}

/** The email with a line's icon swapped (its row's image and its marker),
 *  the icon as built kept under `i` the first time, unless the line was
 *  added here. Same algorithm as render.py `swap_icon()`. */
function swapRowIcon(
  html: string,
  gid: string,
  key: string,
  name: string,
  icon: string
): { html: string; text: string } {
  const { manifest, block, entry } = rowEditTarget(html, gid, key)
  const row = cardRows(block.raw).find(r => r.name === name)
  if (!row) throw new FieldError(`card ${gid}:${key} has no '${name}' line`)
  if (row.icon !== null && entry.o?.[name] !== '') {
    entry.i ??= {}
    entry.i[name] ??= row.icon
  }
  const old = block.raw.slice(row.start, row.end)
  const next = old
    .replace(ROW_ICON_RE, (_, a: string, b: string) => `${a}${icon}${b}`)
    .replace(`<!--f:${name}:${row.icon}-->`, `<!--f:${name}:${icon}-->`)
  const card = block.raw.slice(0, row.start) + next + block.raw.slice(row.end)
  return withCard(html, block, card, manifest)
}

/** The cards of a pipeline draft as they read in ActiveCampaign now, after
 *  the same checks as approval: for the listing check on the approval page
 *  (newsletter-changes.ts). Throws DraftProblemError when the draft fails
 *  them or carries no card markers. */
export async function draftCardGroups(
  draftId: string,
  knownMessageId?: string
): Promise<CardGroup[]> {
  const { problems, msg } = await readDraft(draftId, null, knownMessageId)
  if (problems.length > 0 || !msg)
    throw new DraftProblemError(
      problems.length > 0 ? problems : ['no message on the draft']
    )
  const groups = cardGroups(await cardsHtml(msg.html ?? ''))
  if (!groups) throw new DraftProblemError(['this email has no card markers'])
  return groups
}

/** The email with its card data inline (inlineCards), card data that can't
 *  be read or stored becoming a problem the page shows. */
async function cardsHtml(html: string): Promise<string> {
  try {
    return await inlineCards(html)
  } catch (err) {
    if (err instanceof CardsStoreError)
      throw new DraftProblemError([err.detail])
    throw err
  }
}

/** The email as it is saved to ActiveCampaign: its card data stored off it
 *  (storeCards). Throws DraftProblemError when that fails, before anything
 *  is written. */
async function storedCardsHtml(html: string): Promise<string> {
  try {
    return await storeCards(html)
  } catch (err) {
    if (err instanceof CardsStoreError)
      throw new DraftProblemError([err.detail])
    throw err
  }
}

/** Edit text on one card inside a draft — any of its fields, and on funding
 *  cards Pen's own lines ("Consider applying if", and the one on a funder
 *  that takes no applications) — in one write: verify, rewrite HTML + text,
 *  re-stamp, write back, re-check. Returns the cards. */
export async function editDraftCard(
  draftId: string,
  gid: string,
  key: string,
  values: Record<string, string>,
  { fit, note }: { fit?: string; note?: string } = {},
  knownMessageId?: string
): Promise<DraftCards> {
  if (
    Object.keys(values).length === 0 &&
    fit === undefined &&
    note === undefined
  )
    throw new FieldError('nothing to change')
  return rewriteDraft(
    draftId,
    body => {
      let out = { html: body, text: '' }
      if (Object.keys(values).length > 0)
        out = setFieldsHtml(out.html, gid, key, values)
      if (fit !== undefined) out = setFitHtml(out.html, gid, key, fit)
      if (note !== undefined) out = setNoteHtml(out.html, gid, key, note)
      return out
    },
    `card ${gid}:${key} edited (${[
      ...Object.keys(values),
      ...(fit !== undefined ? ['fit'] : []),
      ...(note !== undefined ? ['note'] : []),
    ].join(', ')})`,
    knownMessageId
  )
}

/** Point one card of a draft at the address `url` (Rob, 9 Dec 2026), the
 *  same way as a text edit: verify, store the click counter's list for the
 *  new link, rewrite HTML + text, re-stamp, write back, re-check. Returns
 *  the cards. Throws FieldError (with the page's line) for an address that
 *  isn't one or a card that isn't a link. */
export async function editDraftCardLink(
  draftId: string,
  gid: string,
  key: string,
  url: string,
  knownMessageId?: string
): Promise<DraftCards> {
  return rewriteDraft(
    draftId,
    async body => {
      const block = cardBlocks(body).find(b => b.gid === gid && b.key === key)
      if (!block) throw new FieldError(`unknown card ${gid}:${key}`)
      const old = cardLink(block.raw)
      if (!old) throw new FieldError('this card isn’t a link')
      let href: string
      try {
        href = await newCardHref(old, url)
      } catch (err) {
        if (err instanceof LinkError) throw new FieldError(err.detail)
        throw err
      }
      return setCardLinkRaw(body, gid, key, href)
    },
    `card ${gid}:${key} link changed`,
    knownMessageId
  )
}

/** Rewrite one section heading inside a draft (2 Dec 2026), the same way as
 *  a card edit: verify, rewrite HTML + text, re-stamp, write back,
 *  re-check. Returns the cards. */
export async function editDraftHeading(
  draftId: string,
  gid: string,
  heading: string,
  knownMessageId?: string
): Promise<DraftCards> {
  return rewriteDraft(
    draftId,
    body => setHeadingHtml(body, gid, heading),
    `section ${gid} heading edited`,
    knownMessageId
  )
}

/** Rewrite a draft's intro (30 Dec 2026), in any newsletter, the same way as
 *  a card edit: verify, rewrite, re-stamp, write back, re-check. The inbox
 *  preview line follows its first sentence. */
export async function editDraftIntro(
  draftId: string,
  intro: Intro,
  knownMessageId?: string
): Promise<Omit<DraftContent, 'subjectEdit'>> {
  // Filled by the change below (a holder, so TypeScript follows it).
  const made: { html: string } = { html: '' }
  const out = await rewriteDraft(
    draftId,
    async (body, plainText) => {
      const next = await editIntro(body, intro, plainText)
      made.html = next.html
      return next
    },
    'intro edited',
    knownMessageId
  )
  const saved = await introOf(made.html)
  if (!saved) throw new Error('the intro is missing after the edit')
  return {
    ...out,
    cards: cardGroups(made.html),
    preview: previewText(made.html),
    intro: saved,
  }
}

/** Rewrite a draft's subject (10 Dec 2026), or with null take that edit out
 *  again so the subject is the one its cards make (newsletter-subject.ts).
 *  The same way as a card edit: verify, note the edit in the email's
 *  subject marker, re-stamp, write the email and the subject back in one
 *  save, re-check. The email's text is untouched. */
export async function editDraftSubject(
  draftId: string,
  subject: string | null,
  knownMessageId?: string
): Promise<{ subject: string; subjectEdit: SubjectEdit; version: string }> {
  if (subject !== null) {
    const why = subjectEditRefusal(subject)
    if (why) throw new FieldError(why)
  }
  // Filled by the change below (a holder, so TypeScript follows it).
  const made: { edit: SubjectEdit | null } = { edit: null }
  const out = await rewriteDraft(
    draftId,
    body => {
      const html = setSubjectEdit(body, subject)
      if (html == null)
        throw new FieldError(
          'this email’s subject isn’t made from its highlights, so it can’t be edited here'
        )
      made.edit = subjectEditOf(html)
      return { html, text: null }
    },
    subject === null ? 'subject edit taken out' : 'subject edited',
    knownMessageId
  )
  if (!made.edit)
    throw new Error('the subject marker is missing after the edit')
  return {
    subject: out.subject,
    subjectEdit: made.edit,
    version: out.version,
  }
}

/** The email's cards as they are ordered now: { groupId: keys }. */
function orderOf(html: string): Record<string, string[]> {
  const order: Record<string, string[]> = {}
  for (const b of cardBlocks(html)) (order[b.gid] ??= []).push(b.key)
  return order
}

/** Move the cards of a draft into `order` ({ groupId: keys }; a section left
 *  out stays as it is) inside ActiveCampaign: verify the draft first (same checks as approval), rewrite
 *  the message HTML + text, re-stamp the content marker, write it back, and
 *  re-check the live message. Returns the new card order, and the subject
 *  (a highlights line names its listings in the email's order). */
export async function reorderDraft(
  draftId: string,
  order: Record<string, string[]>,
  knownMessageId?: string
): Promise<DraftCards> {
  return rewriteDraft(
    draftId,
    // The sections `order` leaves out keep the order they are in: the text
    // is rebuilt from the order of every section.
    body => reorderHtml(body, { ...orderOf(body), ...order }),
    `reordered: ${Object.entries(order)
      .map(([g, k]) => `${g}=${k.join(',')}`)
      .join(' ')}`,
    knownMessageId
  )
}

/** A draft's cards after an edit, the cards and sections taken out of it,
 *  and its subject, which follows the cards when it is the issue's
 *  highlights line (newsletter-subject.ts). */
export interface DraftCards {
  cards: CardGroup[]
  removed: RemovedCard[]
  removedSections: RemovedSection[]
  subject: string
  /** The email's checksum now (DraftSummary.version). */
  version: string
}

/** Take one card out of a draft, the same way as a reorder: verify, rewrite
 *  HTML + text, re-stamp, write back, re-check. The copy Put back needs is
 *  stored first (newsletter-removed.ts), so the email never names a copy
 *  that isn't there; when it can't be, the card stays in. Returns the cards
 *  left. The listing's Newsletter tick is the route's job
 *  (newsletter-listing.ts), once this has gone through. */
export async function removeDraftCard(
  draftId: string,
  gid: string,
  key: string,
  knownMessageId?: string
): Promise<DraftCards> {
  return rewriteDraft(
    draftId,
    async body => {
      const out = removeCardHtml(body, gid, key)
      await keepRemovalCopy(removalCopy(body, gid, key))
      return out
    },
    `card ${gid}:${key} removed`,
    knownMessageId
  )
}

/** Bring a removed card back into a draft where it was (Put back, 29 Oct
 *  2026), the same way as a reorder: verify, read the card's removal copy
 *  back, rewrite HTML + text, re-stamp, write back, re-check. The edit locks
 *  apply as to every edit. Returns the cards. The listing's Newsletter tick
 *  is the route's job, once this has gone through. */
export async function putBackDraftCard(
  draftId: string,
  gid: string,
  key: string,
  knownMessageId?: string
): Promise<DraftCards> {
  return rewriteDraft(
    draftId,
    async body => {
      const b = removalName(body, gid, key)
      if (!b)
        throw new PutBackError(
          removedCards(body).some(r => r.group === gid && r.key === key)
            ? 'it was removed before Put back existed, so this page can’t bring it back; a rebuild with --put-back can'
            : 'it isn’t on this email’s list of removed cards (put back already?)'
        )
      return restoreCardHtml(body, await readRemovalCopy(b, gid, key))
    },
    `card ${gid}:${key} put back`,
    knownMessageId
  )
}

/** Take a whole section out of a draft (2 Dec 2026), the same way as a
 *  card: verify, store the copy Put back needs (when it can't be stored,
 *  the section stays in), rewrite HTML + text, re-stamp, write back,
 *  re-check. Returns the cards left and the record ids of the section's
 *  cards, whose Newsletter ticks are the route's job. */
export async function removeDraftSection(
  draftId: string,
  gid: string,
  knownMessageId?: string
): Promise<DraftCards & { keys: string[] }> {
  let keys: string[] = []
  const out = await rewriteDraft(
    draftId,
    async body => {
      const out = removeSectionHtml(body, gid)
      await keepRemovalCopy(sectionRemovalCopy(body, gid))
      keys = cardBlocks(body)
        .filter(b => b.gid === gid)
        .map(b => b.key)
      return out
    },
    `section ${gid} removed`,
    knownMessageId
  )
  return { ...out, keys }
}

/** Bring a removed section back into a draft where it was, the same way as
 *  a card. Returns the cards and the record ids of the section's cards,
 *  whose Newsletter ticks are the route's job. */
export async function putBackDraftSection(
  draftId: string,
  gid: string,
  knownMessageId?: string
): Promise<DraftCards & { keys: string[] }> {
  let keys: string[] = []
  const out = await rewriteDraft(
    draftId,
    async body => {
      const b = sectionRemovalName(body, gid)
      if (!b)
        throw new PutBackError(
          'it isn’t on this email’s list of removed sections (put back already?)'
        )
      const copy = await readSectionCopy(b, gid)
      keys = cardBlocks(copy.html).map(c => c.key)
      return restoreSectionHtml(body, copy)
    },
    `section ${gid} put back`,
    knownMessageId
  )
  return { ...out, keys }
}

/** Set one funding card's "Consider applying if" line inside a draft
 *  (plain text; empty removes it), the same way as a reorder: verify, rewrite
 *  HTML + text, re-stamp, write back, re-check. Returns the cards. */
export async function editDraftFit(
  draftId: string,
  gid: string,
  key: string,
  fit: string
): Promise<DraftCards> {
  return rewriteDraft(
    draftId,
    body => setFitHtml(body, gid, key, fit),
    `fit line of ${gid}:${key} ${fit.trim() ? 'set' : 'removed'}`
  )
}

/** The write path shared by every edit, one edit of a draft at a time: two
 *  people may have the page open (newsletter-live.ts). */
async function rewriteDraft(
  ...edit: Parameters<typeof rewriteDraftNow>
): Promise<DraftCards> {
  const [draftId] = edit
  try {
    return await inTurn(draftId, async () => {
      const out = await rewriteDraftNow(...edit)
      await noteDraftVersion(draftId, out.version)
      return out
    })
  } catch (err) {
    if (err instanceof EditBusyError)
      throw new DraftProblemError([
        'another change to this issue is still being saved – try again in a moment',
      ])
    throw err
  }
}

/** Verify the draft (same checks as approval), apply `change` to the message
 *  body, re-stamp the content marker, write it back through the v3 API and
 *  check the stored message AC answers with. Two round trips when the page
 *  passes the message id. */
async function rewriteDraftNow(
  draftId: string,
  /** `text` = the plain-text version as it is; null given back leaves it. */
  change: (
    body: string,
    text: string
  ) =>
    | { html: string; text: string | null }
    | Promise<{ html: string; text: string | null }>,
  logLine: string,
  knownMessageId?: string
): Promise<DraftCards> {
  // The campaigns are read alongside the draft (uncached: an approval may
  // have scheduled a wave a moment ago).
  const [{ campaign, problems, messageId, msg, listIds }, campaigns] =
    await Promise.all([
      readDraft(draftId, null, knownMessageId),
      allCampaigns({ fresh: true }),
    ])
  if (problems.length > 0 || !messageId || !msg) {
    throw new DraftProblemError(
      problems.length > 0 ? problems : ['no message on the draft']
    )
  }
  // A real list's draft is edited from production only (see
  // canWriteRealListsHere); test lists stay editable anywhere.
  const refusals = listIds
    .filter(isRealList)
    .map(listRefusal)
    .filter((r): r is string => r !== null)
  if (refusals.length > 0) throw new DraftProblemError(refusals)
  // A wave of this issue still going out is made from this same message:
  // an edit now would change it after its checks were ticked.
  const lock = editLockFor(
    await sentOnList(campaigns, draftId, campaign.name, listIds[0], null)
  )
  if (lock) throw new DraftProblemError([lock])
  // …and so is an approval of the issue that is running now, or scheduled a
  // send minutes ago (its campaign may not show in the read above yet).
  const approving = await approvalEditLock(
    listIds[0],
    baseIssueName(campaign.name)
  )
  if (approving) throw new DraftProblemError([approving])
  const body = (await cardsHtml(msg.html ?? '')).replace(MARKER_RE, '')
  const changed = await change(body, msg.text ?? '')
  const text = changed.text ?? msg.text ?? ''
  // A draft built before 16 Nov 2026 (card data inline) moves to the stored
  // form on its first edit.
  const html = await storedCardsHtml(changed.html)
  const stamped = `<!--aisafety-issue:${contentDigest(html)}-->` + html
  // Highlights as the subject: the line counts the cards in the email, so a
  // card removed, put back or moved changes it, and it is saved in the same
  // write (newsletter-subject.ts). Null leaves the subject alone.
  const subject = subjectAfterEdit(msg.subject ?? '', html)
  const stored = await v3put<{ message?: RawMessage }>(
    `messages/${acId(messageId)}`,
    {
      message: { html: stamped, text, ...(subject != null ? { subject } : {}) },
    }
  )
  const live =
    typeof stored.message?.html === 'string' &&
    (subject == null || typeof stored.message.subject === 'string')
      ? stored.message
      : await message(messageId)
  const liveHtml = live.html ?? ''
  const m = MARKER_RE.exec(liveHtml)
  if (!m || m[1] !== contentDigest(liveHtml)) {
    throw new Error(
      `message ${messageId} failed verification after the edit — check the ActiveCampaign dashboard`
    )
  }
  if (subject != null && !sameSubject(live.subject ?? '', subject)) {
    throw new Error(
      `message ${messageId} kept the subject “${live.subject ?? ''}” after the edit, not “${subject}” — check the ActiveCampaign dashboard`
    )
  }
  const shown = await cardsHtml(liveHtml)
  const cards = cardGroups(shown)
  // AISafety.com Updates has no cards; an email that had them keeps them.
  if (!cards && readManifest(body))
    throw new Error('card markers missing after the edit')
  console.info(
    `[newsletter] draft ${draftId} ${logLine}${subject != null ? `; subject now “${subject}”` : ''}`
  )
  return {
    cards: cards ?? [],
    removed: removedCards(shown),
    removedSections: removedSections(shown),
    subject: subject ?? msg.subject ?? '',
    version: m[1],
  }
}

/** What an open page shows of a draft's email and an edit can change. */
export interface DraftContent extends Omit<DraftCards, 'cards'> {
  /** Null in an email without cards (AISafety.com Updates). */
  cards: CardGroup[] | null
  preview: string | null
  intro: IntroInfo | null
  subjectEdit: SubjectEdit | null
}

/** A draft's email as it reads now, for a page whose copy is out of date
 *  (someone else edited it): one read, with the message id the page listed.
 *  Null when that isn't a pipeline email. */
export async function draftContent(
  messageId: string
): Promise<DraftContent | null> {
  const msg = await message(messageId)
  const html = msg.html ?? ''
  if (!MARKER_RE.test(html)) return null
  const shown = await cardsHtml(html)
  return {
    cards: cardGroups(shown),
    removed: removedCards(shown),
    removedSections: removedSections(shown),
    subject: msg.subject ?? '',
    version: contentDigest(html),
    preview: previewText(html),
    intro: await introOf(html),
    subjectEdit: subjectEditOf(html),
  }
}

/* ─── Analytics: sends in a date range ────────────────────────────────── */

export interface SendStats {
  id: string
  name: string
  /** 'Events', 'Training', 'Funding', 'Updates'. */
  newsletter: string
  /** When the issue first went out (its first send's start, ISO): the date
   *  the past issues pages give it. */
  sentAt: string | null
  /** Emails ActiveCampaign sent (send_amt), bounced ones included. */
  sent: number
  opens: number | null
  unsubscribes: number | null
  /** Addresses that don't exist: ActiveCampaign sends them nothing more. */
  hardBounces: number | null
  /** Turned away for now (a full mailbox, a server down): tried again on
   *  the next send. */
  softBounces: number | null
  /** Readers who pressed "Report spam", where their mail service tells the
   *  sender (Yahoo, Outlook, AOL and others; Gmail tells nobody about one
   *  reader). Null when ActiveCampaign's report for a send didn't load. */
  spamComplaints: number | null
  /** Null when the click counts couldn't be read: unknown, not zero. */
  clicks: CampaignClicks | null
  /** How many waves the numbers add up (0 = one whole-list send). */
  waves: number
  /** How many waves the issue was sent in, by its waves' names ("wave 2/4"):
   *  more than `waves` when some were canceled, are still to go, or fell
   *  outside the campaigns read. 0 for a whole-list send. */
  wavesPlanned: number
  /** A send of it that reached readers but hasn't finished (still going,
   *  paused, or stopped partway), or a wave of it still scheduled. Null once
   *  every send has finished. */
  unfinished: 'sending' | 'paused' | 'stopped' | 'scheduled' | null
}

export interface SendStatsResult {
  issues: SendStats[]
  /** The range reaches back past the newest CAMPAIGN_READ_MAX campaigns,
   *  which is as far as Analytics reads: when the oldest one read was made
   *  (ISO). An issue first sent before then may be missing. Null when every
   *  campaign the range needs was read. */
  readFrom: string | null
}

/** The issues that reached readers on the real newsletter lists and first
 *  went out inside [startMs, endMs], newest first, with the clicks counted
 *  on aisafety.com. An issue sent in waves is one row with every wave added
 *  up, however the range falls across them: its clicks are counted per
 *  issue and can't be split by wave or by date. Practice sends to the lists
 *  while they held only the team's own addresses (under the list's floor,
 *  minReadersOnList: the past issues pages' rule) are left out. For /admin/analytics' Newsletters
 *  tab. */
export async function readSendStats(range: {
  startMs: number | null
  endMs: number | null
}): Promise<SendStatsResult> {
  const { campaigns, complete } = await campaignsBackTo(
    range.startMs == null ? null : range.startMs - MADE_BEFORE_FIRST_SEND_MS
  )
  const offset = await accountUtcOffset(campaigns)
  const startOf = (c: RawCampaign) =>
    instantMs((c.sdate || c.ldate) ?? null, offset)
  const inRange = (at: number) =>
    Number.isNaN(at)
      ? range.startMs == null && range.endMs == null
      : (range.startMs == null || at >= range.startMs) &&
        (range.endMs == null || at <= range.endMs)
  // Issues carry their newsletter's name in front ("Events · Week 41,
  // 2026"; sendChecks holds every real-list send to it). An issue first
  // sent in the range has a send that started in it: only those names'
  // lists are read, so a short range costs a few reads, not one per send.
  const prefixes = Object.values(REAL_LISTS).map(l => `${l.prefix} · `)
  const named = campaigns.filter(c =>
    prefixes.some(p => baseIssueName(c.name).startsWith(p))
  )
  // Every send that reached readers, finished or not: a wave stopped after
  // 1,200 people still went to them.
  const reached = named.filter(c => reachedReaders(c))
  const names = new Set(
    reached.filter(c => inRange(startOf(c))).map(c => baseIssueName(c.name))
  )
  const wanted = reached.filter(c => names.has(baseIssueName(c.name)))
  // Waves of those issues still to go (approve once schedules them all).
  const toGo = named.filter(
    c =>
      (c.status === '1' || c.status === '7') && names.has(baseIssueName(c.name))
  )
  const [lists, toGoLists] = await Promise.all([
    mapLimit(wanted, 3, knownListIds),
    mapLimit(toGo, 3, knownListIds),
  ])
  const real = wanted
    .map((c, i) => ({ c, listId: lists[i].length === 1 ? lists[i][0] : '' }))
    .filter(({ listId }) => isRealList(listId))
    .map(r => ({ ...r, list: REAL_LISTS[r.listId].prefix }))
  const scheduled = new Set(
    toGo.flatMap((c, i) =>
      toGoLists[i].map(l => `${l}|${baseIssueName(c.name)}`)
    )
  )
  const kept = sumIssues(real)
    .map(g => {
      // First send: when the earliest wave started, as sentIssuesOn has it.
      const starts = g.rows.map(r => startOf(r.c)).filter(t => !Number.isNaN(t))
      return {
        ...g,
        first: starts.length ? Math.min(...starts) : NaN,
        sent: g.rows.reduce((n, r) => n + (Number(r.c.send_amt ?? 0) || 0), 0),
      }
    })
    .filter(
      g => g.sent >= minReadersOnList(g.rows[0].listId) && inRange(g.first)
    )
    .sort((a, b) => (b.first || 0) - (a.first || 0))
  const keptRows = kept.flatMap(g => g.rows)
  const [clicks, reports] = await Promise.all([
    readClicks([...new Set(kept.map(g => baseIssueName(g.rows[0].c.name)))]),
    mapLimit(keptRows, 3, ({ c }) => spamReport(c)),
  ])
  const reportOf = new Map(keptRows.map(({ c }, i) => [c.id, reports[i]]))
  const issues = kept.map(({ rows, list, first, sent }): SendStats => {
    const listId = rows[0].listId
    const newest = rows[0].c
    const name = baseIssueName(newest.name)
    const sum = (pick: (c: RawCampaign) => string | null | undefined) => {
      const vals = rows.map(r => pick(r.c)).filter(v => v != null)
      return vals.length === 0 ? null : vals.reduce((n, v) => n + Number(v), 0)
    }
    // One wave's report missing leaves the issue's count unknown, not short.
    const complaints = rows.map(r =>
      countOrNull(reportOf.get(r.c.id)?.spam_complaints)
    )
    const statuses = new Set(rows.map(r => r.c.status))
    const waveNames = rows.map(r => waveOf(r.c.name))
    return {
      id: newest.id,
      name,
      newsletter: list,
      sentAt: Number.isNaN(first) ? null : new Date(first).toISOString(),
      sent,
      opens: sum(c => c.uniqueopens),
      unsubscribes: sum(c => c.unsubscribes),
      hardBounces: sum(c => c.hardbounces),
      softBounces: sum(c => c.softbounces),
      spamComplaints: complaints.some(n => n == null)
        ? null
        : complaints.reduce((n: number, v) => n + v!, 0),
      // readClicks answers every name it was asked for, or none when the
      // read failed.
      clicks: clicks.get(name) ?? null,
      waves: new Set(waveNames.filter(w => w != null).map(w => w.wave)).size,
      wavesPlanned: Math.max(0, ...waveNames.map(w => w?.waves ?? 0)),
      unfinished: statuses.has('2')
        ? 'sending'
        : statuses.has('3')
          ? 'paused'
          : statuses.has('4')
            ? 'stopped'
            : scheduled.has(`${listId}|${name}`)
              ? 'scheduled'
              : null,
    }
  })
  const oldest = campaigns
    .map(c => timeOfCampaign(c.cdate))
    .filter(t => !Number.isNaN(t))
    .reduce((a, b) => Math.min(a, b), Infinity)
  return {
    issues,
    readFrom:
      !complete && Number.isFinite(oldest)
        ? new Date(oldest).toISOString()
        : null,
  }
}

/** A send's v1 unsubscription report, for its spam complaints (the field is
 *  there even at zero: read live from campaigns 165 and 166, 29 Sept 2026).
 *  Kept an hour once the send is three days old, when its numbers have
 *  mostly settled, else a minute. A failed read isn't kept: null, and the
 *  next load tries again. */
async function spamReport(
  c: RawCampaign
): Promise<Record<string, unknown> | null> {
  const finished = timeOfCampaign(c.ldate)
  const settled =
    c.status === '5' &&
    !Number.isNaN(finished) &&
    Date.now() - finished > 72 * HOUR_MS
  return sharedRead(
    `spamtotals:${c.id}`,
    settled ? 60 * 60_000 : 60_000,
    async () => {
      const report = await v1report('campaign_report_unsubscription_totals', {
        campaignid: c.id,
      })
      if (!report) throw new Error('no report')
      return report
    }
  ).catch(() => null)
}

/** A campaign's cdate (it carries the account's offset) as epoch ms; NaN
 *  when unreadable. */
function timeOfCampaign(cdate: string | null | undefined): number {
  const at = Date.parse(cdate ?? '')
  return Number.isNaN(at) ? NaN : at
}

/** A count ActiveCampaign sent as a string or number; null when it's
 *  missing or not a number. */
function countOrNull(v: unknown): number | null {
  return v == null || String(v).trim() === '' || Number.isNaN(Number(v))
    ? null
    : Number(v)
}

/** Pure: sends grouped per list + issue (base name), each group newest
 *  first, the groups newest first. */
export function sumIssues<
  R extends {
    c: { name: string; ldate?: string | null; sdate?: string | null }
    listId: string
    list: string
  },
>(sends: R[]): Array<{ rows: R[]; list: string }> {
  const at = (r: R) => String(r.c.ldate ?? r.c.sdate ?? '')
  const groups = new Map<string, { rows: R[]; list: string }>()
  for (const r of sends) {
    const key = `${r.listId}|${baseIssueName(r.c.name)}`
    const g = groups.get(key)
    if (g) g.rows.push(r)
    else groups.set(key, { rows: [r], list: r.list })
  }
  const out = [...groups.values()]
  for (const g of out) g.rows.sort((a, b) => at(b).localeCompare(at(a)))
  return out.sort((a, b) => at(b.rows[0]).localeCompare(at(a.rows[0])))
}

/* ─── Web version (30 Sept 2026) ──────────────────────────────────────────
   aisafety.com/newsletter/<key>/<issue> shows a sent issue on its own page
   (src/lib/newsletter-web.ts), in place of ActiveCampaign's web copy. Only
   an issue that has reached readers on its real list is shown there: never
   a draft, a test-list send, or a send still waiting (it can be cancelled). */

/** Pure: whether a campaign has reached anyone – sending, sent, or paused
 *  or stopped part-way. */
export function reachedReaders(c: {
  status: string
  send_amt?: string | null
}): boolean {
  if (c.status === '2' || c.status === '5') return true
  if (c.status === '3' || c.status === '4') return Number(c.send_amt ?? 0) > 0
  return false
}

/** The email of the issue named `name` as it went out on the real list
 *  `listId` (any wave: they all send the one message), or null when none of
 *  its campaigns there has reached anyone yet. Public pages call this, so
 *  the campaign list is shared for half a minute, not the approval page's
 *  few seconds: a burst of views, or of made-up issue addresses, costs one
 *  ActiveCampaign read. */
export async function sentIssueHtml(
  name: string,
  listId: string
): Promise<string | null> {
  if (!isRealList(listId) || !isNewsletterConfigured()) return null
  const campaigns = await sharedRead('web-campaigns', 30_000, () =>
    allCampaigns({ fresh: true })
  )
  return sentIssueHtmlIn(campaigns, name, listId)
}

/** sentIssueHtml on a campaign list already read (the approval page's). */
async function sentIssueHtmlIn(
  campaigns: RawCampaign[],
  name: string,
  listId: string
): Promise<string | null> {
  const candidates = campaigns
    .filter(c => baseIssueName(c.name) === name && reachedReaders(c))
    .sort((a, b) => Number(b.id) - Number(a.id))
  for (const c of candidates) {
    const [lists, messages] = await Promise.all([
      campaignListIds(c.id),
      campaignMessageIds(c.id),
    ])
    // A subject line A/B test went out as two messages with the same body
    // (newsletter-ab.ts): either one is the issue.
    if (!lists.includes(listId) || messages.length === 0 || messages.length > 2)
      continue
    const html = (await message(messages[0])).html ?? ''
    if (MARKER_RE.test(html)) return html
  }
  return null
}

/** An issue that has reached readers on a real list: its name without any
 *  wave suffix ("Events · Week 41, 2026"), when it first went out there, as
 *  an ISO instant (null when ActiveCampaign gives no readable date), and
 *  how many it has gone to so far, every wave added up. */
export interface SentIssue {
  name: string
  sentAt: string | null
  readers: number
}

/** The issues that have reached readers on the real list `listId`, among
 *  the newest CAMPAIGN_READ_WINDOW campaigns, newest first: for the past
 *  issues page and feed (src/lib/newsletter-archive-store.ts), which keep
 *  their own record of the ones older than that. An issue sent in waves is
 *  one entry, dated by its first wave. Shares sentIssueHtml's half-minute
 *  campaigns read; a sent campaign's lists are read once and remembered. */
export async function sentIssuesOn(listId: string): Promise<SentIssue[]> {
  if (!isRealList(listId) || !isNewsletterConfigured()) return []
  const campaigns = await sharedRead('web-campaigns', 30_000, () =>
    allCampaigns({ fresh: true })
  )
  const prefix = `${REAL_LISTS[listId].prefix} · `
  const reached = campaigns.filter(
    c => reachedReaders(c) && baseIssueName(c.name).startsWith(prefix)
  )
  const [lists, offset] = await Promise.all([
    mapLimit(reached, 3, knownListIds),
    accountUtcOffset(campaigns),
  ])
  const issues = new Map<string, { first: number; readers: number }>()
  reached.forEach((c, i) => {
    if (!lists[i].includes(listId)) return
    const name = baseIssueName(c.name)
    const at = instantMs(c.sdate ?? c.ldate, offset)
    const issue = issues.get(name) ?? { first: NaN, readers: 0 }
    if (!Number.isNaN(at) && !(issue.first <= at)) issue.first = at
    issue.readers += Number(c.send_amt ?? 0) || 0
    issues.set(name, issue)
  })
  return [...issues.entries()]
    .map(([name, { first, readers }]) => ({
      name,
      sentAt: Number.isNaN(first) ? null : new Date(first).toISOString(),
      readers,
    }))
    .sort((a, b) => (b.sentAt ?? '').localeCompare(a.sentAt ?? ''))
}

/** The message HTML as a subscriber will see it, with AC's personalisation
 *  tags neutralised so the preview renders cleanly. */
export async function previewHtml(
  campaignId: string,
  messageId?: string
): Promise<string | null> {
  // With the message id the page listed, one read instead of two (AC can take
  // 10+ seconds a request). Only pipeline emails (content marker) show either way.
  let id = messageId
  if (!id) {
    const messageIds = await campaignMessageIds(campaignId)
    // Two for a subject line A/B test (newsletter-ab.ts): the same body.
    if (messageIds.length === 0 || messageIds.length > 2) return null
    id = messageIds[0]
  }
  const msg = await message(id).catch(() => null)
  if (!msg) return null
  const html = msg.html ?? ''
  if (!MARKER_RE.test(html)) return null
  return (
    html
      .replace(MARKER_RE, '')
      .replace(/%UNSUBSCRIBELINK%/g, '#')
      .replace(/%WEBCOPY%/g, '#')
      .replace(/%SENDER-INFO-SINGLELINE%/g, SENDER_INFO)
      // A preview has no reader: "Manage subscriptions" opens the plain page.
      .replace(/#k=%MANAGE_KEY%/g, '')
      .replace(/%MANAGE_KEY%/g, '')
  )
}

/** AC stores sdate in the account's local time. Read the current UTC offset
 *  from a timestamp AC itself returns, so DST can never shift a send. */
async function accountUtcOffset(
  read: RawCampaign[] | null = null
): Promise<string> {
  const campaigns = read ?? (await allCampaigns())
  for (const c of campaigns) {
    const m = /([+-]\d{2}:\d{2})$/.exec(c.cdate ?? '')
    if (m) return m[1]
  }
  return FALLBACK_UTC_OFFSET
}

/** `YYYY-MM-DD HH:MM:SS` for `at`, expressed in the given UTC offset. */
export function formatLocal(at: Date, offset: string): string {
  const sign = offset.startsWith('-') ? -1 : 1
  const minutes =
    sign * (Number(offset.slice(1, 3)) * 60 + Number(offset.slice(4, 6)))
  const shifted = new Date(at.getTime() + minutes * 60_000)
  const p = (n: number) => String(n).padStart(2, '0')
  return (
    `${shifted.getUTCFullYear()}-${p(shifted.getUTCMonth() + 1)}-${p(shifted.getUTCDate())} ` +
    `${p(shifted.getUTCHours())}:${p(shifted.getUTCMinutes())}:${p(shifted.getUTCSeconds())}`
  )
}

export class DraftProblemError extends Error {
  problems: string[]
  constructor(problems: string[]) {
    super(`draft failed verification: ${problems.join('; ')}`)
    this.problems = problems
  }
}

/** A test copy ActiveCampaign wouldn't send; `detail` is written for the
 *  page and carries ActiveCampaign's own reason. */
export class TestSendError extends Error {
  readonly detail: string
  constructor(detail: string) {
    super(detail)
    this.detail = detail
  }
}

/** Mail one copy of a draft to `to` through ActiveCampaign's own test send:
 *  the real sender, HTML and text, tags filled in the way a send fills them,
 *  and "TEST: " in front of the subject. Nobody on the list gets anything and
 *  the draft stays a draft. Runs the same checks as approval first, so a test
 *  is always of an email that could go out. `to` must come from the session,
 *  never from a request (the route passes the signed-in approver's own
 *  address). Same call as ~/Newsletter/ac.py `test_send()`. */
export async function sendTestCopy(
  draftId: string,
  to: string,
  knownMessageId?: string
): Promise<{ to: string }> {
  const { campaign, problems, messageId } = await readDraft(
    draftId,
    null,
    knownMessageId
  )
  if (problems.length > 0 || !messageId) {
    throw new DraftProblemError(
      problems.length > 0 ? problems : ['no message on the draft']
    )
  }
  const out = await v1answer('campaign_send', {
    email: to,
    campaignid: draftId,
    messageid: messageId,
    type: 'mime',
    action: 'test',
  })
  if (Number(out.result_code) !== 1) {
    throw new TestSendError(
      `ActiveCampaign didn't send it: ${String(out.result_message ?? 'no reason given').slice(0, 300)}`
    )
  }
  console.info(`[newsletter] test copy of draft ${draftId} sent`)
  // Its clicks are set aside until the issue goes out (newsletter-clicks.ts).
  // The copy has gone either way, so a failed note is only logged.
  try {
    await noteTestCopy(baseIssueName(campaign.name))
  } catch (err) {
    console.error(
      `[newsletter] noting the test copy of draft ${draftId} failed, so its clicks will count: ${err instanceof Error ? err.message : String(err)}`
    )
  }
  return { to }
}

/** ActiveCampaign answered a draft delete with a refusal; `detail` carries
 *  its reason. */
export class DraftDeleteError extends Error {
  readonly detail: string
  constructor(detail: string) {
    super(detail)
    this.detail = detail
  }
}

/** Why a draft on these lists can't be deleted from this copy of the site,
 *  or null: the rule for editing it (a real list's drafts from production
 *  only, and only newsletter lists). */
function deleteRefusal(listIds: string[]): string | null {
  for (const l of listIds) {
    const r = listRefusal(l)
    if (r) return r
  }
  return null
}

/** Delete a draft waiting for approval, with ~/Newsletter/ac.py
 *  `delete_draft()`'s refusals: the campaign must still be a draft and every
 *  message on it must carry the pipeline's marker, so a wrong id can never
 *  take out a scheduled or sent campaign, or one built by hand. Refused
 *  while an approval of the issue is running or has just scheduled it, and
 *  while a wave of the issue is still to go out (a canceled wave is
 *  approved again from the draft). Only the campaign goes: every wave is
 *  made from this same message. The pipeline's next build of the issue
 *  finds the draft gone and makes a new one. `deleted: false` = it was
 *  already gone. */
export async function deleteDraft(
  draftId: string,
  by: string
): Promise<{ deleted: boolean }> {
  const id = acId(draftId)
  const gone = (err: Error) => {
    if (/: 404 /.test(err.message)) return null
    throw err
  }
  const [campaign, listIds, messageIds] = await Promise.all([
    v3<{ campaign?: RawCampaign }>(`campaigns/${id}`)
      .then(d => d.campaign ?? null)
      .catch(gone),
    campaignListIds(id).catch(gone),
    campaignMessageIds(id).catch(gone),
  ])
  if (!campaign || !listIds || !messageIds) {
    forgetSharedCampaigns([id])
    return { deleted: false }
  }
  if (campaign.status !== '0') {
    throw new DraftProblemError([
      `campaign ${id} is ${statusLabel(campaign.status)}, not a draft – only drafts are deleted from here`,
    ])
  }
  const refusal = deleteRefusal(listIds)
  if (refusal) throw new DraftProblemError([refusal])
  const msgs = await Promise.all(messageIds.map(m => message(m)))
  if (msgs.length === 0 || msgs.some(m => !MARKER_RE.test(m.html ?? ''))) {
    throw new DraftProblemError([
      'this draft wasn’t built by the pipeline (no content marker), so it isn’t deleted from here',
    ])
  }
  const campaigns = await allCampaigns({ fresh: true })
  for (const l of new Set(listIds)) {
    const why = wavesStillToGo(
      await sentOnList(campaigns, id, campaign.name, l, null)
    )
    if (why) throw new DraftProblemError([why])
  }
  for (const l of new Set(listIds)) {
    const approving = await approvalEditLock(
      l,
      baseIssueName(campaign.name),
      'delete'
    )
    if (approving) throw new DraftProblemError([approving])
  }
  const out = await v1answer('campaign_delete', { id })
  forgetSharedCampaigns([id])
  if (Number(out.result_code) !== 1) {
    throw new DraftDeleteError(
      `ActiveCampaign didn’t delete it: ${String(out.result_message ?? 'no reason given').slice(0, 300)}`
    )
  }
  console.info(`[newsletter] draft ${id} (“${campaign.name}”) deleted by ${by}`)
  return { deleted: true }
}

/** Delete an issue's draft once every wave of it has gone (the send watcher
 *  calls this; it has checked the waves). deleteDraft's checks, read again
 *  here — still a draft, on `listId` alone, named `issue`, every message
 *  carrying the pipeline's marker — and the same call, inside the
 *  watcher's limits. Only the campaign goes: the waves sent its message.
 *  'gone' = it wasn't there any more. */
export async function deleteFinishedIssueDraft(
  draftId: string,
  expect: { listId: string; issue: string },
  limits: CallLimits
): Promise<
  { outcome: 'deleted' | 'gone' } | { outcome: 'refused'; detail: string }
> {
  const id = acId(draftId)
  const gone = (err: Error) => {
    if (/: 404 /.test(err.message)) return null
    throw err
  }
  const [campaign, listIds, messageIds] = await Promise.all([
    v3<{ campaign?: RawCampaign }>(`campaigns/${id}`, limits)
      .then(d => d.campaign ?? null)
      .catch(gone),
    campaignListIds(id, limits).catch(gone),
    campaignMessageIds(id, limits).catch(gone),
  ])
  if (!campaign || !listIds || !messageIds) return { outcome: 'gone' }
  if (
    String(campaign.status) !== '0' ||
    campaign.name !== expect.issue ||
    listIds.length !== 1 ||
    listIds[0] !== expect.listId
  )
    return {
      outcome: 'refused',
      detail: `campaign ${id} isn’t that issue’s draft on list ${expect.listId} any more`,
    }
  const msgs = await Promise.all(messageIds.map(m => message(m, limits)))
  if (msgs.length === 0 || msgs.some(m => !MARKER_RE.test(m.html ?? '')))
    return {
      outcome: 'refused',
      detail: 'it wasn’t built by the pipeline (no content marker)',
    }
  const out = await v1answer('campaign_delete', { id }, limits)
  forgetSharedCampaigns([id])
  if (Number(out.result_code) !== 1)
    return {
      outcome: 'refused',
      detail: `ActiveCampaign didn’t delete it: ${String(out.result_message ?? 'no reason given').slice(0, 200)}`,
    }
  console.info(
    `[newsletter] draft ${id} (“${campaign.name}”) deleted by the send watcher: every wave of it has gone`
  )
  return { outcome: 'deleted' }
}

/* ─── Approval: the lock and the record (Upstash) ─────────────────────── */

// The same Upstash database the analytics, the admin users and the click
// counts use (same env fallbacks). Read at call time; null on a laptop
// without it, where only the test lists can be approved.
let kvClient: { key: string; redis: Redis } | null = null
function kv(): Redis | null {
  const url = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL
  const token =
    process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN
  if (!url || !token) return null
  const key = `${url} ${token}`
  if (kvClient?.key !== key)
    kvClient = { key, redis: new Redis({ url, token }) }
  return kvClient.redis
}

const LOCK_PREFIX = 'aisafety:newsletter:approve-lock:'
/** Read by the send watcher: one key per approved campaign (no expiry) and
 *  an index scored by approval time. */
const APPROVED_PREFIX = 'aisafety:newsletter:approved:'
const APPROVED_INDEX = 'aisafety:newsletter:approved'

/** Who holds an approval lock, and since when. */
export interface LockHolder {
  draftId: string
  approver: string
  /** ISO timestamp. */
  at: string
  /** The first wave it approves; null for the whole list. */
  wave?: number | null
  /** The last wave it approves (approve once: every wave from `wave` on). */
  through?: number | null
}

/** One key per list + issue, whatever the approval sends: a whole-list send
 *  and waves of one issue are never approved side by side, or both could
 *  pass the "already sent" read before either create lands. */
function approveLockKey(listId: string, baseName: string): string {
  return `${LOCK_PREFIX}${listId}:${baseName}`
}

/** Test lists on a laptop without Upstash: locks held in this process. */
const localLocks = new Map<string, { holder: LockHolder; until: number }>()

/** SET NX: `ok` when this approval took the lock, else who holds it. */
async function claimApproveLock(
  key: string,
  holder: LockHolder,
  listId: string
): Promise<{ ok: true } | { ok: false; holder: LockHolder | null }> {
  const redis = kv()
  if (redis) {
    const set = await redis.set(key, holder, {
      nx: true,
      ex: APPROVE_LOCK_SECONDS,
    })
    if (set === 'OK') return { ok: true }
    const held = await redis.get<LockHolder>(key).catch(() => null)
    return { ok: false, holder: held }
  }
  if (isRealList(listId)) {
    throw new DraftProblemError([
      'the approval lock needs Upstash, which isn’t set up on this copy of the site',
    ])
  }
  const now = Date.now()
  const hit = localLocks.get(key)
  if (hit && hit.until > now) return { ok: false, holder: hit.holder }
  localLocks.set(key, { holder, until: now + APPROVE_LOCK_SECONDS * 1000 })
  return { ok: true }
}

async function releaseApproveLock(key: string): Promise<void> {
  const redis = kv()
  if (redis) await redis.del(key)
  else localLocks.delete(key)
}

/** Why card edits (or deleting the draft) must wait for an approval of this
 *  issue on this list, or null: while one runs, or for the minutes after it
 *  scheduled a send, the draft it checked (and may already be sending) is
 *  not to change under it. Refuses when the lock can't be read. */
async function approvalEditLock(
  listId: string,
  baseName: string,
  what: 'edit' | 'delete' = 'edit'
): Promise<string | null> {
  const key = approveLockKey(listId, baseName)
  const redis = kv()
  let holder: LockHolder | null
  if (redis) {
    try {
      holder = await redis.get<LockHolder>(key)
    } catch (err) {
      console.warn(
        `[newsletter] reading the approval lock before an edit failed: ${err instanceof Error ? err.message : String(err)}`
      )
      return `couldn’t check whether an approval of this issue is running, so the ${what === 'delete' ? 'draft wasn’t deleted' : 'edit wasn’t saved'} – try again in a minute`
    }
  } else {
    const hit = localLocks.get(key)
    holder = hit && hit.until > Date.now() ? hit.holder : null
  }
  if (!holder) return null
  return `an approval of this issue (${holder.approver || 'someone'}) is running or has just scheduled it, so ${what === 'delete' ? 'deleting the draft waits' : 'card edits wait'} – for up to 15 minutes, or until its send is canceled`
}

/** What the send watcher knows about each real-list approval. */
export interface ApprovalRecord {
  campaignId: string
  listId: string
  /** The sending campaign's name (with any wave suffix). */
  name: string
  baseName: string
  wave: number | null
  waves: number | null
  /** The wave's AC segment (segmentsV2 id); null for a whole-list send. */
  segmentId: string | null
  /** How many contacts it should reach, as counted at approval: the wave's
   *  count, or the list's active contacts. */
  expected: number | null
  /** ISO timestamp. */
  approvedAt: string
  approver: string
  /** The reason typed to send a held wave anyway; absent otherwise. Only the
   *  first wave of an approval carries it (the holds are on that one). The
   *  send watcher reads it: a wave sent anyway past a missing verdict isn't
   *  canceled for it. */
  override?: string
}

async function recordApproval(r: ApprovalRecord): Promise<void> {
  const redis = kv()
  if (!redis) throw new Error('Upstash isn’t set up on this copy of the site')
  const p = redis.pipeline()
  p.set(`${APPROVED_PREFIX}${r.campaignId}`, r)
  p.zadd(APPROVED_INDEX, {
    score: Date.parse(r.approvedAt),
    member: r.campaignId,
  })
  await p.exec()
}

/** Another approval of this issue for this list (the whole list or any
 *  wave) holds the lock: still running, or finished less than 15 minutes
 *  ago. The message names the holder's waves when they're known, else the
 *  refused one's. */
export class ApprovalLockedError extends Error {
  readonly detail: string
  readonly holder: LockHolder | null
  constructor(
    issue: string,
    holder: LockHolder | null,
    wave: number | null = null,
    through: number | null = null
  ) {
    const mine = holder == null || holder.wave === undefined
    const from = mine ? wave : (holder.wave ?? null)
    const to = mine ? through : (holder.through ?? null)
    const what =
      from == null
        ? `“${issue}”`
        : `${wavesLabel(from, to ?? from)} of “${issue}”`
    const detail = `Another approval of ${what} for this list ${
      holder ? `(${holder.approver}) ` : ''
    }started less than 15 minutes ago and may already have scheduled it. Don’t press again: check Recent sends, which updates by itself.`
    super(detail)
    this.detail = detail
    this.holder = holder
  }
}

/** The email has warnings the approver hasn't ticked: none sent, or new
 *  ones since the dialog opened. Carries the current list to tick. */
export class NeedsConfirmationError extends Error {
  readonly warnings: SendWarning[]
  constructor(warnings: SendWarning[]) {
    super('tick every check in the dialog before sending')
    this.warnings = warnings
  }
}

/** The wave is held — the gap after the previous wave hasn't passed, or the
 *  send watcher flagged that wave red — and no reason (or too short a one)
 *  was typed to send it anyway. Nothing was sent. */
export class NeedsOverrideError extends Error {
  readonly holds: string[]
  constructor(holds: string[]) {
    super(`this wave is held: ${holds.join('; ')}`)
    this.holds = holds
  }
}

/** What the owner's notice says about an approval. */
export interface ApprovalFacts {
  /** The sending campaign's name ("… · wave 2/4" for a wave). */
  name: string
  listId: string
  listName: string | null
  wave: number | null
  waves: number | null
  /** Who it goes to: the wave's count, or the list's active contacts. */
  expected: number | null
  approver: string
  /** When it was asked to go out (ISO). */
  sendAt: string
  /** The reason typed to send a held wave anyway. */
  override: string | null
}

/** Something went wrong at or after `campaign_create`: ActiveCampaign may
 *  have scheduled the send even though the answer said otherwise (or never
 *  came). The lock stays, and the page says not to press again. */
export class MaybeScheduledError extends Error {
  readonly detail: string
  readonly campaignId: string | null
  /** For the owner's notice (null when it failed before the facts). */
  readonly facts: ApprovalFacts | null
  constructor(
    detail: string,
    campaignId: string | null,
    facts: ApprovalFacts | null = null
  ) {
    super(detail)
    this.detail = detail
    this.campaignId = campaignId
    this.facts = facts
  }
}

/** ActiveCampaign made the send wrongly, and the new campaign was deleted
 *  at once (with every other one the approval had made): nothing goes out.
 *  `retryNow`: the approval's lock goes too, so it may be approved again
 *  at once; otherwise the lock runs its 15 minutes ("tell Claude first"). */
export class SendDeletedError extends Error {
  readonly detail: string
  readonly retryNow: boolean = false
  constructor(detail: string) {
    super(detail)
    this.detail = detail
  }
}

/** …because its link tracker came back on. */
export class LinkTrackingError extends SendDeletedError {}

/** …because it didn't keep the wave: it would have gone to the whole list. */
export class WaveDroppedError extends SendDeletedError {}

/** …because a subject line A/B test didn't come back as an even split of
 *  its two halves (newsletter-ab.ts). */
export class SplitDroppedError extends SendDeletedError {}

/** …because the new wave couldn't be read back to check it (ActiveCampaign
 *  failing to answer, not misbehaving): it's gone, so the approval's lock
 *  goes too and the wave can be approved again at once. */
export class ReadBackDeletedError extends SendDeletedError {
  override readonly retryNow = true
}

/** An approval of several waves ran out of time (ActiveCampaign answering
 *  slowly) and took back the waves it had made: nothing was scheduled, and
 *  it may be approved again at once. */
export class TooSlowError extends SendDeletedError {
  override readonly retryNow = true
}

export interface ScheduledSend extends ApprovalFacts {
  /** The new, sending campaign (for waves: the first, soonest one). */
  campaignId: string
  /** ActiveCampaign is holding the send for its compliance review ("Pending
   *  Approval"); it goes out once they approve it. */
  held: boolean
  draftId: string
  sdate: string | null
  activeContacts: number | null
  segmentId: string | null
  /** The draft stays until the issue's last wave has gone. */
  draftKept: boolean
  /** ActiveCampaign started sending at once instead of at `sdate` (it read
   *  the time as past): too late to cancel, only pause or stop. */
  sendingNow: boolean
  /** Every wave this approval scheduled, soonest first; empty for a
   *  whole-list send. */
  scheduled: ScheduledWave[]
  /** Things that went wrong after the send was safely scheduled. */
  notes: string[]
}

/** One wave an approval scheduled. */
export interface ScheduledWave {
  wave: number
  waves: number
  campaignId: string
  name: string
  segmentId: string
  /** The wave's count at approval. */
  expected: number | null
  /** When it starts (ISO). */
  sendAt: string
  /** As ActiveCampaign stored it (the account's local time). */
  sdate: string | null
  held: boolean
  sendingNow: boolean
}

/** The waves an approval schedules, as the page listed them: wave `from`
 *  and every one after it, up to the last (`waves`). */
export interface WaveRange {
  from: number
  waves: number
  /** The saved segment (segmentsV2 id) of each wave from `from` on. */
  segmentIds: string[]
}

export interface ApproveOptions {
  /** The signed-in approver's name: logged, returned and recorded. */
  approver: string
  /** Ids of the warnings ticked in the confirm dialog. */
  confirmed?: string[]
  /** Schedule the waves still to go instead of sending to the whole list. */
  waves?: WaveRange | null
  /** Typed in the dialog to send a held wave anyway; logged and recorded. */
  override?: string | null
}

/** A well-formed range: whole waves from..waves, one segment per wave. The
 *  route checks a request with it before anything is read; approveAndSend
 *  checks again. */
export function isWaveRange(r: WaveRange): boolean {
  return (
    Number.isInteger(r.from) &&
    Number.isInteger(r.waves) &&
    r.waves >= 2 &&
    r.waves <= 9 &&
    r.from >= 1 &&
    r.from <= r.waves &&
    Array.isArray(r.segmentIds) &&
    r.segmentIds.length === r.waves - r.from + 1 &&
    r.segmentIds.every(s => typeof s === 'string' && SEGMENT_ID_RE.test(s))
  )
}

/** The list's waves as ActiveCampaign has them now; refuses when the waves
 *  the page showed for the range changed since. */
function chosenWaves(
  segments: WaveSegment[] | { error: string } | null,
  range: WaveRange
): WaveSegment[] {
  if (segments == null)
    throw new DraftProblemError([
      'this list has no wave segments in ActiveCampaign any more – reload the page',
    ])
  if ('error' in segments) throw new DraftProblemError([segments.error])
  const same =
    segments.length === range.waves &&
    range.segmentIds.every((id, i) => {
      const s = segments.find(x => x.wave === range.from + i)
      return s != null && s.segmentId.toLowerCase() === id.toLowerCase()
    })
  if (!same)
    throw new DraftProblemError([
      'the waves in ActiveCampaign changed since the page loaded – reload it and approve the waves again',
    ])
  return segments
}

/** Pure: two reads of one message carry the same email: everything the
 *  checks look at and a reader gets. */
function sameEmail(a: RawMessage, b: RawMessage): boolean {
  return (
    (a.html ?? '') === (b.html ?? '') &&
    (a.text ?? '') === (b.text ?? '') &&
    a.subject === b.subject &&
    a.fromemail === b.fromemail &&
    a.fromname === b.fromname &&
    (a.reply2 ?? '') === (b.reply2 ?? '')
  )
}

/** Verify the draft one last time, then schedule it: to the whole list, or
 *  — `opts.waves` — every wave still to go, from the next one to the last
 *  (approve once). Refuses (DraftProblemError) on any verification problem
 *  or block, waves out of order or already scheduled or sent,
 *  NeedsConfirmationError for unticked warnings, NeedsOverrideError for a
 *  held wave without a typed reason, ApprovalLockedError while another
 *  approval of the issue (whole list or waves) holds the lock. Once a create
 *  has been asked for: a SendDeletedError when every campaign it made is
 *  known to be deleted again (nothing goes out), else a MaybeScheduledError.
 *  A whole-list send deletes the draft; waves keep it until the last one
 *  has gone (the send watcher deletes it then). */
export async function approveAndSend(
  draftId: string,
  listId: string,
  opts: ApproveOptions
): Promise<ScheduledSend> {
  const startedAt = Date.now()
  const approver = opts.approver.trim() || 'an unnamed approver'
  const refusal = listRefusal(listId)
  if (refusal) throw new DraftProblemError([refusal])
  const range = opts.waves ?? null
  if (range && !isWaveRange(range))
    throw new DraftProblemError([
      'those aren’t the list’s waves – reload the page',
    ])
  const { campaign, problems, messageId, msg } = await readDraft(
    draftId,
    listId
  )
  if (problems.length > 0 || !messageId || !msg) {
    throw new DraftProblemError(
      problems.length > 0 ? problems : ['no message on the draft']
    )
  }
  // A subject line A/B test goes to the whole list at once, so both halves
  // go out at the same time (newsletter-ab.ts).
  const ab = abTestOf(msg.html ?? '')
  if (ab != null && range)
    throw new DraftProblemError([
      'this issue is a subject line A/B test: send it to the whole list, not in waves',
    ])
  const baseName = baseIssueName(campaign.name)
  const lockKey = approveLockKey(listId, baseName)
  const claim = await claimApproveLock(
    lockKey,
    {
      draftId,
      approver,
      at: new Date().toISOString(),
      wave: range?.from ?? null,
      through: range?.waves ?? null,
    },
    listId
  )
  if (!claim.ok)
    throw new ApprovalLockedError(
      baseName,
      claim.holder,
      range?.from ?? null,
      range?.waves ?? null
    )

  let createAsked = false
  try {
    // The email itself, how many it would reach, and the waves as
    // ActiveCampaign has them now (not as the page showed them).
    const [checks, active, segments, names] = await Promise.all([
      sendChecks({ name: campaign.name, listId }, msg, [], new Date()),
      activeContactCount(listId),
      range ? readWaveSegments(listId, { fresh: true }) : null,
      listNames().catch(() => new Map<string, string>()),
    ])
    if (checks.blocks.length > 0) throw new DraftProblemError(checks.blocks)
    const warmup = warmupRefusal(listId, active, range?.from ?? null)
    if (warmup) throw new DraftProblemError([warmup])
    let waveSegs: WaveSegment[] = []
    let counts: Array<number | null> = []
    if (range) {
      waveSegs = chosenWaves(segments, range)
      counts = await waveCounts(listId, waveSegs, active, { fresh: true })
      const uncounted = waveSegs
        .filter(s => s.wave >= range.from && counts[s.wave - 1] == null)
        .map(s => s.wave)
      if (uncounted.length > 0)
        throw new DraftProblemError([
          `${waveList(uncounted)} couldn’t be counted just now – try again in a minute`,
        ])
    }
    const ticked = new Set(opts.confirmed ?? [])
    if (checks.warnings.some(w => !ticked.has(w.id)))
      throw new NeedsConfirmationError(checks.warnings)

    // Then ActiveCampaign as it is now, uncached, right before the create:
    // an earlier approval may have gone through even though the page showed
    // an error, and a second one would reach every subscriber again.
    const campaigns = await allCampaigns({ fresh: true })
    const current = campaigns.find(c => c.id === draftId)
    if (!current || current.status !== '0') {
      throw new DraftProblemError([
        'this draft is no longer waiting: it was approved or replaced a moment ago – check Recent sends',
      ])
    }
    const offset = await accountUtcOffset(campaigns)
    const otherDrafts = campaigns.filter(
      c => c.status === '0' && c.id !== draftId && issueOrder(c.name) != null
    )
    const [live, otherLists] = await Promise.all([
      sentOnList(campaigns, draftId, campaign.name, listId, null),
      mapLimit(otherDrafts, 3, c => campaignListIds(c.id)),
    ])
    // Already sent, going or scheduled: to the whole list, or any wave this
    // approval would schedule. A whole-list send is refused once any wave of
    // the issue is live, and every wave once the whole list got it.
    const sent = live.filter(c => {
      const w = waveOf(c.name)
      return range == null || w == null || w.wave >= range.from
    })
    if (sent.length > 0) {
      throw new DraftProblemError(
        sent.map(c => {
          const w = waveOf(c.name)
          return `${w ? `wave ${w.wave} of this issue` : 'this issue'} already went to this list as campaign ${c.id} (${statusLabel(c.status)}) – approving it again would send it twice`
        })
      )
    }
    // Waves go in order: every wave before the first one approved here has
    // finished, and that first one starts once the gap after the last of
    // them has passed (holds aside, which take a typed reason).
    let override: string | null = null
    let startFrom: number | null = null
    if (range) {
      const health = await readHealth(
        live.filter(c => waveOf(c.name)).map(c => c.id)
      )
      const p = waveProgress(
        range.waves,
        live,
        health,
        offset,
        waveTiming(listId)
      )
      if (p.blocked) throw new DraftProblemError([p.blocked])
      if (p.wait) throw new DraftProblemError([p.wait])
      if (p.next !== range.from)
        throw new DraftProblemError([
          p.next == null
            ? 'every wave of this issue has gone out or is scheduled'
            : `waves go in order: wave ${p.next} is next, not wave ${range.from}`,
        ])
      const holds = holdsAt(p, new Date())
      if (holds.length > 0) {
        const reason = (opts.override ?? '').replace(/\s+/g, ' ').trim()
        if (reason.length < OVERRIDE_MIN_CHARS)
          throw new NeedsOverrideError(holds)
        override = reason.slice(0, 500)
        console.warn(
          `[newsletter] ${approver} is sending ${wavesLabel(range.from, range.waves)} of “${baseName}” on list ${listId} although ${holds.join('; ')}. Reason given: ${override}`
        )
      }
      startFrom = p.startFrom
    }
    const older = olderIssueBlocks(
      campaign.name,
      otherDrafts.filter((_, i) => otherLists[i].includes(listId))
    )
    if (older.length > 0) throw new DraftProblemError(older)

    // The email as it stands now, last of all: the send is made from the
    // message as it is at the create, and a card edit from another tab (or a
    // rebuild) may have landed since the checks and ticks above were made on
    // it. (Edits also wait while this approval holds the lock; this catches
    // one that was already on its way.)
    if (!sameEmail(await message(messageId), msg))
      throw new DraftProblemError([
        'the email changed while it was being approved (a card edit in another tab, or a rebuild) – look at it again, then approve',
      ])

    const listName = names.get(listId) ?? null
    // A subject line A/B test: its two halves, made from the email as it is
    // now. Messages alone send nothing, so a failure here still releases
    // the lock.
    const sendMessages =
      ab != null && ab !== 'malformed'
        ? await makeAbHalves(msg, listId, ab)
        : [messageId]
    // From here on a send may exist even when an answer says it doesn't:
    // the lock stays (unless every campaign made is known to be deleted
    // again), and every unclear error tells the approver not to press again.
    createAsked = true
    if (!range) {
      const sendAt = new Date(Date.now() + sendDelayMinutes(listId) * 60_000)
      return await createAndConfirm({
        draftId,
        listId,
        messageIds: sendMessages,
        baseName,
        sdate: formatLocal(sendAt, offset),
        active,
        facts: {
          name: campaign.name,
          listId,
          listName,
          wave: null,
          waves: null,
          expected: active,
          approver,
          sendAt: sendAt.toISOString(),
          override: null,
        },
      })
    }
    return await createWaves({
      draftId,
      listId,
      messageId,
      baseName,
      range,
      segments: waveSegs,
      counts,
      startFrom,
      offset,
      active,
      approver,
      listName,
      override,
      startedAt,
    })
  } catch (err) {
    // Nothing exists: refused before the create, or every campaign made is
    // known to be deleted again after ActiveCampaign failed to answer.
    if (!createAsked || (err instanceof SendDeletedError && err.retryNow)) {
      await releaseApproveLock(lockKey).catch(e =>
        console.error(
          `[newsletter] releasing the approval lock for draft ${draftId} failed: ${e instanceof Error ? e.message : String(e)}`
        )
      )
    }
    throw err
  } finally {
    if (createAsked) forgetSharedCampaigns([draftId])
  }
}

/** A subject line A/B test's two halves as new messages on the list, made
 *  from the draft's message as it is now (newsletter-ab.ts), each stamped
 *  and read back like a card edit. Returns [subject half, preview half].
 *  Messages alone send nothing: on any failure the ones made are deleted
 *  again and the approval is refused, so it can be pressed again. */
async function makeAbHalves(
  msg: RawMessage,
  listId: string,
  test: AbTest
): Promise<string[]> {
  const halves = abVariants(
    {
      subject: msg.subject,
      html: (msg.html ?? '').replace(MARKER_RE, ''),
      text: msg.text ?? '',
    },
    test
  )
  if (typeof halves === 'string') throw new DraftProblemError([halves])
  const made: string[] = []
  try {
    for (const half of [halves.subject, halves.preview]) {
      const html =
        `<!--aisafety-issue:${contentDigest(half.html)}-->` + half.html
      const out = await v1('message_add', {
        format: 'html',
        subject: half.subject,
        fromemail: msg.fromemail,
        fromname: msg.fromname,
        reply2: msg.reply2 || msg.fromemail,
        priority: 3,
        charset: 'utf-8',
        encoding: 'quoted-printable',
        htmlconstructor: 'editor',
        html,
        textconstructor: 'editor',
        text: half.text,
        [`p[${listId}]`]: listId,
      })
      const id = acId(String(out.id))
      made.push(id)
      const stored = await message(id)
      const m = MARKER_RE.exec(stored.html ?? '')
      if (
        !m ||
        m[1] !== contentDigest(stored.html ?? '') ||
        stored.subject !== half.subject ||
        (stored.text ?? '') !== half.text
      )
        throw new Error(`message ${id} didn’t read back as it was written`)
    }
    return made
  } catch (err) {
    const why = err instanceof Error ? err.message : String(err)
    console.error(`[newsletter] making the A/B test's halves failed: ${why}`)
    for (const id of made) {
      await v1('message_delete', { id }).catch(e =>
        console.error(
          `[newsletter] deleting A/B half message ${id} failed: ${e instanceof Error ? e.message : String(e)}`
        )
      )
    }
    throw new DraftProblemError([
      `the A/B test’s two halves couldn’t be made in ActiveCampaign (${why.slice(0, 160)}) – nothing was sent; try again in a minute`,
    ])
  }
}

/** Why a new A/B test campaign isn't the even split of its two halves, or
 *  null when it is. */
async function splitProblem(
  campaignId: string,
  live: RawCampaign,
  messageIds: string[]
): Promise<string | null> {
  const c = live as RawCampaign & {
    type?: string | null
    split_type?: string | null
    split_content?: string | number | null
  }
  if (c.type !== 'split') return `it came back as type ${String(c.type)}`
  if (c.split_type !== 'even')
    return `its split came back as ${String(c.split_type)}, not even`
  if (String(c.split_content ?? '') !== '1')
    return 'it would have sent the first half’s content to everyone'
  try {
    const stored = await campaignMessageIds(campaignId)
    const want = [...messageIds].sort().join(',')
    if ([...stored].sort().join(',') !== want)
      return `its messages came back as ${stored.join(', ') || 'none'}, not ${messageIds.join(', ')}`
  } catch (err) {
    return `its messages couldn’t be read back (${err instanceof Error ? err.message.slice(0, 120) : String(err)})`
  }
  return null
}

/** campaign_create for one send — the whole list, or one wave (`segmentId`)
 *  — then the read back of what ActiveCampaign stored: link tracking off, a
 *  wave's segment kept, a status that sends. Throws a SendDeletedError when
 *  it came back wrong (or, for a wave, unreadable) and was deleted at once,
 *  and a MaybeScheduledError for anything else after the create: it may
 *  exist. */
async function createVerified(a: {
  draftId: string
  listId: string
  /** One message, or a subject line A/B test's two halves (an even split). */
  messageIds: string[]
  sdate: string
  /** The wave's saved segment; null for the whole list. */
  segmentId: string | null
  facts: ApprovalFacts
}): Promise<{ newId: string; live: RawCampaign }> {
  const { facts } = a
  let newId: string | null = null
  try {
    const split = a.messageIds.length === 2
    const created = await v1answer('campaign_create', {
      type: split ? 'split' : 'single',
      name: facts.name,
      status: 1,
      public: 0,
      // Off (28 Sept 2026): ActiveCampaign's click tracker
      // (alignment23684.emlnk9.com) dropped about half the connections after
      // ~5 s from 8 test locations, so readers got "This site can't be
      // reached". Links go straight to their pages. Same flag in ac.py.
      tracklinks: 'none',
      // Off: ActiveCampaign's Google Analytics link tracking would append its
      // own utm_source/medium/content/campaign after the ones the renderer has
      // already put on every aisafety.com link (issue #20, 16 Sept 2026: two
      // utm_source values on one URL). Same flag in ac.py.
      tracklinksanalytics: 0,
      // A wave: the saved segment's id. AC keeps it as a hidden numeric
      // segment row that points at it (test sweep, 29 Sept 2026); read back
      // below, since without it the send would reach the whole list.
      ...(a.segmentId ? { segmentid: a.segmentId } : {}),
      sdate: a.sdate,
      [`p[${a.listId}]`]: a.listId,
      // A/B test: each half to an even, random half of the list, its own
      // content too (split_content 1: the preview lines differ), no winner.
      // Probed on test list 5, 24 Nov 2026.
      ...(split
        ? {
            split_type: 'even',
            split_content: 1,
            [`m[${a.messageIds[0]}]`]: 50,
            [`m[${a.messageIds[1]}]`]: 50,
          }
        : { [`m[${a.messageIds[0]}]`]: 100 }),
    })
    if (Number(created.result_code) !== 1) {
      throw new Error(
        `ActiveCampaign answered campaign_create with: ${String(created.result_message ?? 'no reason given').slice(0, 200)}`
      )
    }
    newId = acId(String(created.id))
    let live: RawCampaign
    try {
      const read = (await v3<{ campaign?: RawCampaign }>(`campaigns/${newId}`))
        .campaign
      if (!read) throw new Error('no campaign in the answer')
      live = read
    } catch (err) {
      // Unread, nobody knows whether ActiveCampaign kept the wave: a wave is
      // never left to go out, maybe to the whole list, unchecked.
      if (a.segmentId) {
        console.error(
          `[newsletter] reading back campaign ${newId} failed: ${err instanceof Error ? err.message : String(err)}`
        )
        await deleteBadSend(newId, 'unread', 'it couldn’t be read back', facts)
      }
      throw err
    }

    // Read back what AC stored, inside the minutes before it goes out: its
    // click tracker must be off (readers' clicks would go through the one
    // that dropped half the connections), and a wave must still be one.
    if (
      live.tracklinks !== 'none' ||
      String(live.tracklinksanalytics ?? '') !== '0'
    ) {
      await deleteBadSend(
        newId,
        'tracking',
        `link tracking came back as ${String(live.tracklinks)}/${String(live.tracklinksanalytics)}`,
        facts
      )
    }
    if (a.segmentId) {
      const wrong = await segmentProblem(live.segmentid, a.segmentId)
      if (wrong) await deleteBadSend(newId, 'wave', wrong, facts)
    }
    if (split) {
      const wrong = await splitProblem(newId, live, a.messageIds)
      if (wrong) await deleteBadSend(newId, 'split', wrong, facts)
    }
    // '7' = ActiveCampaign holds the send for its compliance review. The
    // campaign exists and will go out once they approve it, so this counts as
    // scheduled.
    if (live.status !== '1' && live.status !== '2' && live.status !== '7') {
      throw new Error(
        `the new campaign ${newId} has status ${statusLabel(live.status)} – check the ActiveCampaign dashboard`
      )
    }
    return { newId, live }
  } catch (err) {
    if (err instanceof MaybeScheduledError || err instanceof SendDeletedError)
      throw err
    const reason = err instanceof Error ? err.message : String(err)
    console.error(
      `[newsletter] approval of draft ${a.draftId} by ${facts.approver} failed after campaign_create for “${facts.name}”${newId ? ` (campaign ${newId})` : ''}: ${reason}`
    )
    throw new MaybeScheduledError(
      `It may have been scheduled anyway${newId ? ` (campaign ${newId}${facts.wave != null ? `, wave ${facts.wave}` : ''})` : facts.wave != null ? ` (wave ${facts.wave})` : ''}: something went wrong after ActiveCampaign was asked to schedule it. Don’t press Approve again – check Recent sends, which updates by itself.`,
      newId,
      facts
    )
  }
}

/** A whole-list send: the create, then the draft shell deleted, the send
 *  time noted and the approval recorded. Every failure here is a
 *  MaybeScheduledError unless the new campaign is known to be gone. */
async function createAndConfirm(a: {
  draftId: string
  listId: string
  messageIds: string[]
  baseName: string
  sdate: string
  active: number | null
  facts: ApprovalFacts
}): Promise<ScheduledSend> {
  const { facts } = a
  const { newId, live } = await createVerified({
    draftId: a.draftId,
    listId: a.listId,
    messageIds: a.messageIds,
    sdate: a.sdate,
    segmentId: null,
    facts,
  })
  try {
    // The campaign exists and will go out (or is held for ActiveCampaign's
    // review, and goes once they approve it): the draft shell must go, or it
    // could be approved a second time.
    const held = live.status === '7'
    const notes: string[] = []
    // The message now belongs to the sending campaign; the draft shell is
    // noise (and harmless if it stays: the page shows it as already sent).
    try {
      await v1('campaign_delete', { id: a.draftId })
    } catch (err) {
      console.error(
        `[newsletter] deleting draft ${a.draftId} after approval failed: ${err instanceof Error ? err.message : String(err)}`
      )
      notes.push(
        `The draft (campaign ${a.draftId}) couldn’t be deleted; it now shows as already sent.`
      )
    }
    // Only a real send ends the hold on test copies' clicks: a practice send
    // to a test list mustn't (newsletter-clicks.ts).
    if (isRealList(a.listId))
      notes.push(...(await noteFirstSend(a.baseName, facts.sendAt, newId)))
    if (isRealList(a.listId)) {
      const note = await recordFor(newId, a.listId, a.baseName, facts, null)
      if (note) notes.push(note)
    }
    console.info(
      `[newsletter] draft ${a.draftId} approved by ${facts.approver} → campaign ${newId} “${facts.name}”${a.messageIds.length === 2 ? ' (subject line A/B test, two halves)' : ''} (${facts.expected ?? '?'} contacts) ${held ? 'held for ActiveCampaign review' : 'scheduled'} for ${live.sdate ?? a.sdate} on list ${a.listId}`
    )
    return {
      ...facts,
      campaignId: newId,
      held,
      draftId: a.draftId,
      sdate: live.sdate ?? a.sdate,
      activeContacts: a.active,
      segmentId: null,
      draftKept: false,
      sendingNow: live.status === '2',
      scheduled: [],
      notes,
    }
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err)
    console.error(
      `[newsletter] approval of draft ${a.draftId} by ${facts.approver} failed after campaign_create (campaign ${newId}): ${reason}`
    )
    throw new MaybeScheduledError(
      `It may have been scheduled anyway (campaign ${newId}): something went wrong after ActiveCampaign was asked to schedule it. Don’t press Approve again – check Recent sends, which updates by itself.`,
      newId,
      facts
    )
  }
}

/** Clicks on a test copy of the issue count from its first send on
 *  (newsletter-clicks.ts); a later approval doesn't move that time. A
 *  failure is a note: the send itself is fine. */
async function noteFirstSend(
  baseName: string,
  sendAt: string,
  campaignId: string
): Promise<string[]> {
  try {
    await noteSendTime(baseName, Date.parse(sendAt))
    return []
  } catch (err) {
    console.error(
      `[newsletter] recording the send time of campaign ${campaignId} failed: ${err instanceof Error ? err.message : String(err)}`
    )
    return [
      'The send time couldn’t be recorded, so if a test copy of this issue was sent, readers’ clicks may not be counted for up to 30 days.',
    ]
  }
}

/** Record a real-list approval for the send watcher; a note when that
 *  fails (the send itself is fine, but the watcher may flag it). */
async function recordFor(
  campaignId: string,
  listId: string,
  baseName: string,
  facts: ApprovalFacts,
  segmentId: string | null
): Promise<string | null> {
  try {
    await recordApproval({
      campaignId,
      listId,
      name: facts.name,
      baseName,
      wave: facts.wave,
      waves: facts.waves,
      segmentId,
      expected: facts.expected,
      approvedAt: new Date().toISOString(),
      approver: facts.approver,
      ...(facts.override ? { override: facts.override } : {}),
    })
    return null
  } catch (err) {
    console.error(
      `[newsletter] recording approval of campaign ${campaignId} failed: ${err instanceof Error ? err.message : String(err)}`
    )
    return facts.wave == null
      ? 'The approval couldn’t be recorded for the send watcher, so it may flag this send as not approved here.'
      : `The approval of wave ${facts.wave} couldn’t be recorded for the send watcher, so it may flag that wave as not approved here, and it can’t tell whether a typed reason covered it.`
  }
}

/** One campaign an approval of waves has made, checked and recorded. */
interface MadeWave {
  slot: WaveSlot
  facts: ApprovalFacts
  segmentId: string
  newId: string
  live: RawCampaign
}

/** Approve once: make the campaign of every wave from `range.from` to the
 *  last, timed by waveSchedule, each exactly as one wave was made before
 *  (createVerified: same name, segment read back, tracking off, status 1)
 *  and recorded for the send watcher as soon as it exists. The soonest is
 *  made last, so every campaign made before it is a day or more away (ten
 *  minutes on a test list) and can be deleted again well before it would
 *  start. All or nothing: when one fails, or ActiveCampaign is too slow to
 *  finish in time, every campaign made so far is deleted again (takeBack)
 *  and the error says what is left, if anything. The draft stays. */
async function createWaves(a: {
  draftId: string
  listId: string
  messageId: string
  baseName: string
  range: WaveRange
  segments: WaveSegment[]
  counts: Array<number | null>
  startFrom: number | null
  offset: string
  active: number | null
  approver: string
  listName: string | null
  override: string | null
  startedAt: number
}): Promise<ScheduledSend> {
  const { range } = a
  const t = waveTiming(a.listId)
  const plan = waveSchedule({
    from: range.from,
    waves: range.waves,
    now: Date.now(),
    notBefore: a.startFrom,
    delayMs: t.delayMs,
    spacingMs: t.spacingMs,
  })
  const made: MadeWave[] = []
  const notes: string[] = []
  // Any failure in here, whatever it is, takes back what was made.
  try {
    for (const planned of [...plan].reverse()) {
      if (Date.now() - a.startedAt > PRESS_CREATE_BY_MS)
        throw new TooSlowError(
          `ActiveCampaign answered too slowly to schedule ${wavesLabel(range.from, range.waves)} in one go, so the approval stopped before wave ${planned.wave} and nothing goes out. Try again in a few minutes.`
        )
      // The first wave goes out its delay after its own create at the
      // soonest: the later ones were made before it.
      const slot =
        planned.wave === range.from
          ? {
              ...planned,
              startsAt: Math.max(planned.startsAt, Date.now() + t.delayMs),
            }
          : planned
      const segment = a.segments.find(s => s.wave === slot.wave)
      if (!segment) throw new Error(`wave ${slot.wave} has no segment`)
      const facts: ApprovalFacts = {
        name: waveCampaignName(a.baseName, slot.wave, range.waves),
        listId: a.listId,
        listName: a.listName,
        wave: slot.wave,
        waves: range.waves,
        expected: a.counts[slot.wave - 1] ?? null,
        approver: a.approver,
        sendAt: new Date(slot.startsAt).toISOString(),
        // The holds were on the first wave; the later ones wait for their
        // own verdicts.
        override: slot.wave === range.from ? a.override : null,
      }
      const one = await createVerified({
        draftId: a.draftId,
        listId: a.listId,
        messageIds: [a.messageId],
        sdate: formatLocal(new Date(slot.startsAt), a.offset),
        segmentId: segment.segmentId,
        facts,
      })
      made.push({ slot, facts, segmentId: segment.segmentId, ...one })
      // Recorded as soon as it exists: the watcher calls a campaign with no
      // record "not sent through the approval page" after three minutes.
      if (isRealList(a.listId)) {
        const note = await recordFor(
          one.newId,
          a.listId,
          a.baseName,
          facts,
          segment.segmentId
        )
        if (note) notes.push(note)
      }
    }
  } catch (err) {
    throw await takeBack(made, a, err)
  }
  // Every wave is made and checked: nothing below is taken back, and
  // anything going wrong here is said as "may have been scheduled".
  try {
    const soonest = [...made].reverse()
    const first = soonest[0]
    if (isRealList(a.listId))
      notes.push(
        ...(await noteFirstSend(a.baseName, first.facts.sendAt, first.newId))
      )
    const scheduled: ScheduledWave[] = soonest.map(m => ({
      wave: m.slot.wave,
      waves: range.waves,
      campaignId: m.newId,
      name: m.facts.name,
      segmentId: m.segmentId,
      expected: m.facts.expected,
      sendAt: m.facts.sendAt,
      sdate: m.live.sdate ?? formatLocal(new Date(m.slot.startsAt), a.offset),
      held: m.live.status === '7',
      sendingNow: m.live.status === '2',
    }))
    console.info(
      `[newsletter] draft ${a.draftId} approved by ${a.approver} → ${wavesLabel(range.from, range.waves)} of “${a.baseName}” on list ${a.listId}: ${scheduled
        .map(
          s =>
            `wave ${s.wave} campaign ${s.campaignId} (${s.expected ?? '?'} contacts) ${s.held ? 'held for ActiveCampaign review' : 'scheduled'} for ${s.sdate}`
        )
        .join('; ')}; draft kept until the last wave has gone`
    )
    return {
      ...first.facts,
      campaignId: first.newId,
      held: first.live.status === '7',
      draftId: a.draftId,
      sdate: scheduled[0].sdate,
      activeContacts: a.active,
      segmentId: first.segmentId,
      draftKept: true,
      sendingNow: first.live.status === '2',
      scheduled,
      notes,
    }
  } catch (err) {
    console.error(
      `[newsletter] approval of draft ${a.draftId}: every wave was made, then: ${err instanceof Error ? err.message : String(err)}`
    )
    throw new MaybeScheduledError(
      `${capitalize(wavesLabel(range.from, range.waves))} may have been scheduled: something went wrong after ActiveCampaign was asked to schedule them. Don’t press Approve again – check the issue and Recent sends, which update by themselves.`,
      made[made.length - 1]?.newId ?? null,
      made[made.length - 1]?.facts ?? null
    )
  }
}

/** An approval of waves failed part-way (`cause`): delete again every
 *  campaign it made — none has started, the soonest is made last — through
 *  the same path as the page's Cancel, and return the error to throw. When
 *  every one is known to be gone, `cause` itself with that added (a
 *  SendDeletedError keeps its class, so its lock rule; nothing goes out).
 *  When one may still be there, a MaybeScheduledError that names it. */
async function takeBack(
  made: MadeWave[],
  a: { draftId: string; range: WaveRange; baseName: string },
  cause: unknown
): Promise<Error> {
  const left: Array<{ wave: number; id: string; startsAt: number }> = []
  for (const m of made) {
    const r = await deleteUnstarted(m.newId, ['1', '7'])
    if (r.kind !== 'gone')
      left.push({ wave: m.slot.wave, id: m.newId, startsAt: m.slot.startsAt })
  }
  forgetSharedCampaigns(made.map(m => m.newId))
  const taken = made
    .map(m => m.slot.wave)
    .filter(w => !left.some(l => l.wave === w))
  const what = wavesLabel(a.range.from, a.range.waves)
  console.error(
    `[newsletter] approval of ${what} of “${a.baseName}” (draft ${a.draftId}) failed part-way: ${cause instanceof Error ? cause.message : String(cause)}; ${
      made.length === 0
        ? 'nothing had been made yet'
        : `took back ${taken.length ? waveList(taken) : 'nothing'}${left.length ? `, NOT ${left.map(l => `wave ${l.wave} (campaign ${l.id})`).join(', ')}` : ''}`
    }`
  )
  const tookBack = taken.length
    ? ` ${capitalize(waveList(taken))}, which this approval had already scheduled, ${taken.length === 1 ? 'was' : 'were'} canceled again.`
    : ''
  if (left.length === 0) {
    if (cause instanceof SendDeletedError) {
      const Same = cause.constructor as new (detail: string) => SendDeletedError
      return new Same(`${cause.detail}${tookBack}`)
    }
    if (cause instanceof MaybeScheduledError)
      return new MaybeScheduledError(
        `${cause.detail}${tookBack}`,
        cause.campaignId,
        cause.facts
      )
    return new MaybeScheduledError(
      `Something went wrong while approving ${what}, so the approval stopped.${tookBack} Don’t press Approve again – check Recent sends, which updates by itself.`,
      null,
      made[0]?.facts ?? null
    )
  }
  const soonest = left.reduce((x, y) => (y.startsAt < x.startsAt ? y : x))
  const stillThere = `${capitalize(waveList(left.map(l => l.wave)))} (campaign${left.length === 1 ? '' : 's'} ${left.map(l => l.id).join(', ')}) couldn’t be canceled again, so ${left.length === 1 ? 'it is' : 'they are'} still scheduled: cancel ${left.length === 1 ? 'it' : 'them'} on the newsletter page (or in ActiveCampaign) before ${formatUtc(new Date(soonest.startsAt))}.`
  const why =
    cause instanceof SendDeletedError || cause instanceof MaybeScheduledError
      ? cause.detail
      : `Something went wrong while approving ${what}.`
  const facts =
    cause instanceof MaybeScheduledError && cause.facts
      ? cause.facts
      : (made.find(m => m.newId === soonest.id)?.facts ?? null)
  return new MaybeScheduledError(
    `The approval of ${what} stopped part-way. ${why}${tookBack} ${stillThere}${
      cause instanceof MaybeScheduledError
        ? ''
        : ' Don’t press Approve again until then.'
    }`,
    soonest.id,
    facts
  )
}

/** Why the campaign AC stored isn't the wave that was asked for, or null.
 *  AC answers with the id of the hidden segment row it made for the saved
 *  segment; that row names the saved segment in `segmentid_v2`. A missing
 *  or zero segmentid means the whole list. */
async function segmentProblem(
  stored: string | null | undefined,
  wanted: string
): Promise<string | null> {
  const s = String(stored ?? '').trim()
  if (s === '' || s === '0') return 'it came back with no segment'
  if (s.toLowerCase() === wanted.toLowerCase()) return null
  if (!/^\d{1,12}$/.test(s))
    return `it came back with segment ${s.slice(0, 40)}`
  try {
    const row = await v3<{ segment?: { segmentid_v2?: string | null } }>(
      `segments/${acId(s)}`
    )
    const v2 = String(row.segment?.segmentid_v2 ?? '')
    return v2.toLowerCase() === wanted.toLowerCase()
      ? null
      : `its segment ${s} points at ${v2 || 'nothing'}, not the wave`
  } catch (err) {
    return `its segment ${s} couldn’t be checked (${err instanceof Error ? err.message.slice(0, 120) : String(err)})`
  }
}

/** Delete a send that came back wrong (or, for a wave, couldn't be read
 *  back at all: 'unread'), inside the minutes before it goes out. Throws a
 *  SendDeletedError when it is gone, and a MaybeScheduledError when it
 *  couldn't be deleted. */
async function deleteBadSend(
  campaignId: string,
  kind: 'tracking' | 'wave' | 'unread' | 'split',
  why: string,
  facts: ApprovalFacts
): Promise<never> {
  let gone = false
  try {
    const out = await v3delete(`campaigns/${acId(campaignId)}/delete`)
    gone = Number(out.succeeded) === 1
  } catch (err) {
    console.error(
      `[newsletter] deleting campaign ${campaignId} (${why}) failed: ${err instanceof Error ? err.message : String(err)}`
    )
  }
  console.error(
    `[newsletter] campaign ${campaignId}: ${why}; ${gone ? 'deleted' : 'NOT deleted'}`
  )
  if (!gone) {
    throw new MaybeScheduledError(
      kind === 'unread'
        ? `ActiveCampaign created campaign ${campaignId} for wave ${facts.wave}, but ${why}, so nobody knows whether it kept the wave, and it couldn’t be deleted either. Cancel it under Recent sends (or delete it in ActiveCampaign: Campaigns → ${campaignId}) before it sends, then approve again.`
        : `ActiveCampaign created campaign ${campaignId} wrongly (${kind === 'wave' ? `the wave: ${why}, so it would go to the whole list` : why}), and it couldn’t be deleted. Delete it in ActiveCampaign now (Campaigns → ${campaignId}), before it sends.`,
      campaignId,
      facts
    )
  }
  if (kind === 'unread')
    throw new ReadBackDeletedError(
      `ActiveCampaign created campaign ${campaignId} for wave ${facts.wave}, but it couldn’t be read back to check it kept the wave, so it was deleted at once. Nothing was sent, and the draft is still here: approve again in a minute.`
    )
  if (kind === 'split')
    throw new SplitDroppedError(
      `ActiveCampaign didn’t keep the A/B test’s two halves on the new campaign ${campaignId} (${why}). It was deleted at once: nothing was sent, and the draft is still here. Tell Claude before trying again.`
    )
  if (kind === 'tracking')
    throw new LinkTrackingError(
      `ActiveCampaign turned its link tracking on for the new campaign ${campaignId}, so it was deleted at once. Nothing was sent. Tell Claude before trying again.`
    )
  throw new WaveDroppedError(
    `ActiveCampaign didn’t keep the wave on the new campaign ${campaignId} (${why}), so it would have gone to the whole list. It was deleted at once: nothing was sent, and the draft is still here. Tell Claude before trying again.`
  )
}

/* ─── The owner hears when a real-list approval may have gone out ─────── */

/** Where the notice sends the owner (real lists are only ever approved on
 *  the production site). */
const ADMIN_PAGE_URL = 'https://aisafety.com/admin/newsletter'

/** Email the team (Bryce and Rob, who may both press Approve since
 *  10 December 2026) about a real-list approval, or one that may have gone
 *  out despite an error (`maybe`). The route sends only the `maybe` kind
 *  since 2 Oct 2026 (Bryce: no email for an ordinary approval). The admin
 *  mail script only ever delivers "team" mail to the team's work addresses,
 *  with the owner's Gmail on Bcc.
 *  Best effort and never throws: the route runs it after answering, so the
 *  approval never waits on it. */
export async function notifyApproval(
  f: ApprovalFacts & { campaignId: string | null; held?: boolean },
  maybe = false
): Promise<boolean> {
  if (!isRealList(f.listId)) return false
  const mail = newsletterApprovalMail({
    ...f,
    held: f.held ?? false,
    maybe,
    adminUrl: ADMIN_PAGE_URL,
  })
  return sendAdminMail('team', '', mail)
}

/* ─── Stop: cancel, pause, stop, resume ───────────────────────────────────
   From Recent sends, by an approver with a fresh session (the route checks
   both). ActiveCampaign allows: a scheduled (1) or held (7) campaign can
   only be deleted; pause only while sending (2); stop from sending or
   paused (2/3), for good; resume only from paused (3). Its answers are 200
   with `succeeded` 0/1, so every action is read back. */

const STOP_LOCK_PREFIX = 'aisafety:newsletter:stop-lock:'
/** One action per campaign at a time: a double press gets a clear "wait". */
const STOP_LOCK_SECONDS = 60
const localStopLocks = new Map<string, number>()

/** The action doesn't fit the campaign as it is now (it already finished,
 *  was canceled, isn't a newsletter send…). Nothing was changed. */
export class StopRefusedError extends Error {
  readonly detail: string
  constructor(detail: string) {
    super(detail)
    this.detail = detail
  }
}

/** Another press on the same campaign is still being carried out. */
export class StopLockedError extends Error {
  readonly detail: string
  constructor(campaignId: string) {
    const detail = `Another stop or pause of campaign ${campaignId} is being carried out right now. Wait for Recent sends to update (it does by itself) before pressing again.`
    super(detail)
    this.detail = detail
  }
}

/** ActiveCampaign was asked, and either refused or the result can't be
 *  confirmed. `uncertain` = no clear answer came back: it may have worked. */
export class StopFailedError extends Error {
  readonly detail: string
  readonly uncertain: boolean
  constructor(detail: string, uncertain: boolean) {
    super(detail)
    this.detail = detail
    this.uncertain = uncertain
  }
}

export interface StopResult {
  campaignId: string
  name: string
  action: StopAction
  /** Its status now ('deleted' once canceled). */
  status: string
  by: string
  /** After a cancel: whether the draft is still there to approve it (or its
   *  waves) again; null if that couldn't be read. */
  draftWaiting: boolean | null
  /** After canceling a wave: the later waves of the issue that hadn't
   *  started, canceled with it (waves go in order), soonest first. */
  alsoCanceled: Array<{ campaignId: string; wave: number }>
  /** Later waves that may still go out — not canceled, or not readable —
   *  and what to do; null when there are none. */
  laterProblem: string | null
}

const ACTION_WORDS: Record<StopAction, { done: string; want: string[] }> = {
  cancel: { done: 'canceled', want: [] },
  pause: { done: 'paused', want: ['3'] },
  stop: { done: 'stopped', want: ['4'] },
  resume: { done: 'resumed', want: ['2', '1', '5'] },
}

/** SET NX on Upstash when it's there; this process otherwise. A stop never
 *  waits on Upstash: if it fails, the in-process lock is used instead. */
async function claimStopLock(key: string): Promise<boolean> {
  const redis = kv()
  if (redis) {
    try {
      return (
        (await redis.set(key, new Date().toISOString(), {
          nx: true,
          ex: STOP_LOCK_SECONDS,
        })) === 'OK'
      )
    } catch (err) {
      console.warn(
        `[newsletter] the stop lock couldn’t use Upstash (${err instanceof Error ? err.message : String(err)}); locking in this process only`
      )
    }
  }
  const now = Date.now()
  const until = localStopLocks.get(key)
  if (until != null && until > now) return false
  localStopLocks.set(key, now + STOP_LOCK_SECONDS * 1000)
  return true
}

async function releaseStopLock(key: string): Promise<void> {
  localStopLocks.delete(key)
  const redis = kv()
  if (redis)
    await redis
      .del(key)
      .catch(err =>
        console.warn(
          `[newsletter] releasing the stop lock failed: ${err instanceof Error ? err.message : String(err)}`
        )
      )
}

/** Cancel, pause, stop or resume one send, after checking it is a
 *  newsletter send in a state that allows it (stopActionsFor). Resuming a
 *  real list's send is for production only, like approving; the others work
 *  from any copy, since they only ever send less. */
export async function stopSend(
  campaignId: string,
  action: StopAction,
  opts: { by: string }
): Promise<StopResult> {
  const id = acId(campaignId)
  const by = opts.by.trim() || 'an unnamed approver'
  const lockKey = `${STOP_LOCK_PREFIX}${id}`
  if (!(await claimStopLock(lockKey))) throw new StopLockedError(id)
  try {
    const gone = (err: Error) => {
      if (/: 404 /.test(err.message)) return null
      throw err
    }
    const readCampaign = () =>
      v3<{ campaign?: RawCampaign }>(`campaigns/${id}`)
        .then(d => d.campaign ?? null)
        .catch(gone)
    const [before, listIds] = await Promise.all([
      readCampaign(),
      campaignListIds(id).catch(gone),
    ])
    if (!before || !listIds)
      throw new StopRefusedError(
        `Campaign ${id} isn’t in ActiveCampaign any more – it may have been canceled already.`
      )
    const allowed = stopActionsFor(before.status, listIds)
    if (!allowed.includes(action)) {
      throw new StopRefusedError(
        allowed.length === 0
          ? `Campaign ${id} can’t be ${ACTION_WORDS[action].done} from here: it is ${statusLabel(before.status)}${listIds.length === 1 && STOPPABLE_LISTS.has(listIds[0]) ? '' : ' and not a newsletter send'}.`
          : `Campaign ${id} is ${statusLabel(before.status)} now, so it can only be ${allowed.map(a => ACTION_WORDS[a].done).join(' or ')} – Recent sends will show the change in a moment.`
      )
    }
    if (action === 'resume') {
      const refusal = listRefusal(listIds[0])
      if (refusal) throw new StopRefusedError(refusal)
    }

    // The call, then what ActiveCampaign has now. No answer means it may or
    // may not have happened.
    let after: RawCampaign | null
    if (action === 'cancel') {
      const r = await deleteUnstarted(id, ['1', '7'])
      if (r.kind === 'unclear') {
        console.error(
          `[newsletter] cancel of campaign ${id} by ${by}: ${r.step === 'delete' ? 'no clear answer' : 'no read back'}: ${r.error}`
        )
        throw new StopFailedError(
          r.step === 'delete'
            ? `No clear answer from ActiveCampaign, so campaign ${id} may or may not have been canceled. Recent sends updates by itself; if it is still going, press again or do it in ActiveCampaign (Campaigns → ${id}).`
            : `ActiveCampaign ${r.accepted ? 'accepted' : 'refused'} the cancel, but campaign ${id} couldn’t be read back. Recent sends updates by itself: check it there.`,
          true
        )
      }
      after = r.kind === 'gone' ? null : { ...before, status: r.status }
    } else {
      let ok: boolean
      try {
        const answer = await v3put<Record<string, unknown>>(
          `campaigns/${id}/${action}`,
          {}
        )
        ok = Number(answer.succeeded) === 1
      } catch (err) {
        console.error(
          `[newsletter] ${action} of campaign ${id} by ${by}: no clear answer: ${err instanceof Error ? err.message : String(err)}`
        )
        throw new StopFailedError(
          `No clear answer from ActiveCampaign, so campaign ${id} may or may not have been ${ACTION_WORDS[action].done}. Recent sends updates by itself; if it is still going, press again or do it in ActiveCampaign (Campaigns → ${id}).`,
          true
        )
      }
      try {
        after = await readCampaign()
      } catch (err) {
        console.error(
          `[newsletter] reading campaign ${id} after ${action} failed: ${err instanceof Error ? err.message : String(err)}`
        )
        throw new StopFailedError(
          `ActiveCampaign ${ok ? 'accepted' : 'refused'} the ${action}, but campaign ${id} couldn’t be read back. Recent sends updates by itself: check it there.`,
          true
        )
      }
    }
    const done =
      action === 'cancel'
        ? after == null
        : after != null && ACTION_WORDS[action].want.includes(after.status)
    console.info(
      `[newsletter] campaign ${id} “${before.name}” ${action} by ${by}: ${statusLabel(before.status)} → ${after ? statusLabel(after.status) : 'deleted'}${done ? '' : ' (NOT done)'}`
    )
    if (!done) {
      throw new StopFailedError(
        after == null
          ? `Campaign ${id} is gone from ActiveCampaign, so it can’t be ${ACTION_WORDS[action].done}.`
          : `ActiveCampaign didn’t ${action} campaign ${id}: it is ${statusLabel(after.status)} now.${
              action === 'cancel' && after.status === '2'
                ? ' It started sending first – press Pause, then Stop.'
                : ' Try the button Recent sends shows now, or do it in ActiveCampaign.'
            }`,
        false
      )
    }

    // A canceled wave takes the later ones of its issue with it: they can't
    // go out of order. Then the issue's approval may be pressed again
    // straight away (its lock would otherwise hold for 15 minutes).
    let draftWaiting: boolean | null = null
    let later: Awaited<ReturnType<typeof cancelLaterWaves>> = {
      alsoCanceled: [],
      laterProblem: null,
    }
    if (action === 'cancel') {
      const baseName = baseIssueName(before.name)
      const w = waveOf(before.name)
      if (w) later = await cancelLaterWaves(baseName, w.wave, listIds[0], by)
      await releaseApproveLock(approveLockKey(listIds[0], baseName)).catch(
        err =>
          console.warn(
            `[newsletter] releasing the approval lock after canceling ${id} failed: ${err instanceof Error ? err.message : String(err)}`
          )
      )
      draftWaiting = await draftStillWaiting(baseName, listIds[0])
    }
    return {
      campaignId: id,
      name: before.name,
      action,
      status: after ? statusLabel(after.status) : 'deleted',
      by,
      draftWaiting,
      ...later,
    }
  } finally {
    forgetSharedCampaigns([id])
    await releaseStopLock(lockKey)
  }
}

/** What deleting a campaign that hasn't started came to: `gone` (read back:
 *  not there), `kept` (still there with this status: ActiveCampaign refused,
 *  or it started first), or `unclear` (no answer from the delete or the
 *  read back: it may or may not be gone). */
type DeleteResult =
  | { kind: 'gone' }
  | { kind: 'kept'; status: string; accepted: boolean }
  | {
      kind: 'unclear'
      step: 'delete' | 'readback'
      accepted: boolean
      error: string
    }

/** Delete a campaign that hasn't started sending. The page's Cancel, the
 *  take-back of an approval that failed part-way and the send watcher all
 *  come here: v3 DELETE first; when ActiveCampaign refuses while the
 *  campaign still has a status in `allow` (1 scheduled, 7 held), v1
 *  campaign_delete, the other route to the same thing (both proven on
 *  scheduled campaigns, 29 Sept 2026); then a read back, which alone says
 *  whether it is gone. AC's DELETE refuses a campaign that is sending and
 *  v1 is only tried on a status in `allow`, so a send that started first is
 *  left alone ('kept': pause it instead). Never throws for ActiveCampaign's
 *  answers. */
async function deleteUnstarted(
  id: string,
  allow: string[],
  limits: CallLimits = {}
): Promise<DeleteResult> {
  const read = () =>
    v3<{ campaign?: RawCampaign }>(`campaigns/${acId(id)}`, limits)
      .then(d => d.campaign ?? null)
      .catch((err: Error) => {
        if (/: 404 /.test(err.message)) return null
        throw err
      })
  const text = (err: unknown) =>
    err instanceof Error ? err.message : String(err)
  let accepted = false
  try {
    accepted =
      Number(
        (await v3delete(`campaigns/${acId(id)}/delete`, limits)).succeeded
      ) === 1
    if (!accepted) {
      const now = await read()
      if (now && allow.includes(String(now.status)))
        accepted =
          Number(
            (await v1answer('campaign_delete', { id }, limits)).result_code
          ) === 1
    }
  } catch (err) {
    return { kind: 'unclear', step: 'delete', accepted, error: text(err) }
  }
  let after: RawCampaign | null
  try {
    after = await read()
  } catch (err) {
    return { kind: 'unclear', step: 'readback', accepted, error: text(err) }
  }
  return after == null
    ? { kind: 'gone' }
    : { kind: 'kept', status: String(after.status), accepted }
}

/** After wave `wave` of an issue was canceled: cancel every later wave of it
 *  on the list that hasn't started (scheduled or held), each under its own
 *  stop lock, through deleteUnstarted. What couldn't be done is said in
 *  `laterProblem`. */
async function cancelLaterWaves(
  baseName: string,
  wave: number,
  listId: string,
  by: string
): Promise<Pick<StopResult, 'alsoCanceled' | 'laterProblem'>> {
  const alsoCanceled: StopResult['alsoCanceled'] = []
  const problems: string[] = []
  let later: RawCampaign[]
  let lists: Array<string[] | null>
  try {
    later = (await allCampaigns({ fresh: true }))
      .filter(
        c =>
          baseIssueName(c.name) === baseName &&
          (waveOf(c.name)?.wave ?? 0) > wave &&
          (c.status === '1' || c.status === '7')
      )
      .sort((a, b) => waveOf(a.name)!.wave - waveOf(b.name)!.wave)
    lists = await mapLimit(later, 3, c =>
      campaignListIds(c.id).catch(() => null)
    )
  } catch (err) {
    console.error(
      `[newsletter] reading the later waves of “${baseName}” after a cancel failed: ${err instanceof Error ? err.message : String(err)}`
    )
    return {
      alsoCanceled,
      laterProblem:
        'The later waves of this issue couldn’t be read just now, so any still scheduled are still scheduled: cancel them too under Recent sends.',
    }
  }
  for (const [i, c] of later.entries()) {
    const l = lists[i]
    const n = waveOf(c.name)!.wave
    if (l == null) {
      problems.push(`wave ${n} (campaign ${c.id}) couldn’t be checked`)
      continue
    }
    if (l.length !== 1 || l[0] !== listId) continue
    const lockKey = `${STOP_LOCK_PREFIX}${c.id}`
    if (!(await claimStopLock(lockKey))) {
      problems.push(
        `wave ${n} (campaign ${c.id}) is being changed by another press`
      )
      continue
    }
    try {
      const r = await deleteUnstarted(c.id, ['1', '7'])
      console.info(
        `[newsletter] campaign ${c.id} “${c.name}” canceled with an earlier wave by ${by}: ${r.kind === 'gone' ? 'deleted' : `NOT deleted (${r.kind})`}`
      )
      if (r.kind === 'gone') alsoCanceled.push({ campaignId: c.id, wave: n })
      else
        problems.push(
          r.kind === 'kept'
            ? `wave ${n} (campaign ${c.id}) is ${statusLabel(r.status)} and wasn’t canceled`
            : `wave ${n} (campaign ${c.id}) may or may not have been canceled (no clear answer)`
        )
    } finally {
      forgetSharedCampaigns([c.id])
      await releaseStopLock(lockKey)
    }
  }
  return {
    alsoCanceled,
    laterProblem: problems.length
      ? `${capitalize(problems.join('; '))}: cancel ${problems.length === 1 ? 'it' : 'them'} under Recent sends, or ${problems.length === 1 ? 'it goes' : 'they go'} out without the earlier wave.`
      : null,
  }
}

/** What the send watcher's cancel came to. */
export type WatcherCancel =
  | { outcome: 'canceled' }
  | { outcome: 'gone' }
  | { outcome: 'started'; status: string }
  | { outcome: 'busy' }
  | { outcome: 'refused'; detail: string }
  | { outcome: 'unclear'; detail: string }

/** The send watcher cancels a scheduled wave that must not go out (a red
 *  verdict, or none, on a wave before it). Narrower than the page's Cancel:
 *  only a campaign still scheduled (status 1; a held one is left for the
 *  page, a started one is never touched), only the one the watcher named —
 *  still on `listId` alone, still called `name` — under the same stop lock
 *  and through the same delete as the page's, inside the watcher's
 *  `limits`. It leaves the approval lock alone: an approval running now
 *  keeps it. */
export async function cancelScheduledWave(
  campaignId: string,
  expect: { listId: string; name: string },
  opts: { by: string; limits: CallLimits }
): Promise<WatcherCancel> {
  const id = acId(campaignId)
  const lockKey = `${STOP_LOCK_PREFIX}${id}`
  if (!(await claimStopLock(lockKey))) return { outcome: 'busy' }
  try {
    const gone = (err: Error) => {
      if (/: 404 /.test(err.message)) return null
      throw err
    }
    let before: RawCampaign | null
    let listIds: string[] | null
    try {
      ;[before, listIds] = await Promise.all([
        v3<{ campaign?: RawCampaign }>(`campaigns/${id}`, opts.limits)
          .then(d => d.campaign ?? null)
          .catch(gone),
        campaignListIds(id, opts.limits).catch(gone),
      ])
    } catch (err) {
      return {
        outcome: 'unclear',
        detail: `it couldn’t be read (${err instanceof Error ? err.message.slice(0, 120) : String(err)})`,
      }
    }
    if (!before || !listIds) return { outcome: 'gone' }
    if (
      before.name !== expect.name ||
      listIds.length !== 1 ||
      listIds[0] !== expect.listId
    )
      return {
        outcome: 'refused',
        detail: `campaign ${id} isn’t “${expect.name}” on list ${expect.listId} any more`,
      }
    const status = String(before.status)
    if (status === '7')
      return {
        outcome: 'refused',
        detail:
          'it is held for ActiveCampaign’s review, and only scheduled waves are canceled automatically',
      }
    if (status !== '1') return { outcome: 'started', status }
    const r = await deleteUnstarted(id, ['1'], opts.limits)
    console.info(
      `[newsletter] campaign ${id} “${before.name}” cancel by ${opts.by}: ${r.kind === 'gone' ? 'deleted' : `NOT deleted (${r.kind})`}`
    )
    if (r.kind === 'gone') return { outcome: 'canceled' }
    if (r.kind === 'unclear')
      return {
        outcome: 'unclear',
        detail: `no clear answer from ActiveCampaign (${r.error.slice(0, 120)})`,
      }
    if (r.status === '1')
      return { outcome: 'refused', detail: 'ActiveCampaign didn’t delete it' }
    if (r.status === '7')
      return {
        outcome: 'refused',
        detail: 'it went into ActiveCampaign’s review instead',
      }
    return { outcome: 'started', status: r.status }
  } finally {
    forgetSharedCampaigns([id])
    await releaseStopLock(lockKey)
  }
}

/** Is a draft of this issue still waiting on the list? Null if unreadable. */
async function draftStillWaiting(
  baseName: string,
  listId: string
): Promise<boolean | null> {
  try {
    const drafts = (await allCampaigns({ fresh: true })).filter(
      c => c.status === '0' && baseIssueName(c.name) === baseName
    )
    const lists = await mapLimit(drafts, 3, c => campaignListIds(c.id))
    return lists.some(l => l.length === 1 && l[0] === listId)
  } catch (err) {
    console.warn(
      `[newsletter] checking for the draft after a cancel failed: ${err instanceof Error ? err.message : String(err)}`
    )
    return null
  }
}
