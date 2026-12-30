import { describe, expect, it } from 'vitest'
import { dueAgain, FRESH_MS, movedEdits, movedRecords } from './queue-fresh'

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

describe('the records to ask about again after a read of the list', () => {
  const row = (over: object = {}) => ({
    id: 'a',
    targetRecord: 'recA',
    fieldFlags: null,
    reviewedAt: '2026-12-30T01:00:00Z',
    history: [],
    ...over,
  })

  it('is none when nothing on the rows moved', () => {
    expect(movedRecords([row()], [row()]).size).toBe(0)
  })

  it('names the record behind a row whose field check, review or history moved', () => {
    for (const over of [
      { fieldFlags: { applied: ['Name'] } },
      { reviewedAt: '2026-12-30T02:00:00Z' },
      { history: [{ did: 'fix' }] },
    ]) {
      expect([...movedRecords([row()], [row(over)])]).toEqual(['recA'])
    }
  })

  it('leaves out a row that is new to the page, or about no listing', () => {
    expect(movedRecords([], [row()]).size).toBe(0)
    const none = { targetRecord: null }
    expect(
      movedRecords([row(none)], [row({ ...none, history: [1] })]).size
    ).toBe(0)
  })
})
