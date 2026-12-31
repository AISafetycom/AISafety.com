/*
  "Bryce checks when asked" (30 December 2026): a teammate with the 'choose'
  grant (access.ts) decides changes to listings themselves, and on one they
  are unsure about ticks "Bryce checks first" (C). Their decision on that item
  is then a suggestion, saved, shown and confirmed exactly as with the
  'suggest' grant (queue-suggest.ts). Bryce: "Rob can publish changes
  directly, but he should have an option of having his decision checked by me
  before it goes live if he's unsure about a particular flag."

  Changes only. Every decision on an addition is a suggestion, with no tick
  to set (Bryce, 31 Dec 2026: "The box was meant to be changes only, not
  additions"; for the grant's first day additions went live directly too).

  This module says which of the two a press on an item is, so the page's
  buttons, keys and list all agree. The site checks the grant again on every
  press (/api/admin/queue, decide).

  Dependency-free, so the page and the tests share it.
*/

import { isTeammateMode, type QueueMode } from './access'
import type { RuleTesting } from './queue-rule-tested'
import {
  CHECKER_NAME,
  openSuggestion,
  standingBack,
  type ForBryce,
} from './queue-suggest'

/** What this reads of an item. */
export interface Checkable {
  type: string
  forBryce?: ForBryce | null
}

/** Whether every decision of this person's on the item is a suggestion, with
 *  nothing to tick: on any item with the 'suggest' grant, on an addition with
 *  'choose'. */
export function alwaysChecked(
  item: Pick<Checkable, 'type'>,
  mode: QueueMode | null
): boolean {
  return mode === 'suggest' || (mode === 'choose' && item.type === 'Add')
}

/** Whether the tick is on: as they left it, else off, except on a suggestion
 *  Bryce sent back to be changed. That one was in his hands already, so it
 *  goes back to him unless they untick it. */
export function checkTicked(item: Checkable, ticked: boolean | null): boolean {
  return ticked ?? Boolean(standingBack(item.forBryce)?.suggested)
}

/** Whether the item offers the tick at all: only on a change. An addition is
 *  always checked, and a rule only Bryce decides. Nor while a suggestion on
 *  it waits. */
export function canTickCheck(item: Checkable, mode: QueueMode): boolean {
  return (
    mode === 'choose' &&
    item.type === 'Change' &&
    !openSuggestion(item.forBryce)
  )
}

/** How this person decides this item: 'edit' when their press decides it,
 *  'suggest' when it is a suggestion for Bryce to confirm, 'view' when it is
 *  not theirs to touch. `ticked` is "Bryce checks first" as they left it on
 *  the item, null when untouched.
 *
 *  A rule is view-only to a teammate, one their own Fable chat drafted too
 *  (Bryce, 30 Dec 2026: "Rob doesn't need to do the rules at all. He can
 *  view them, but basically can't make any changes to them. Except perhaps
 *  add a note"). The note is Ask Bryce under another name. A suggestion on
 *  one from before that is still theirs to take back. An item with a
 *  suggestion waiting is Bryce's until it is taken back. */
export function modeFor(
  item: Checkable | null | undefined,
  mode: QueueMode,
  ticked: boolean | null = null
): QueueMode {
  if (!item || !isTeammateMode(mode)) return mode
  if (openSuggestion(item.forBryce)) return 'suggest'
  if (item.type === 'Rule') return 'view'
  return alwaysChecked(item, mode) || checkTicked(item, ticked)
    ? 'suggest'
    : 'edit'
}

/** What a teammate may still do on a rule: leave Bryce a note, take back
 *  what they sent, or clear his answer (withdraw does both). */
const RULE_ACTIONS = new Set(['ask', 'withdraw'])

/** Whether the site refuses this action from this person: anything on a
 *  rule but a note, for a teammate. */
export function ruleRefuses(
  item: Checkable,
  mode: QueueMode | null,
  action: string
): boolean {
  return (
    item.type === 'Rule' && isTeammateMode(mode) && !RULE_ACTIONS.has(action)
  )
}

/** Hide? takes a live listing off the site at once, which is a decision:
 *  not for someone whose decisions are all suggestions. */
export const HIDE_REFUSAL = `${CHECKER_NAME} checks your decisions first, so nothing was hidden. Ask ${CHECKER_NAME} to hide it.`

/** Why the site takes no decision from them on an item that is always
 *  checked: an old tab, whose button still said Publish. */
export function checkedRefusal(mode: QueueMode | null): string {
  const what =
    mode === 'choose' ? 'every addition first' : 'your decisions first'
  return `${CHECKER_NAME} checks ${what}, so nothing was decided. Reload the page, then send it as a suggestion.`
}

export const RULE_REFUSAL = `Only ${CHECKER_NAME} changes rules, so nothing was changed. You can leave a note on it.`

/** What a rule says to a teammate where the buttons would be. One that
 *  waits for the decision on its item, or for its test, isn't on Bryce's
 *  page yet. A note puts one that waits for its item there, once it is
 *  tested (queue-rule-held.ts, queue-rule-tested.ts). */
export function ruleViewNote(item: {
  ruleHeld?: boolean
  ruleTesting?: RuleTesting
}): string {
  if (item.ruleHeld) {
    return `${CHECKER_NAME} gets it once its item is decided, or as soon as you leave a note.`
  }
  if (item.ruleTesting === 'hidden') {
    return `${CHECKER_NAME} gets it once it is tested on past decisions.`
  }
  return `Only ${CHECKER_NAME} changes rules.`
}

/** The tick as the browser keeps it past a reload (queue-kept-words.ts):
 *  'on', 'off', or nothing when it was never touched. */
export function tickToKeep(ticked: boolean | null): string {
  return ticked === null ? '' : ticked ? 'on' : 'off'
}

export function keptTick(kept: string): boolean | null {
  return kept === 'on' ? true : kept === 'off' ? false : null
}
