// Which open Queue items lose their value by waiting, so the list can put
// them first (Bryce, 4 Oct 2026: the backlog grows faster than it is
// decided, and the old pile was barely touched). Two kinds:
// - a listing whose start date or application deadline is close: published
//   late, nobody can still go or apply. For an addition that is the next
//   four days (Bryce, 4 Oct 2026: two weeks swept in too much); for a fix
//   to a live listing, the next two weeks;
// - a fix to a live listing that is sending visitors wrong now: a closed
//   listing still shown, a wrong link, a wrong date or application status.
// Items Fable says to skip (Don't publish, Dismiss) and rule changes are
// never urgent: leaving them costs nothing. Among the urgent ones, those on
// the pages more people visit come first: a mistake there misleads more of
// them (byUrgency).

/** How many days ahead a start date or deadline makes an item urgent. */
export const ADD_URGENT_DAYS = 4
export const CHANGE_URGENT_DAYS = 14

/** A published listing's own dates (YYYY-MM-DD), from the site's catalog:
 *  a Change row carries only the fields it edits. */
export interface ListingDates {
  start?: string | null
  closes?: string | null
}

/** The parts of a Queue item the rules read. */
export interface UrgentInput {
  type: 'Add' | 'Change' | 'Rule'
  verdict: string | null
  fields: Record<string, unknown> | null
  changes: { field: string; to: unknown }[]
}

export interface Urgency {
  /** Days from today to the date that makes it urgent (0 = today); null
   *  for an undated fix, which sorts after every dated item. */
  days: number | null
  /** What the row says: "Closes 10 Oct", "Wrong link · Starts tomorrow". */
  label: string
}

const SKIP_VERDICTS = new Set(["Don't publish", 'Dismiss'])
const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
]

/** A YYYY-MM-DD date at the start of a value (Airtable dates and date-times
 *  both start that way), else null. */
function isoDay(v: unknown): string | null {
  if (typeof v !== 'string') return null
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v.trim())
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null
}

function dayNumber(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number)
  return Date.UTC(y, m - 1, d) / 86_400_000
}

function when(days: number, iso: string): string {
  if (days === 0) return 'today'
  if (days === 1) return 'tomorrow'
  const [, m, d] = iso.split('-').map(Number)
  return `${d} ${MONTHS[m - 1]}`
}

/** The field named `name` (any case) in `fields`. */
function field(fields: Record<string, unknown>, name: string): unknown {
  const want = name.toLowerCase()
  for (const [k, v] of Object.entries(fields)) {
    if (k.toLowerCase() === want) return v
  }
  return undefined
}

/** The soonest of `start` and `closes` that is today or later and at most
 *  `window` days ahead; a deadline on the start day reads as the start. */
function soonest(
  start: string | null,
  closes: string | null,
  today: string,
  window: number
): { days: number; label: string } | null {
  const t = dayNumber(today)
  let best: { days: number; label: string } | null = null
  for (const [iso, verb] of [
    [start, 'Starts'],
    [closes, 'Closes'],
  ] as const) {
    if (!iso) continue
    const days = dayNumber(iso) - t
    if (days < 0 || days > window) continue
    if (!best || days < best.days) {
      best = { days, label: `${verb} ${when(days, iso)}` }
    }
  }
  return best
}

/** A listing's next date, "Closes 14 Jan", when it is within `window` days;
 *  null for one with no date to come. */
export function nextDate(
  dates: ListingDates,
  today: string,
  window: number
): string | null {
  const { start = null, closes = null } = dates
  return soonest(start, closes, today, window)?.label ?? null
}

/** What a Fix corrects that visitors can act on wrongly today, strongest
 *  first, or null when it only tidies (a logo, a name, a description). */
function wrongInfo(changes: UrgentInput['changes']): string | null {
  const names = changes.map(c => ({ name: c.field.toLowerCase(), to: c.to }))
  if (
    names.some(
      c =>
        (c.name === 'hide?' && c.to === true) ||
        (c.name === 'publish?' && c.to === false)
    )
  ) {
    return 'Listing closed'
  }
  if (names.some(c => /^(url|link|website)$/.test(c.name))) return 'Wrong link'
  if (names.some(c => /^(start date|end date|deadline)/.test(c.name))) {
    return 'Wrong date'
  }
  if (
    names.some(c =>
      /accepting applications|application status|not yet open/.test(c.name)
    )
  ) {
    return 'Wrong status'
  }
  return null
}

/** An addition's own Start date and Deadline (YYYY-MM-DD each, or null),
 *  read the way the urgency reads them. A change carries none of its own. */
export function addedDates(item: {
  type: string
  fields: Record<string, unknown> | null
}): ListingDates {
  if (item.type !== 'Add' || !item.fields) return {}
  return {
    start: isoDay(field(item.fields, 'Start date')),
    closes: isoDay(field(item.fields, 'Deadline')),
  }
}

/** Why `item` can't wait, or null. `listing` is the published record's own
 *  dates (Changes only); `today` is the viewer's YYYY-MM-DD. */
export function urgencyOf(
  item: UrgentInput,
  listing: ListingDates | undefined,
  today: string
): Urgency | null {
  if (item.type === 'Rule') return null
  if (item.verdict && SKIP_VERDICTS.has(item.verdict)) return null

  let start: string | null = null
  let closes: string | null = null
  let wrong: string | null = null
  if (item.type === 'Add') {
    const f = item.fields ?? {}
    start = isoDay(field(f, 'Start date'))
    closes = isoDay(field(f, 'Deadline'))
  } else {
    // The corrected value beats the one on the listing now.
    start = isoDay(listing?.start)
    closes = isoDay(listing?.closes)
    for (const c of item.changes) {
      const name = c.field.toLowerCase()
      if (name === 'start date') start = isoDay(c.to)
      if (name === 'deadline') closes = isoDay(c.to)
    }
    if (item.verdict === 'Fix') wrong = wrongInfo(item.changes)
  }

  const dated = soonest(
    start,
    closes,
    today,
    item.type === 'Add' ? ADD_URGENT_DAYS : CHANGE_URGENT_DAYS
  )
  if (dated && wrong) {
    return { days: dated.days, label: `${wrong} · ${dated.label}` }
  }
  if (dated) return dated
  if (wrong) return { days: null, label: wrong }
  return null
}

/** An urgent item as the list orders it. `visitors` is how many people saw
 *  its resource page last month, or null when that isn't known. */
export interface UrgentRow {
  urgency: Urgency
  createdAt: string
  visitors?: number | null
}

/** How much waiting costs: the page's visitors per day left before the
 *  date (today counts as one day), so a listing on a page with four times
 *  the visitors outranks one closing today once it is three days off or
 *  nearer. An undated fix has no days left to divide by: the page's
 *  visitors alone. */
function weight(row: UrgentRow): number {
  return (row.visitors ?? 0) / ((row.urgency.days ?? 0) + 1)
}

/** Order for the urgent list: dated items first, then undated fixes. Within
 *  each, a busier page and a closer date go first (Bryce, 13 Oct 2026:
 *  "rank listings on the pages that have more visitors higher"); without
 *  visitor numbers, soonest first. Ties go to the older item. */
export function byUrgency(a: UrgentRow, b: UrgentRow): number {
  const da = a.urgency.days ?? Infinity
  const db = b.urgency.days ?? Infinity
  if ((da === Infinity) !== (db === Infinity)) return da - db
  if (a.visitors != null && b.visitors != null) {
    const w = weight(b) - weight(a)
    if (w !== 0) return w
  }
  if (da !== db) return da - db
  return a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0
}
