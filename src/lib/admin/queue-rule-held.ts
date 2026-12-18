// A rule from a teammate's Fable chat waits for the decision on the item it
// was proposed on (18 December 2026). Bryce: "Maybe rules should only come
// through after I have accepted the suggestion from Rob, in case I end up
// changing something. So before the rule is created, it should check that
// the rule agrees with what I end up deciding."
//
// The Mac holds it (Queue's held_rules.py, the same test as heldRuleOf):
// once the item is decided, it checks the rule against the decision, then
// lets it out by writing `instant` on it (it pops up at once, as a rule
// drafted from his decision does), or closes it when the decision went the
// other way. Until then only the teammate whose chat proposed it sees it,
// and nobody applies it: not even them, or the decision could no longer
// change it. They can still turn it down.
//
// Held = an open Rule whose `bryce_applies` mark holds a teammate's address
// (`chat`) and the item (`rows`, a row other than the rule itself: a rule
// the chat only rewrote is marked with its own row), and that has no
// `instant` block yet.

import { ownChatRule, ruleChatByOf, RULE_CHAT_BY } from './queue-rule-edits'

const RECORD_ID_RE = /^rec[A-Za-z0-9]{14}$/

/** What the card's bar says while Apply waits. */
export const HELD_RULE_NOTE =
  'Waits for the decision on its item, then is checked against it.'

/** What the site answers an Apply on a held rule. */
export const HELD_RULE_REFUSAL =
  'This rule waits for the decision on the item it came from. It can be applied once that item is decided.'

function isRecord(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === 'object' && !Array.isArray(v)
}

/** Whether a Queue row is a held rule: read from its Proposal, its own id,
 *  Type and Status. `owners`: an owner's own chat marks no rule, and the
 *  Mac never holds one that names an owner. */
export function heldRuleOf(
  row: { id: string; type: string | null; status: string | null },
  proposal: unknown,
  owners: ReadonlySet<string> = new Set()
): boolean {
  if (row.type !== 'Rule') return false
  if (row.status !== 'Pending' && row.status !== 'Revising') return false
  if (!isRecord(proposal) || isRecord(proposal.instant)) return false
  const mark = proposal.bryce_applies
  const by = ruleChatByOf(mark)
  if (!by || owners.has(by) || !isRecord(mark)) return false
  const rows = Array.isArray(mark.rows) ? mark.rows : []
  return rows.some(
    r => typeof r === 'string' && RECORD_ID_RE.test(r) && r !== row.id
  )
}

type Readable = {
  type?: string | null
  ruleHeld?: boolean
  [RULE_CHAT_BY]?: string | null
}

/** Whether this person may see the item: a held rule only by the teammate
 *  whose chat proposed it; everything else as before. */
export function seesRule(
  item: Readable,
  email: string | null | undefined
): boolean {
  return !item.ruleHeld || ownChatRule(item, email)
}

/** The items as this person's page gets them: held rules left out, but for
 *  the ones their own chat proposed. */
export function withoutHeldRules<T extends Readable>(
  items: T[],
  email: string | null | undefined
): T[] {
  return items.filter(i => seesRule(i, email))
}
