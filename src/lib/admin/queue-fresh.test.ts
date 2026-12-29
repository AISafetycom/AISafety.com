import { describe, expect, it } from 'vitest'
import { dueAgain, FRESH_MS, movedEdits } from './queue-fresh'

describe('whether an item is read again as it opens', () => {
  it('is, when it was never read or some time ago', () => {
    expect(dueAgain(null, 1000)).toBe(true)
    expect(dueAgain(undefined, 1000)).toBe(true)
    expect(dueAgain(1000, 1000 + FRESH_MS + 1)).toBe(true)
  })
  it('is not, when it was just read', () => {
    expect(dueAgain(1000, 1000)).toBe(false)
    expect(dueAgain(1000, 1000 + FRESH_MS)).toBe(false)
  })
})

describe('the drafts to make again after a read', () => {
  const none = new Set<string>()
  const was = [
    { id: 'a', edits: { Name: 'A', Cost: 'Free' }, leftOut: [] },
    { id: 'b', edits: null },
  ]

  it('is none while the saved edits read the same', () => {
    const now = [
      { id: 'a', edits: { Cost: 'Free', Name: 'A' } },
      { id: 'b', edits: {}, leftOut: null },
    ]
    expect(movedEdits(was, now, none)).toEqual([])
  })

  it('is the items whose edits or left-out fields moved', () => {
    const now = [
      { id: 'a', edits: { Name: 'A', Cost: 'Free' }, leftOut: ['Cost'] },
      { id: 'b', edits: { Name: 'B' } },
    ]
    expect(movedEdits(was, now, none)).toEqual(['a', 'b'])
  })

  it('never an item this page has edited itself, nor a new one', () => {
    const now = [
      { id: 'a', edits: { Name: 'Older' } },
      { id: 'c', edits: { Name: 'New to the list' } },
    ]
    expect(movedEdits(was, now, new Set(['a']))).toEqual([])
  })
})
