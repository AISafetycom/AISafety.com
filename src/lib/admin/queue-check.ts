/*
  "Bryce checks when asked" (30 December 2026): a teammate with the 'choose'
  grant (access.ts) decides Queue items themselves, and on one they are
  unsure about ticks "Bryce checks first" (C). Their decision on that item is
  then a suggestion, saved, shown and confirmed exactly as with the 'suggest'
  grant (queue-suggest.ts). Bryce: "Rob can publish changes directly, but he
  should have an option of having his decision checked by me before it goes
  live if he's unsure about a particular flag."

  This module says which of the two a press on an item is, so the page's
  buttons, keys and list all agree. The site checks the grant again on every
  press (/api/admin/queue, decide).

  Dependency-free, so the page and the tests share it.
*/

import { isTeammateMode, type QueueMode } from './access'
import { ruleWaitNote } from './queue-rule-held'
import type { RuleTesting } from './queue-rule-tested'
import { openSuggestion, standingBack, type ForBryce } from './queue-suggest'

/** What this reads of an item. */
export interface Checkable {
  type: string
  forBryce?: ForBryce | null
  ruleMark?: { own?: boolean } | null
  ruleHeld?: boolean
  ruleTesting?: RuleTesting
}

/** A rule their own Fable chat drafted that Bryce's page doesn't list yet:
 *  it waits for the decision on its item, or for its test. A suggestion on
 *  it would sit where he can't see it, and nobody can apply it, so turning
 *  it down is theirs alone. */
function onlyTheirs(item: Checkable): boolean {
  return Boolean(item.ruleMark?.own) && ruleWaitNote(item) !== null
}

/** Whether the tick is on: as they left it, else off, except on a suggestion
 *  Bryce sent back to be changed. That one was in his hands already, so it
 *  goes back to him unless they untick it. */
export function checkTicked(item: Checkable, ticked: boolean | null): boolean {
  return ticked ?? Boolean(standingBack(item.forBryce)?.suggested)
}

/** Whether the item offers the tick at all: not on a rule, which Bryce
 *  checks anyway, nor while a suggestion on it waits. */
export function canTickCheck(item: Checkable, mode: QueueMode): boolean {
  return (
    mode === 'choose' && item.type !== 'Rule' && !openSuggestion(item.forBryce)
  )
}

/** How this person decides this item: 'edit' when their press decides it,
 *  'suggest' when it is a suggestion for Bryce to confirm. `ticked` is
 *  "Bryce checks first" as they left it on the item, null when untouched.
 *
 *  A rule is Bryce's to apply, one their own Fable chat drafted too: once
 *  they decide the listings themselves he would otherwise never see it
 *  (Bryce, 30 Dec 2026; from 7 Dec 2026 they applied their own chat's). An
 *  item with a suggestion waiting is his until it is taken back. */
export function modeFor(
  item: Checkable | null | undefined,
  mode: QueueMode,
  ticked: boolean | null = null
): QueueMode {
  if (!item || !isTeammateMode(mode)) return mode
  if (openSuggestion(item.forBryce)) return 'suggest'
  if (item.type === 'Rule') return onlyTheirs(item) ? 'edit' : 'suggest'
  return mode === 'suggest' || checkTicked(item, ticked) ? 'suggest' : 'edit'
}

/** The tick as the browser keeps it past a reload (queue-kept-words.ts):
 *  'on', 'off', or nothing when it was never touched. */
export function tickToKeep(ticked: boolean | null): string {
  return ticked === null ? '' : ticked ? 'on' : 'off'
}

export function keptTick(kept: string): boolean | null {
  return kept === 'on' ? true : kept === 'off' ? false : null
}
