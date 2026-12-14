// When the Queue page leaves the decisions view by itself. Pure, for the
// tests.

export interface DoneView {
  /** The decisions view is up: the Done today list, or one decision opened
   *  from it, from "Fable chats" or from "From Bryce". */
  showDone: boolean
  /** How many decisions the Done today list holds. */
  doneCount: number
  /** One decision is open on the detail pane, in place of the list. */
  decisionOpen: boolean
}

/** Whether to go back to the queue: the Done today list is what shows and
 *  it has emptied, as midnight does to it. An open decision stays. One
 *  opened from "From Bryce" is never in that list, so on a day with no
 *  decisions yet the page closed it the moment it opened and put the first
 *  waiting item in focus instead (Rob, 11 Dec 2026). */
export function leavesDoneView(v: DoneView): boolean {
  return v.showDone && v.doneCount === 0 && !v.decisionOpen
}
