/*
  "Lined up" on /admin/newsletter (Bryce, 8 Oct 2026): how many listings each
  newsletter's next issue would pick up if Pen drafted it now. The rules are
  Pen's own (~/Pen/events/CLAUDE.md step 1, ~/Pen/funding/CLAUDE.md step 2):

  - Events / Training: on the site now (getEvents / getTrainingPrograms:
    published, not hidden, not over, which is also what the build keeps),
    not started yet, applications not closed, Newsletter hold empty
    (newsletter-hold.ts), and never in an issue: Newsletter not ticked, or
    ticked but in no issue sent (Bryce, 22 Oct 2026: "These numbers should
    reflect exactly how many would go into an issue if Pen created an issue
    right now"). When a listing was added doesn't matter (since 24 Dec 2026;
    before, only the last month's counted, and one held for longer than that
    would never have gone out). The ones held until their details are out are
    named under the count, so one held by mistake or starting soon is seen.
  - Funding, new: on the site and accepting applications now, and not
    accepting (or not listed) when the last Funding issue went out.
    Accepting is the Application status "Applications open" with no
    Deadline or one not passed yet (fundingAccepting; Pen reads the same
    fields since 28 Oct 2026, no longer the "Accepting applications?"
    text). Pen keeps that baseline in a file on Bryce's Mac, which the site
    can't read, so the site keeps its own copy: saveFundingBaseline() runs
    when a Funding issue is approved for the real list, first for Issue #23
    (14 Oct 2026). Without a noted baseline (a laptop has no store) Funding
    isn't counted.
  - Funding, closing soon (step 3): accepting, with its Deadline in the
    next two weeks. A funder appears once in an issue, so one
    already counted as new isn't counted again here. Nor is one an issue
    has already reminded readers of (Bryce, 20 Oct 2026: the panel shows
    what goes out next): it was under "Closing in the next two weeks" in a
    Funding issue sent in the last two weeks (remindedFunders). One featured
    only as new can still come back as a reminder, as Pen's rules say.
  - Funding, not open yet (step 2f): new on the site since the last Funding
    issue went out, and invite only or not accepting applications yet. Pen
    lists them last under "Newly announced", with a "We'll let you know"
    line (Rob, 30 Dec 2026: Juniper and Ergo were in Issue #32 but not
    here). A number of their own: Pen never makes an issue of these alone.

  Listings already in a draft waiting for approval are left out: they're in
  that issue. (Pen ticks Newsletter as it drafts, so this only changes the
  Funding count, but the rule holds for all three.)
*/

import { Redis } from '@upstash/redis'
import { cardGroups, sentIssuesOn } from '@/lib/admin/newsletter'
import { HOLD_FIELD, holdOf, SITE_ONLY } from '@/lib/admin/newsletter-hold'
import { fetchAirtableRecords } from '@/lib/data/airtable'
import { getEvents, TABLE_ID as EVENTS_TABLE } from '@/lib/data/events'
import { getFunders } from '@/lib/data/funding'
import { getTrainingPrograms, TRAINING_TABLE_ID } from '@/lib/data/training'
import { roughPeriod } from '@/lib/event-dates'
import { resolveApplicationStatus } from '@/lib/funding-meta'
import { MIN_READERS, issueSlug } from '@/lib/newsletter-archive'
import { WEB_NEWSLETTERS } from '@/lib/newsletter-web'
import { sentEmail } from '@/lib/newsletter-web-copy'

/** The real Funding list (newsletter.ts REAL_LISTS). */
export const FUNDING_LIST_ID = '8'

/** The "Newsletter" checkbox Pen ticks on every listing it puts in an issue. */
const NEWSLETTER_FIELD = {
  events: 'fldRdDbcWhCsoLrQj',
  training: 'fldirVkgSCVk726Di',
} as const

// The same Upstash database the approval records use (newsletter.ts).
const restUrl =
  process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL
const restToken =
  process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN
const store =
  restUrl && restToken ? new Redis({ url: restUrl, token: restToken }) : null

/** The Funding listings that were accepting applications when the last
 *  Funding issue was approved. No expiry: it is replaced by the next one. */
const FUNDING_BASELINE_KEY = 'aisafety:newsletter:funding-baseline'

