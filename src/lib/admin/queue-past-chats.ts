// Past decisions under "Fable chats" (Bryce, 1 Dec 2026: "When I start a
// chat with Fable Review in queue and it's a past decision, it should still
// turn up under the Fable chat section so that I can go back to it and
// don't just lose it").
//
// An open item sits in that section from its first Fable reply until it is
// decided. A decision chatted on afterwards sits there only until its reply
// is read (Bryce, the same day: "make it disappear after the chat has been
// read instead of waiting a week"): while Fable is answering on it, and
// while a reply that came after the decision is unread. So a chat from
// before the decision never brings an item back, and reading the reply, a
// Reopen (a reopened item is open, and joins as any open one does) or
// clearing its chat takes it out.
//
// A teammate's suggestion waiting with Bryce counts the same way, from
// when it was suggested, and goes back under "With Bryce" once its reply
// is read. And a decision or suggestion pressed while Fable was still
// replying counts from when it was pressed, not from when it went through:
// it waits for the reply to end (queue-chat-replying.ts), so by the clock
// the reply it waited for came before it (Bryce, 7 Dec 2026: "a listing
// isn't coming under Fable Chat for Rob when he accepts/declines it while
// Fable is still responding"). The browser keeps how long each waited, a
// length of time, so its own clock being off does not matter.

/** What the Mac says of one item's chat (`/chat/status`). */
export type ChatStatusRow = { last?: string; answering?: boolean }

/** Whether the chat has something he has not seen: Fable answering now,
 *  or a reply newer than `seen` (the newest reply he has read there). */
function waiting(row: ChatStatusRow, seen: string | undefined): boolean {
  if (row.answering) return true
  const last = row.last ? Date.parse(row.last) : NaN
  if (!Number.isFinite(last)) return false
  const read = seen ? Date.parse(seen) : NaN
  return !Number.isFinite(read) || last > read
}

/** Whether a past decision belongs under "Fable chats": Fable is answering
 *  on it now, or replied after it was decided and that reply is unread.
 *  `decidedAt` is when it was decided (or suggested); a row with none
 *  (closed by a bot, taken out by the daily check) never joins. `heldMs`,
 *  how long this browser held the decision for a reply: it counts from
 *  that long before it went through, when it was pressed. */
export function pastChatJoins(
  decidedAt: string | null,
  row: ChatStatusRow | undefined,
  seen: string | undefined,
  heldMs = 0
): boolean {
  if (!row || !waiting(row, seen)) return false
  const decided = decidedAt ? Date.parse(decidedAt) : NaN
  if (!Number.isFinite(decided)) return false
  if (row.answering) return true
  const held = Number.isFinite(heldMs) && heldMs > 0 ? heldMs : 0
  return Date.parse(row.last ?? '') > decided - held
}

/** A decision this browser held for a Fable reply: how long it waited
 *  (`ms`), and when it went through by this browser's clock (`at`, epoch
 *  ms), only so old marks can go. */
export interface HeldMark {
  ms: number
  at: number
}
export type HeldMarks = Record<string, HeldMark>

/** How long a mark is kept: past it, the reply has long been read. */
export const HELD_KEEP_DAYS = 30

/** The marks worth keeping from what the browser saved: well formed, and
 *  gone through in the last HELD_KEEP_DAYS days. */
export function heldKept(saved: unknown, now: number): HeldMarks {
  const out: HeldMarks = {}
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return out
  const since = now - HELD_KEEP_DAYS * 24 * 60 * 60 * 1000
  for (const [id, mark] of Object.entries(saved)) {
    if (!mark || typeof mark !== 'object') continue
    const { ms, at } = mark as Record<string, unknown>
    if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) continue
    if (typeof at !== 'number' || !Number.isFinite(at) || at < since) continue
    out[id] = { ms, at }
  }
  return out
}

/** The chats worth reading the row of: on an item the page does not hold
 *  (the list it reads has only open rows and the last day's), with an
 *  unread reply or one being written. `seen` is the newest reply read per
 *  item; `asked` holds each id read before with the reply it was read for,
 *  and an id is read again only once a newer reply comes. At most `max`,
 *  the newest replies first. */
export function pastChatsToRead(
  rows: Record<string, ChatStatusRow>,
  held: Set<string>,
  seen: Record<string, string>,
  asked: Record<string, string>,
  max: number
): string[] {
  return Object.entries(rows)
    .filter(
      ([id, r]) =>
        !held.has(id) && waiting(r, seen[id]) && asked[id] !== askedMark(r)
    )
    .sort(([, a], [, b]) => ((a.last ?? '') < (b.last ?? '') ? 1 : -1))
    .slice(0, max)
    .map(([id]) => id)
}

/** What `asked` keeps for a row once it has been read. */
export function askedMark(row: ChatStatusRow | undefined): string {
  if (!row) return ''
  return row.answering ? `answering ${row.last ?? ''}` : (row.last ?? '')
}
