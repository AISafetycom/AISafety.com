/*
  "Review again in …" on /admin/queue (Bryce, 8 Oct 2026, on a march whose
  Luma page was still a placeholder). The button asks how many weeks (Bryce,
  24 Dec 2026: "Let's make the review again in a week button more
  customizable. Maybe we can choose exactly how many weeks") and sets the
  row's Review again on to that many weeks from now; until then the page
  treats the item like a decision (out of the list, under Done today the day
  it was set, Undo brings it back). When it is due, the Mac worker has Fable
  review the listing again and clears the date (~/Queue worker.py, `later`
  duty); the item is back in the list from the date on even if the Mac is
  off.

  How many weeks it was is kept as `weeks` on the History line, and on a
  suggestion of it (queue-suggest.ts). Absent means one: every line from
  before 24 Dec 2026, when a week was the only choice.
*/

/** The longest wait: under a year, so a day and a month say when. */
export const MAX_WEEKS = 52

const DAY_MS = 24 * 60 * 60 * 1000
const WEEK_MS = 7 * DAY_MS

/** Pure: a number of weeks an item can be set aside for, else null. */
export function weeksOf(v: unknown): number | null {
  return typeof v === 'number' &&
    Number.isInteger(v) &&
    v >= 1 &&
    v <= MAX_WEEKS
    ? v
    : null
}

/** Pure: the number of weeks typed in the box; null while it isn't one. */
export function weeksTyped(text: string): number | null {
  const t = text.trim()
  return /^\d{1,2}$/.test(t) ? weeksOf(Number(t)) : null
}

/** Pure: `weeks` as a record keeps it: nothing for one week. */
export function keptWeeks(v: unknown): { weeks?: number } {
  const n = weeksOf(v)
  return n !== null && n > 1 ? { weeks: n } : {}
}

/** Pure: "a week", "3 weeks". */
export function weeksWord(weeks?: number | null): string {
  return !weeks || weeks === 1 ? 'a week' : `${weeks} weeks`
}

/** Pure: when an item set aside at `now` comes back, as an ISO instant. */
export function reviewAgainAt(now: number, weeks = 1): string {
  return new Date(now + weeks * WEEK_MS).toISOString()
}

/** Pure: the return date of an item set aside and not due yet, else null.
 *  Only an open item can be set aside; a decided one's date means nothing. */
export function laterUntil(
  item: { status: string; reviewAgainOn: string | null },
  now: number
): string | null {
  if (item.status !== 'Pending' && item.status !== 'Failed') return null
  const at = item.reviewAgainOn ? Date.parse(item.reviewAgainOn) : NaN
  return Number.isFinite(at) && at > now ? item.reviewAgainOn : null
}

/** When an item was set aside, and for how many weeks. */
export interface Aside {
  since: string
  weeks: number
}

/** The parts of a History line read here. */
interface Line {
  at: string
  did: string
  weeks?: number
}

/** The line and the return date were stamped moments apart before
 *  24 Dec 2026. */
const SLACK_MS = 10 * 60 * 1000

/** Pure: when the item due back at `due` was set aside, from its History:
 *  the last line whose weeks end on that date. With no such line it was a
 *  week before, the only choice there was before History kept the weeks. */
export function asideOf(due: string, history?: readonly Line[] | null): Aside {
  const end = Date.parse(due)
  for (const line of [...(history ?? [])].reverse()) {
    if (line.did !== 'later') continue
    const weeks = line.weeks ?? 1
    if (Math.abs(Date.parse(line.at) + weeks * WEEK_MS - end) <= SLACK_MS) {
      return { since: line.at, weeks }
    }
  }
  return { since: new Date(end - WEEK_MS).toISOString(), weeks: 1 }
}

/** Pure: when an open item that came back from "Review again" was set
 *  aside and for how long, else null (Bryce, 20 Oct 2026: "I need to know
 *  if something is coming back a week later"). The Mac worker writes Came
 *  back on (the date it was due) as it clears Review again on; until it
 *  gets there, a date that has passed says the same. */
export function backSince(
  item: {
    status: string
    reviewAgainOn: string | null
    cameBackOn: string | null
    history?: readonly Line[] | null
  },
  now: number
): Aside | null {
  if (!['Pending', 'Revising', 'Failed'].includes(item.status)) return null
  const due = item.reviewAgainOn ? Date.parse(item.reviewAgainOn) : NaN
  if (Number.isFinite(due)) {
    return due > now
      ? null
      : asideOf(item.reviewAgainOn as string, item.history)
  }
  const back = item.cameBackOn ? Date.parse(item.cameBackOn) : NaN
  return Number.isFinite(back)
    ? asideOf(item.cameBackOn as string, item.history)
    : null
}