export interface FundingBaseline {
  /** The issue's campaign name, "Funding · Issue #22, 2026". */
  issue: string
  takenAt: string
  /** Record ids of the listings accepting applications then. */
  accepting: string[]
  /** Record ids of every listing on /funding then. Missing from a baseline
   *  noted before 30 Dec 2026. */
  listed?: string[]
}

export interface LineupItem {
  id: string
  name: string
}

/** A listing held until its details are out. */
export interface HeldItem extends LineupItem {
  /** When it starts: "31 March 2027", or the organizer's rough wording
   *  ("May 2027"). Null when nothing says. */
  starts: string | null
  /** It starts within four weeks, so somebody should decide now. */
  soon: boolean
}

export type LineupSection =
  | {
      items: LineupItem[]
      /** Funding only: the last issue's name, which "new" is measured from. */
      since?: string
      /** Funding only: closing in the next two weeks, not new. */
      closing?: LineupItem[]
      /** Funding only: new on the site, but not open for applications. */
      notOpen?: LineupItem[]
      /** Events and Training: on the site, held out of the newsletter until
       *  their details are out. Not counted. */
      held?: HeldItem[]
    }
  | { error: string }

export interface Lineup {
  events: LineupSection
  training: LineupSection
  funding: LineupSection
}

/** Pure: the same day one month earlier, clamped to the end of a shorter
 *  month ("2026-03-31" → "2026-02-28"). */
export function monthBefore(day: string): string {
  const [y, m, d] = day.split('-').map(Number)
  const year = m === 1 ? y - 1 : y
  const month = m === 1 ? 12 : m - 1
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate()
  return `${year}-${String(month).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`
}

/** What the rules below read of an event or a training program. */
interface Listing {
  id: string
  name: string
  dateAdded: string | null
  type?: string[]
  startDate: string | null
  endDate?: string | null
  /** The organizer's rough wording ("May 2027"). Training has it beside a
   *  stand-in startDate, Events (datesApprox) in place of one. */
  startDateApprox?: string | null
  datesApprox?: string | null
  applicationsClose?: string | null
}

/** Pure: the listing has started by `today`, the day an issue Pen drafted
 *  now would carry. Pen leaves those out (Bryce, 8 Oct 2026: "Please remove
 *  this, it's already started"), and the issue's own day counts: an event
 *  on 8 October stayed out of that day's week 41. A competition stays in
 *  until its end date (Bryce, 3 Dec 2026: "people can still start them
 *  halfway through"). A training program with only rough timing ("October
 *  2026") hasn't visibly started: the site keeps it until that period is
 *  over, and week 41 kept DISPATCH. */
export function hasStarted(
  listing: Pick<Listing, 'type' | 'startDate' | 'endDate' | 'startDateApprox'>,
  today: string
): boolean {
  if (listing.startDateApprox || listing.startDate == null) return false
  if (listing.type?.includes('Competition'))
    return (listing.endDate ?? listing.startDate) < today
  return listing.startDate <= today
}

/** Pure: the ticked listings an issue really carried. Pen also takes a
 *  listing added inside the month whose tick no issue explains: a record
 *  copied from an earlier round can arrive ticked (Foresight Fellowship:
 *  2028, created 15 September 2026 with the 2027 round's tick, never sent).
 *  `sentKeys` is every record id in the issues sent since `since`, a month
 *  ago, or null when they couldn't be read, and every tick then counts as
 *  sent. So does the tick of a listing added before `since`, whose issue may
 *  be older than those. */
export function inAnIssue(
  listings: ReadonlyArray<Pick<Listing, 'id' | 'dateAdded'>>,
  ticked: ReadonlySet<string>,
  sentKeys: ReadonlySet<string> | null,
  since: string
): Set<string> {
  return new Set(
    listings
      .filter(
        l =>
          ticked.has(l.id) &&
          (sentKeys == null ||
            l.dateAdded == null ||
            l.dateAdded < since ||
            sentKeys.has(l.id))
      )
      .map(l => l.id)
  )
}

/** A held listing starting this soon is marked, as in Pen's summary. */
const SOON_DAYS = 28

/** Pure: when a held listing starts, in words, and whether that is within
 *  four weeks of `today`. Rough dates count from their first month; wording
 *  vaguer than a month ("spring 2027") is never called soon. */
