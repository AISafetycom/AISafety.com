/*
  Whose Gmail a draft is in (Bryce, 29 Dec 2026). The Mac saves the drafts
  for Rob's items in Rob's own mailbox and marks the block `mailbox: "rob"`
  (~/Queue robmail.py); every other draft goes to Bryce's Gmail, with no mark
  or `mailbox: "bryce"`. The page said only "in Gmail", so either of them
  could look for a draft that was in the other's.

  Dependency-free but for the names, so the page and the server share it.
*/

import { CHECKER_NAME } from './access'

export type DraftBox = 'rob' | 'bryce'

/** Pure: the mailbox a saved draft is in, from the block the Mac wrote. */
export function draftBoxOf(block: unknown): DraftBox {
  const marked =
    typeof block === 'object' &&
    block !== null &&
    (block as Record<string, unknown>).mailbox === 'rob'
  return marked ? 'rob' : 'bryce'
}

const NAME: Record<DraftBox, string> = { rob: 'Rob', bryce: CHECKER_NAME }

/** Pure: whether the mailbox is the viewer's own. `me` is their name as
 *  their decisions are kept (queue-history.ts). */
export function isOwnGmail(box: DraftBox, me: string | null): boolean {
  const first = (me ?? '').trim().split(/\s+/)[0].toLowerCase()
  return first === NAME[box].toLowerCase()
}

/** Pure: who has to send a draft, when that is not the reader: "Rob". */
export function otherSender(box: DraftBox, me: string | null): string | null {
  return isOwnGmail(box, me) ? null : NAME[box]
}

/** Pure: "your Gmail", "Rob’s Gmail" or "Bryce’s Gmail". */
export function whoseGmail(box: DraftBox, me: string | null): string {
  return isOwnGmail(box, me) ? 'your Gmail' : `${NAME[box]}’s Gmail`
}

// What the Mac's agent answers once it has saved a draft (~/Queue
// actions.py, saved_where): "Draft saved in Gmail for …" is Bryce's own.
const SAVED_NOW = /^Draft saved in (Rob['’]s )?Gmail/

/** Pure: whose Gmail a draft just saved is in, from the agent's answer;
 *  `was` when it does not say ("Draft already saved in Gmail"). */
export function boxSaid(detail: string, was: DraftBox): DraftBox {
  const said = SAVED_NOW.exec(detail)
  return said ? (said[1] ? 'rob' : 'bryce') : was
}

/** Pure: that answer for its reader, the owner, whose agent it is. */
export function savedLine(detail: string): string {
  return detail.replace(/^Draft saved in Gmail/, 'Draft saved in your Gmail')
}
