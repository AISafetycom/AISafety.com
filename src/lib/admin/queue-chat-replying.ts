// A chat reply under way on an item, and what the page does about it.
//
// Fable's chat can change what an item is about while it answers: the
// unpublished record of an addition, a change's proposed values, a rule's
// edits, the flag. A decision pressed while a reply is still being written
// would be made on a page the reply is about to overtake. So the page
// holds decisions on an item for as long as a reply for it is under way
// there, and reads the item again (the row and its record) when the reply
// ends, so what is decided next is what the chat left (28 Nov 2026).
//
// Held, not refused (2 Dec 2026, Bryce: "change it so that I can decide on
// an item even when Fable is still replying, as long as it doesn't break
// anything"). A decision pressed while the reply is under way waits on the
// page and goes through once the reply has ended, made on what he saw: the
// page reads the item again first, and when the reply changed it (its
// verdict, its reasons, or what the decision is made on, queue-shown.ts)
// the decision is not made and the item comes back to him. So nothing the
// reply does lands after the decision, and nothing is decided on an item
// the reply rewrote. While it waits, the page asks the chat itself whether
// a reply is under way there (`waitStep`), since a panel he has left keeps
// its old word.
//
// "Under way" is what this page can see: its own chat panel for the item
// (sending, streaming, a reply the server is still writing after a reload,
// messages waiting their turn), and for the owner the Mac's word on which
// items Fable is answering, which also covers a reply that carries on
// after he moved to another item.
//
// Pure, so the rules can be tested; the page keeps the state.

/** What a chat panel knows of its own thread. */
export interface PanelState {
  /** The thread has been read (or could not be): until then the panel
   *  does not know whether a reply is still being written. */
  loaded: boolean
  /** A message of this page's is being sent or its reply streamed. */
  busy: boolean
  /** The server is still answering an earlier message, or holds some. */
  pending: boolean
  /** Messages typed here that wait for the reply ahead of them. */
  queued: number
}

/** Whether a reply is under way in this panel; null while it cannot tell
 *  yet (its thread is still loading), which changes nothing. */
export function panelReplying(s: PanelState): boolean | null {
  if (s.busy || s.queued > 0) return true
  if (!s.loaded) return null
  return s.pending
}

/** Each item's chat panel's last word on whether a reply is under way in
 *  it. A panel that closes mid-reply leaves its "yes" behind (he moved on,
 *  the reply carries on): it says again when he comes back. One that
 *  closes with nothing under way takes its word with it, so the Mac's word
 *  counts for that item again. */
export type Replying = Readonly<Record<string, boolean>>

/** The words after one panel spoke: yes, no, or null for "gone, with
 *  nothing under way". The same object when nothing changed, so the page
 *  does not draw again for it. */
export function withPanelWord(
  prev: Replying,
  id: string,
  on: boolean | null
): Replying {
  if (on === null) {
    if (!(id in prev)) return prev
    const next = { ...prev }
    delete next[id]
    return next
  }
  return prev[id] === on ? prev : { ...prev, [id]: on }
}

/** The Mac's word on each item's chat: whether Fable is answering there
 *  now (and when it last answered, which is not looked at here). */
export type Answering = Readonly<
  Record<string, { answering?: boolean; last?: string } | undefined>
>

/** Whether decisions on this item wait. Its own panel's word comes first:
 *  it reads the thread itself and knows the moment a reply ends, where the
 *  Mac's word is asked only every few seconds. With no word from a panel
 *  (the item is not open, or its thread is still loading), the Mac's word
 *  on whether Fable is answering there. */
export function holdsDecisions(
  id: string,
  panels: Replying,
  answering: Answering
): boolean {
  const word = panels[id]
  return word === undefined ? Boolean(answering[id]?.answering) : word
}

/** The ids held in `before` and no longer in `now`: their reply has
 *  ended, and the page reads each of them again. */
export function repliesEnded(
  before: ReadonlySet<string>,
  now: ReadonlySet<string>
): string[] {
  return [...before].filter(id => !now.has(id))
}

/** Every id that holds decisions now. */
export function heldIds(panels: Replying, answering: Answering): Set<string> {
  const out = new Set<string>()
  for (const id of new Set([
    ...Object.keys(panels),
    ...Object.keys(answering),
  ])) {
    if (holdsDecisions(id, panels, answering)) out.add(id)
  }
  return out
}

/** Said beside the buttons while a reply is under way. */
export const REPLY_HOLDS_SHORT = 'Fable is still replying'

/** The same in full, as that note's tooltip. */
export const REPLY_HOLDS =
  'Fable is still replying. A decision now goes through when the reply is done, unless the reply changes this item.'

/** What a decision pressed mid-reply was made on, as the page showed it. */
export interface Seen {
  verdict: string | null
  /** Fable's reasons, one a line. */
  reasons: string
  /** The fingerprint the decision goes with (queue-shown.ts): an
   *  addition's record as the page read it, or a change's changes, a
   *  rule's edits. Null when the page had none to compare. */
  shown: string | null
}

/** Once the reply has ended: make the decision, or not, because the reply
 *  changed the item, or because the page could not read it again. */
export type AfterReply = 'decide' | 'changed' | 'unread'

/** Whether a decision that waited for a reply goes through. `before` is
 *  the item as he decided it; `after` as it reads now the reply has ended
 *  (null: the read failed). Only what the item had a fingerprint of is
 *  compared on it: a read that comes back without one, when there was one
 *  before, cannot say it is unchanged. */
export function afterReply(before: Seen, after: Seen | null): AfterReply {
  if (!after) return 'unread'
  if ((before.verdict ?? '') !== (after.verdict ?? '')) return 'changed'
  if (before.reasons !== after.reasons) return 'changed'
  if (before.shown !== null) {
    if (after.shown === null) return 'unread'
    if (after.shown !== before.shown) return 'changed'
  }
  return 'decide'
}

/** How long a waiting decision's item must stay quiet: two answers from
 *  the chat at least this far apart, and none between them, saying no
 *  reply is under way there. One is not enough: a message waiting its turn
 *  behind the reply that just ended starts a moment later. */
export const QUIET_MS = 2500

/** For each waiting item, the time of the first of its quiet answers in a
 *  row. */
export type QuietMarks = Readonly<Record<string, number>>

/** The chat's last answer on an item: whether a reply is under way there
 *  (null: it did not answer, which counts as under way), and when. */
export interface ChatAnswer {
  underWay: boolean | null
  at: number
}

/** One look at the items whose decisions wait, with the chat's last
 *  answer on each (none yet: undefined). Returns the new marks and the
 *  items whose decisions go now; those leave the marks. */
export function waitStep(
  marks: QuietMarks,
  ids: readonly string[],
  answer: (id: string) => ChatAnswer | undefined
): { marks: QuietMarks; due: string[] } {
  const next: Record<string, number> = {}
  const due: string[] = []
  for (const id of ids) {
    const a = answer(id)
    if (!a || a.underWay !== false) continue
    const since = marks[id] ?? a.at
    if (a.at - since >= QUIET_MS) due.push(id)
    else next[id] = since
  }
  return { marks: next, due }
}