export function startOf(
  listing: Pick<Listing, 'startDate' | 'startDateApprox' | 'datesApprox'>,
  today: string
): Pick<HeldItem, 'starts' | 'soon'> {
  const rough = listing.datesApprox || listing.startDateApprox || null
  const period = roughPeriod(rough)
  const first = period
    ? period.month && period.start
    : (listing.startDate ?? null)
  return {
    starts: rough ?? (listing.startDate ? longDate(listing.startDate) : null),
    soon: first != null && first <= addDays(today, SOON_DAYS),
  }
}

/** Pure: the listings Pen would take as new events or training (`items`),
 *  and the ones waiting for their details (`held`). Left out of both: one
 *  in an issue (`sent`, from inAnIssue), one that has started by `today`,
 *  and one for the site only. A closed listing isn't taken, but one on hold
 *  whose Deadline has passed is still named: a call for papers can be over
 *  before sign-up opens. */
export function pickNewListings(
  listings: ReadonlyArray<Listing>,
  sent: ReadonlySet<string>,
  holds: ReadonlyMap<string, string>,
  today: string
): { items: LineupItem[]; held: HeldItem[] } {
  const items: LineupItem[] = []
  const held: HeldItem[] = []
  for (const l of listings) {
    if (sent.has(l.id) || hasStarted(l, today)) continue
    const hold = holds.get(l.id)
    const item = { id: l.id, name: l.name }
    if (hold) {
      if (hold !== SITE_ONLY) held.push({ ...item, ...startOf(l, today) })
    } else if (l.applicationsClose == null || l.applicationsClose >= today) {
      items.push(item)
    }
  }
  return { items, held }
}

interface FunderStatus {
  id: string
  name: string
  /** As getFunders() gives it: one of APPLICATION_STATUSES, or ''. */
  applicationStatus: string
  /** YYYY-MM-DD; null means rolling. */
  deadline: string | null
}

/** Pure: the funder is accepting applications on `today` (YYYY-MM-DD,
 *  UTC): Application status "Applications open" with no Deadline, or one
 *  on or after `today` (the closing day still counts). "Not currently
 *  accepting applications", "Invite only, no applications" and a blank
 *  status are not. getFunders() resolves a passed Deadline already, but
 *  from its own clock and cache, so the rule runs again for `today`. */
export function fundingAccepting(
  funder: Pick<FunderStatus, 'applicationStatus' | 'deadline'>,
  today: string
): boolean {
  return (
    resolveApplicationStatus(
      funder.applicationStatus,
      funder.deadline,
      today
    ) === 'Applications open'
  )
}

/** Pure: the funders Pen would take as new opportunities — accepting now,
 *  not accepting (or not listed) at the baseline. */
export function pickNewFunders(
  funders: FunderStatus[],
  baseline: ReadonlySet<string>,
  today: string
): LineupItem[] {
  return funders
    .filter(f => fundingAccepting(f, today) && !baseline.has(f.id))
    .map(({ id, name }) => ({ id, name }))
}

/** Pure: the funders Pen would list as "Not open yet" — on the site now,
 *  not on it at the baseline, and invite only or not accepting. One whose
 *  Deadline has passed is left out: its round is over, so there is nothing
 *  to wait for. So is one with a blank status, which Pen flags instead.
 *  A baseline without `listed` goes by the day the record was created,
 *  which misses an older record published since. */
export function pickNotOpenFunders(
  funders: Array<FunderStatus & { dateAdded: string | null }>,
  baseline: Pick<FundingBaseline, 'takenAt' | 'listed'>,
  today: string
): LineupItem[] {
  const listed = baseline.listed ? new Set(baseline.listed) : null
  const noted = baseline.takenAt.slice(0, 10)
  return funders
    .filter(
      f =>
        f.applicationStatus !== '' &&
        !fundingAccepting(f, today) &&
        (f.deadline == null || f.deadline >= today) &&
        (listed
          ? !listed.has(f.id)
          : f.dateAdded != null && f.dateAdded > noted)
    )
    .map(({ id, name }) => ({ id, name }))
}

/** Funding's "Closing in the next two weeks" section. */
const CLOSING_DAYS = 14

/** Pure: the YYYY-MM-DD day `n` days after `day`. */
export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

/** Pure: the funders accepting applications whose Deadline is from `today`
 *  to two weeks on, leaving out `skip` (already counted as new
 *  opportunities, or already reminded of). */
