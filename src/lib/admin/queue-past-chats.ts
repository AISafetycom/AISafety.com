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
 *  `decidedAt` is when it was decided; a row with none (closed by a bot,
 *  taken out by the daily check) never joins. */
export function pastChatJoins(
  decidedAt: string | null,
  row: ChatStatusRow | undefined,
  seen: string | undefined
): boolean {
  if (!row || !waiting(row, seen)) return false
  const decided = decidedAt ? Date.parse(decidedAt) : NaN
  if (!Number.isFinite(decided)) return false
  if (row.answering) return true
  return Date.parse(row.last ?? '') > decided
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
