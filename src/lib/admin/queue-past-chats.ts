// Past decisions under "Fable chats" (Bryce, 1 Dec 2026: "When I start a
// chat with Fable Review in queue and it's a past decision, it should still
// turn up under the Fable chat section so that I can go back to it and
// don't just lose it").
//
// An open item sits in that section from its first Fable reply until it is
// decided. A decision chatted on afterwards sits there too: while Fable is
// answering on it, and for a week after its newest reply, as long as that
// reply came after the decision. So a chat from before the decision never
// brings an item back, a Reopen or a fresh decision takes it out (a
// reopened item is open, and joins as any open one does), and so does
// clearing its chat. The Mac keeps every thread it has ever had, hence the
// week: the section is for chats still going on, not an archive.

/** How long after Fable's newest reply a past decision stays. */
export const PAST_CHAT_DAYS = 7
const PAST_CHAT_MS = PAST_CHAT_DAYS * 24 * 60 * 60 * 1000

/** What the Mac says of one item's chat (`/chat/status`). */
export type ChatStatusRow = { last?: string; answering?: boolean }

/** Whether Fable's newest reply is recent enough to count, or Fable is
 *  answering now. */
function recent(row: ChatStatusRow, now: number): boolean {
  if (row.answering) return true
  const last = row.last ? Date.parse(row.last) : NaN
  return Number.isFinite(last) && now - last <= PAST_CHAT_MS
}

/** Whether a past decision belongs under "Fable chats": Fable is answering
 *  on it now, or replied after it was decided and less than a week ago.
 *  `decidedAt` is when it was decided; a row with none (closed by a bot,
 *  taken out by the daily check) never joins. */
export function pastChatJoins(
  decidedAt: string | null,
  row: ChatStatusRow | undefined,
  now: number
): boolean {
  if (!row || !recent(row, now)) return false
  const decided = decidedAt ? Date.parse(decidedAt) : NaN
  if (!Number.isFinite(decided)) return false
  if (row.answering) return true
  return Date.parse(row.last ?? '') > decided
}

/** The chats worth reading the row of: on an item the page does not hold
 *  (the list it reads has only open rows and the last day's), with a recent
 *  reply or one being written. `asked` holds each id read before with the
 *  reply it was read for; an id is read again only once a newer reply
 *  comes. At most `max`, the newest replies first. */
export function pastChatsToRead(
  rows: Record<string, ChatStatusRow>,
  held: Set<string>,
  asked: Record<string, string>,
  now: number,
  max: number
): string[] {
  return Object.entries(rows)
    .filter(
      ([id, r]) => !held.has(id) && recent(r, now) && asked[id] !== askedMark(r)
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