export function pickClosingFunders(
  funders: FunderStatus[],
  today: string,
  skip: ReadonlySet<string>
): LineupItem[] {
  const last = addDays(today, CLOSING_DAYS)
  return funders
    .filter(
      f =>
        fundingAccepting(f, today) &&
        f.deadline != null &&
        f.deadline <= last &&
        !skip.has(f.id)
    )
    .map(({ id, name }) => ({ id, name }))
}

/** Pure: the record ids an issue listed as closing soon: its "Closing in
 *  the next two weeks" section ("Closing soon" before 7 September 2026),
 *  found by its heading as built, whatever it was edited to on
 *  /admin/newsletter. */
export function closingKeys(
  groups: ReadonlyArray<{
    label: string
    builtLabel?: string
    cards: ReadonlyArray<{ key: string }>
  }>
): string[] {
  return groups
    .filter(g => /^closing\b/i.test((g.builtLabel ?? g.label).trim()))
    .flatMap(g => g.cards.map(c => c.key))
}

/** Pure: `lineup` without the listings in `waiting` (the card keys of the
 *  drafts waiting for approval). */
export function withoutWaiting(
  lineup: Lineup,
  waiting: ReadonlySet<string>
): Lineup {
  const keep = <T extends LineupItem>(items: T[]) =>
    items.filter(i => !waiting.has(i.id))
  const drop = (s: LineupSection): LineupSection =>
    'items' in s
      ? {
          ...s,
          items: keep(s.items),
          ...(s.closing ? { closing: keep(s.closing) } : {}),
          ...(s.notOpen ? { notOpen: keep(s.notOpen) } : {}),
          ...(s.held ? { held: keep(s.held) } : {}),
        }
      : s
  return {
    events: drop(lineup.events),
    training: drop(lineup.training),
    funding: drop(lineup.funding),
  }
}

/** Pure: "Funding · Issue #22, 2026" → "Issue #22, 2026". */
export function issueLabel(campaignName: string): string {
  return campaignName.replace(/^[^·]*·\s*/, '')
}

