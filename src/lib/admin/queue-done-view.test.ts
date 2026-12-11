import { describe, expect, it } from 'vitest'
import { leavesDoneView } from './queue-done-view'

describe('leavesDoneView', () => {
  it('goes back to the queue when the Done today list has emptied', () => {
    expect(
      leavesDoneView({ showDone: true, doneCount: 0, decisionOpen: false })
    ).toBe(true)
  })

  it('keeps a decision open though the list holds nothing', () => {
    // A decision opened from "From Bryce" on a day with none decided yet.
    expect(
      leavesDoneView({ showDone: true, doneCount: 0, decisionOpen: true })
    ).toBe(false)
  })

  it('stays while the list has decisions', () => {
    expect(
      leavesDoneView({ showDone: true, doneCount: 3, decisionOpen: false })
    ).toBe(false)
    expect(
      leavesDoneView({ showDone: true, doneCount: 3, decisionOpen: true })
    ).toBe(false)
  })

  it('does nothing while the queue is what shows', () => {
    expect(
      leavesDoneView({ showDone: false, doneCount: 0, decisionOpen: false })
    ).toBe(false)
  })
})
