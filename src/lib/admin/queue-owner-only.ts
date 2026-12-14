// The Queue items only the owner sees (4 December 2026).
//
// Bryce: "Now that it's both Rob and me in queue, we should make it so that
// when Comb finds something in my Discord DMs, it only shows on my side,
// not Rob's." A Discord item comes from the Mac's Discord intake
// (~/Queue/discord_intake.py): a message to Bryce himself, through his own
// Discord account (a DM, a group DM, a reply to him or a mention of him),
// answered by him pasting the reply as himself. So nobody else's Queue
// lists it, opens it, chats on it or acts on it. He no longer opens the
// Queue every day, so the Mac emails him when a new one comes in
// (~/Queue/discord_mail.py).
//
// The owner is the person whose Fable chat runs on his Mac
// (queue-team-chat.ts, chatOwners: QUEUE_CHAT_OWNERS, else the root admins).

import { chatOwners } from './queue-team-chat'
import { ROOT_ADMINS } from './users'

/** Whether only the owner sees this item. */
export function ownerOnly(item: { source: string }): boolean {
  return item.source === 'Discord'
}

/** The owners' addresses, lowercased. */
export function queueOwners(): Set<string> {
  return chatOwners(
    process.env.QUEUE_CHAT_OWNERS,
    ROOT_ADMINS.map(u => u.email)
  )
}

/** Whether this signed-in address is an owner's. */
export function isQueueOwner(email: string | null | undefined): boolean {
  return Boolean(email) && queueOwners().has((email ?? '').trim().toLowerCase())
}

/** The items this person may see: every one for an owner, all but the
 *  owner-only ones for anyone else. */
export function seenBy<T extends { source: string }>(
  items: T[],
  owner: boolean
): T[] {
  return owner ? items : items.filter(i => !ownerOnly(i))
}
