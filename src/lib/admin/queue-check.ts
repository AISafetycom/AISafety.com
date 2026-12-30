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
import { openSuggestion, standingBack, type ForBryce } from './queue-suggest'

/** What this reads of an item. */
export interface Checkable {
  type: string
  forBryce?: ForBryce | null
  ruleMark?: { own?: boolean } | null
}

/** A rule their own Fable chat did not draft: Bryce's to apply whatever is
 *  ticked, since the Mac takes it from nobody else. */
function rulesAreChecked(item: Checkable): boolean {
  return item.type === 'Rule' && !item.ruleMark?.own
}

/** Whether the tick is on: as they left it, else off, except on a suggestion
 *  Bryce sent back to be changed. That one was in his hands already, so it
 *  goes back to him unless they untick it. */
export function checkTicked(item: Checkable, ticked: boolean | null): boolean {
  return ticked ?? Boolean(standingBack(item.forBryce)?.suggested)
}

/** Whether the item offers the tick at all: not on a rule Bryce checks
 *  anyway, nor while a suggestion on it waits. */
export function canTickCheck(item: Checkable, mode: QueueMode): boolean {
  return (
    mode === 'choose' &&
    !rulesAreChecked(item) &&
    !openSuggestion(item.forBryce)
  )
}

/** How this person decides this item: 'edit' when their press decides it,
 *  'suggest' when it is a suggestion for Bryce to confirm. `ticked` is
 *  "Bryce checks first" as they left it on the item, null when untouched.
 *
 *  A rule their own Fable chat drafted is theirs to apply or turn down, even
 *  while Bryce checks their other decisions first (the API marks it
 *  `ruleMark.own`, queue-rule-edits.ts; since 7 Dec 2026). An item with a
 *  suggestion waiting is Bryce's until it is taken back, whoever made it. */
export function modeFor(
  item: Checkable | null | undefined,
  mode: QueueMode,
  ticked: boolean | null = null
): QueueMode {
  if (!item || !isTeammateMode(mode)) return mode
  if (mode === 'suggest') return item.ruleMark?.own ? 'edit' : 'suggest'
  return rulesAreChecked(item) ||
    openSuggestion(item.forBryce) ||
    checkTicked(item, ticked)
    ? 'suggest'
    : 'edit'
}

/** The tick as the browser keeps it past a reload (queue-kept-words.ts):
 *  'on', 'off', or nothing when it was never touched. */
export function tickToKeep(ticked: boolean | null): string {
  return ticked === null ? '' : ticked ? 'on' : 'off'
}

export function keptTick(kept: string): boolean | null {
  return kept === 'on' ? true : kept === 'off' ? false : null
}
