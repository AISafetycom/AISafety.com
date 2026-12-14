/*
  When Fable last reviewed an item (Bryce, 9 Dec 2026, on Parallax, 91 days
  in the Queue: "Please have Fable Review do another pass when it's been
  more than 2 weeks since the last time. And put a thing showing when the
  last pass was").

  The Mac keeps it on the proposal as `reviewed_at`: the time of the newest
  "Fable Review: …" comment (~/Queue queue_lib.comb_item, every Comb review;
  broom_item, every Broom review). An appeal review the Secretary put on the
  row (`pushback.reviewed`) counts too. Once it is 14 days old the Mac
  worker has Fable review an open addition again (~/Queue stale_review.py),
  unless a teammate's suggestion or question waits on it. The panel shows
  it beside "Fable says".
*/

import { formatDate } from '@/lib/format-date'

export const REVIEWED_KEY = 'reviewed_at'

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

/** Pure: the newer of the proposal's `reviewed_at` and an appeal review's
 *  `pushback.reviewed`, as it was written (ISO), or null when it has
 *  neither. */
export function reviewedAtOf(proposal: unknown): string | null {
  if (!isRecord(proposal)) return null
  const times = [
    proposal[REVIEWED_KEY],
    isRecord(proposal.pushback) ? proposal.pushback.reviewed : null,
  ].filter(
    (v): v is string => typeof v === 'string' && Number.isFinite(Date.parse(v))
  )
  if (!times.length) return null
  return times.reduce((a, b) => (Date.parse(b) > Date.parse(a) ? b : a))
}

/** Pure: the hover text on the review time, "Fable last reviewed it on
 *  9 September 2026". */
export function reviewedTitle(iso: string): string {
  return `Fable last reviewed it on ${formatDate(new Date(iso))}`
}
