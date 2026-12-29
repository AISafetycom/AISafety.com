// Keeping the Queue page's items up to date by themselves (Bryce, 22 Dec
// 2026, on a Reject refused because the item had changed: "Surely the
// listing should be just updated, meaning that when I get to it, it's up to
// date, and so no failure ever happens").
//
// The page reads the whole list once a minute and when its tab comes back
// into view. On top of that, an item is read again the moment it is opened
// (its row, and the record behind it), and the open item's record is read
// again with every read of the list. All of it goes on quietly: what the
// page shows stays up, counts as read, and is only replaced when something
// did change.
//
// Pure, so the rules can be tested; the page keeps the state.

import { stableJson } from './queue-suggest'

/** How long a read is taken as the item as it is now (ms): walking back and
 *  forth between two items reads neither again. */
export const FRESH_MS = 5000

/** How long an item stays open before it is read again (ms): walking
 *  through the list with W reads only the ones he stops at. */
export const OPENED_MS = 150

/** Whether something last read at `readAt` (null: never) is to be read
 *  again. */
export function dueAgain(
  readAt: number | null | undefined,
  now: number
): boolean {
  return readAt == null || now - readAt > FRESH_MS
}

/** What the page holds of a row, as far as this file looks at it. */
interface HeldRow {
  id: string
  edits?: Record<string, unknown> | null
  leftOut?: string[] | null
}

/** The items whose saved edits (or left-out fields) read differently now
 *  than when the page last read them. The page's draft of one is made again
 *  from the row, or it would go on showing the old ones; except for an item
 *  this page has itself edited (`own`), whose draft is what is on its way to
 *  the row, or was a moment ago. */
export function movedEdits(
  before: readonly HeldRow[],
  now: readonly HeldRow[],
  own: ReadonlySet<string>
): string[] {
  const was = new Map(before.map(i => [i.id, i]))
  const print = (i: HeldRow) => stableJson([i.edits ?? {}, i.leftOut ?? []])
  return now
    .filter(i => {
      const old = was.get(i.id)
      return old !== undefined && !own.has(i.id) && print(old) !== print(i)
    })
    .map(i => i.id)
}