/** "8 September 2026" for a YYYY-MM-DD day. */
function longDate(day: string): string {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

/** Each record's own word on its newsletter: the ids whose Newsletter box is
 *  ticked, and the Newsletter holds that are set. Same arguments as the data
 *  module's own read, so this is the same cached Airtable result. */
async function newsletterMarks(
  table: string,
  kind: 'events' | 'training'
): Promise<{ ticked: Set<string>; holds: Map<string, string> }> {
  const raw = await fetchAirtableRecords({
    tableId: table,
    returnFieldsByFieldId: true,
  })
  const ticked = new Set<string>()
  const holds = new Map<string, string>()
  for (const r of raw) {
    if (r.fields[NEWSLETTER_FIELD[kind]] === true) ticked.add(r.id)
    const hold = holdOf(r.fields[HOLD_FIELD[kind]])
    if (hold) holds.set(r.id, hold)
  }
  return { ticked, holds }
}

function failed(what: string, err: unknown): LineupSection {
  console.error(
    `[newsletter] counting ${what} failed: ${err instanceof Error ? err.message : String(err)}`
  )
  return { error: 'couldn’t be counted just now' }
}

/** The baseline noted when the last Funding issue was approved. */
export async function readFundingBaseline(): Promise<FundingBaseline> {
  const noted = store
    ? await store.get<FundingBaseline>(FUNDING_BASELINE_KEY)
    : null
  if (!noted) throw new Error(`no ${FUNDING_BASELINE_KEY} to count from`)
  return noted
}

/** The funders a Funding issue sent in the last CLOSING_DAYS days listed
 *  as closing soon, read from the emails as sent (the kept copy, else
 *  ActiveCampaign). A reminder sent before that was for a deadline that
 *  has passed by now. An issue whose email can't be read is logged and
 *  skipped: the panel is a count, not the issue. */
async function remindedFunders(today: string): Promise<Set<string>> {
  const from = addDays(today, -CLOSING_DAYS)
  const recent = (await sentIssuesOn(FUNDING_LIST_ID)).filter(
    i => i.sentAt == null || i.sentAt.slice(0, 10) >= from
  )
  const reminded = new Set<string>()
  await Promise.all(
    recent.map(async i => {
      const slug = issueSlug('funding', i.name)
      const email = slug ? await sentEmail('funding', slug) : null
      const groups = email ? cardGroups(email) : null
      if (!groups) {
        console.warn(
          `[newsletter] ${i.name}: no email with cards to read its closing-soon funders from`
        )
        return
      }
      for (const key of closingKeys(groups)) reminded.add(key)
    })
  )
  return reminded
}

/** Every record id in the Events and Training issues sent since `since`,
 *  read from the emails as sent. Null, logged, when one of them can't be
 *  read: counting its listings as never sent would count them again. */
async function sentListingKeys(since: string): Promise<Set<string> | null> {
  try {
    const issues = (
      await Promise.all(
        (['events', 'training'] as const).map(async key =>
          (await sentIssuesOn(WEB_NEWSLETTERS[key].list))
            .filter(
              i =>
                i.readers >= MIN_READERS &&
                (i.sentAt == null || i.sentAt.slice(0, 10) >= since)
            )
            .map(i => ({ key, name: i.name }))
        )
      )
    ).flat()
    const keys = new Set<string>()
    for (const { key, name } of issues) {
      const slug = issueSlug(key, name)
      const email = slug ? await sentEmail(key, slug) : null
      const groups = email ? cardGroups(email) : null
      if (!groups) {
        console.warn(
          `[newsletter] ${name}: no email with cards, so Newsletter ticks count as sent`
        )
        return null
      }
      for (const g of groups) for (const c of g.cards) keys.add(c.key)
    }
    return keys
  } catch (err) {
    console.warn(
      `[newsletter] reading the sent Events and Training issues failed, so Newsletter ticks count as sent: ${err instanceof Error ? err.message : String(err)}`
    )
    return null
  }
}

/** Note which Funding listings are on the site, and which of them accept
 *  applications, as `issue` goes out to the real list. A later wave or a
 *  second approval of the same issue keeps the first note. (An approval
 *  canceled and never sent again still moves the baseline; the next issue's
 *  approval puts it right.) The accepting ids are the same as before the
 *  switch to Application status (28 Oct 2026), so a note taken under the old
 *  text still counts from. */
export async function saveFundingBaseline(issue: string): Promise<void> {
  if (!store) return
  const current = await store.get<FundingBaseline>(FUNDING_BASELINE_KEY)
  if (current?.issue === issue) return
  const funders = await getFunders()
  const takenAt = new Date().toISOString()
  const baseline: FundingBaseline = {
    issue,
    takenAt,
    accepting: funders
      .filter(f => fundingAccepting(f, takenAt.slice(0, 10)))
      .map(f => f.id),
    listed: funders.map(f => f.id),
  }
  await store.set(FUNDING_BASELINE_KEY, baseline)
}

/** Each newsletter's lined-up listings, before withoutWaiting(). A section
 *  that can't be read says so; the others still count. */
export async function readLineup(
  today = new Date().toISOString().slice(0, 10)
): Promise<Lineup> {
  const since = monthBefore(today)
  const sentKeys = sentListingKeys(since)
  const [events, training, funding] = await Promise.all([
    Promise.all([
      getEvents(),
      newsletterMarks(EVENTS_TABLE, 'events'),
      sentKeys,
    ]).then(
      ([listings, { ticked, holds }, sent]): LineupSection =>
        pickNewListings(
          listings,
          inAnIssue(listings, ticked, sent, since),
          holds,
          today
        ),
      err => failed('events', err)
    ),
    Promise.all([
      getTrainingPrograms(),
      newsletterMarks(TRAINING_TABLE_ID, 'training'),
      sentKeys,
    ]).then(
      ([listings, { ticked, holds }, sent]): LineupSection =>
        pickNewListings(
          listings,
          inAnIssue(listings, ticked, sent, since),
          holds,
          today
        ),
      err => failed('training', err)
    ),
    Promise.all([
      getFunders(),
      readFundingBaseline(),
      remindedFunders(today),
    ]).then(
      ([funders, baseline, reminded]): LineupSection => {
        const items = pickNewFunders(
          funders,
          new Set(baseline.accepting),
          today
        )
        return {
          items,
          since: issueLabel(baseline.issue),
          closing: pickClosingFunders(
            funders,
            today,
            new Set([...items.map(i => i.id), ...reminded])
          ),
          notOpen: pickNotOpenFunders(funders, baseline, today),
        }
      },
      err => failed('funding', err)
    ),
  ])
  return { events, training, funding }
}
