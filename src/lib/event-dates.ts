// An event's dates when the organizer has only announced rough ones (Bryce,
// 24 Dec 2026, on the Chicago Symposium on AI Alignment: "all they say is
// the month"). "Dates (approximate)" holds their wording ("May 2027"), which
// the card shows in place of exact dates. Unlike /training, where the rough
// wording sits beside a stand-in Start date, an event has no made-up date
// anywhere: the month it sits under on /events and the day it leaves the
// page both come from the wording itself. Kept free of React and server
// imports so the page, the Queue and the tests share it. ~/Broom
// (training/listing_window.py) and ~/Queue (rough_dates.py) carry a Python
// copy; change them together.

import { approxPeriodEnd, monthsIn, yearsIn } from './training-listing'

export interface RoughPeriod {
  /** The first month named (YYYY-MM), or null for anything vaguer. */
  month: string | null
  /** First and last day (YYYY-MM-DD). */
  start: string
  end: string
}

/** The first month (0-based) of each season (northern hemisphere, as in
 *  training-listing.ts). */
const SEASON_START: Record<string, number> = {
  spring: 2,
  summer: 5,
  fall: 8,
  autumn: 8,
  winter: 11,
}

/** The first month (0-based) of a quarter, half, season or year. */
function vagueStart(text: string): number {
  const quarter = /\bq([1-4])\b/i.exec(text)
  if (quarter) return (Number(quarter[1]) - 1) * 3
  if (/\b(second|2nd) half\b|\bh2\b/i.test(text)) return 6
  const season = /\b(spring|summer|fall|autumn|winter)\b/i.exec(text)
  if (season) return SEASON_START[season[1].toLowerCase()]
  return 0
}

/**
 * The period `wording` names, or null when it can't be placed: it has to
 * name a year ("May 2027", "spring 2027", "2027"), since "May" alone would
 * leave the event on the site for good.
 */
export function roughPeriod(
  wording: string | null | undefined
): RoughPeriod | null {
  const text = wording?.trim() ?? ''
  const years = yearsIn(text)
  if (years.length === 0) return null
  const months = monthsIn(text)

  let year = years[0].year
  let month = vagueStart(text)
  if (months.length > 0) {
    const first = months[0]
    const last = months[months.length - 1]
    month = first.month
    const after = years.find(y => y.at >= first.end)
    if (after) {
      year = after.year
      // "November to February 2027" starts the year before the one written;
      // "December 2026 to February 2027" gives December its own.
      const own = months.length === 1 || after.at < months[1].at
      if (!own && last.month < first.month) year -= 1
    }
  }

  const key = `${year}-${String(month + 1).padStart(2, '0')}`
  const start = `${key}-01`
  return {
    month: months.length > 0 ? key : null,
    start,
    end: approxPeriodEnd(start, text),
  }
}

/** The fields these read – an EventListing satisfies this. `datesApprox`
 *  can be missing on data from an older copy of the public Data API. */
export interface EventDates {
  startDate: string | null
  endDate: string | null
  datesApprox?: string | null
}

/** The rough wording as a line of its own on a card or in the site search:
 *  "early June 2027" → "Early June 2027". Null when there is none. */
export function roughDatesLine(event: EventDates): string | null {
  const text = event.datesApprox
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : null
}

/** The month (YYYY-MM) an event sits under on /events, or null for "Dates to
 *  be confirmed": no dates at all, or wording vaguer than a month ("spring
 *  2027"), which would look wrong under any one month's heading. */
export function eventMonth(event: EventDates): string | null {
  if (event.datesApprox) return roughPeriod(event.datesApprox)?.month ?? null
  return event.startDate?.slice(0, 7) ?? null
}

/** The last day (YYYY-MM-DD) an event is on the site: its last day, or the
 *  end of the rough period. Null when nothing says, and it then stays. */
export function eventLastDay(event: EventDates): string | null {
  if (event.datesApprox) return roughPeriod(event.datesApprox)?.end ?? null
  return event.endDate || event.startDate
}

/** Soonest first by month, undated last. Within a month, events with a day
 *  come before those with only rough dates. */
export function compareEventDates(a: EventDates, b: EventDates): number {
  const rank = (e: EventDates): string => {
    const month = eventMonth(e)
    const rough = roughPeriod(e.datesApprox)
    // "9999" sorts after every real month; "~" after every digit.
    if (e.datesApprox) return `${month ?? '9999'}~${rough?.end ?? '~'}`
    return e.startDate ?? '9999~~'
  }
  const [x, y] = [rank(a), rank(b)]
  return x < y ? -1 : x > y ? 1 : 0
}
