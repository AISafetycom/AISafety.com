import { describe, expect, it } from 'vitest'
import {
  asideOf,
  backSince,
  keptWeeks,
  laterUntil,
  reviewAgainAt,
  weeksOf,
  weeksTyped,
  weeksWord,
} from './queue-later'

const NOW = Date.parse('2026-10-08T18:00:00.000Z')

describe('weeksOf', () => {
  it('takes whole weeks from 1 to 52', () => {
    expect(weeksOf(1)).toBe(1)
    expect(weeksOf(52)).toBe(52)
  })
  it('refuses anything else', () => {
    for (const v of [0, -1, 53, 1.5, NaN, '3', null, undefined, {}]) {
      expect(weeksOf(v)).toBeNull()
    }
  })
})

describe('weeksTyped', () => {
  it('reads the box', () => {
    expect(weeksTyped('6')).toBe(6)
    expect(weeksTyped(' 12 ')).toBe(12)
  })
  it('is null until it is a number of weeks', () => {
    for (const t of ['', '0', '53', '99', '1.5', '-2', 'two', '100']) {
      expect(weeksTyped(t)).toBeNull()
    }
  })
})

describe('keptWeeks', () => {
  it('keeps nothing for one week, or for no number of weeks', () => {
    expect(keptWeeks(1)).toEqual({})
    expect(keptWeeks(undefined)).toEqual({})
    expect(keptWeeks(80)).toEqual({})
    expect(keptWeeks(3)).toEqual({ weeks: 3 })
  })
})

describe('weeksWord', () => {
  it('says it as the page does', () => {
    expect(weeksWord()).toBe('a week')
    expect(weeksWord(1)).toBe('a week')
    expect(weeksWord(3)).toBe('3 weeks')
  })
})

describe('reviewAgainAt', () => {
  it('is that many weeks on, a week when none is given', () => {
    expect(reviewAgainAt(NOW)).toBe('2026-10-15T18:00:00.000Z')
    expect(reviewAgainAt(NOW, 3)).toBe('2026-10-29T18:00:00.000Z')
  })
})

describe('laterUntil', () => {
  const at = '2026-10-15T18:00:00.000Z'
  it('holds an open item until its date', () => {
    expect(laterUntil({ status: 'Pending', reviewAgainOn: at }, NOW)).toBe(at)
    expect(laterUntil({ status: 'Failed', reviewAgainOn: at }, NOW)).toBe(at)
  })
  it('lets it back once the date has come', () => {
    expect(
      laterUntil(
        { status: 'Pending', reviewAgainOn: at },
        Date.parse('2026-10-15T18:00:00.000Z')
      )
    ).toBeNull()
  })
  it('ignores a decided item, and one never set aside', () => {
    expect(laterUntil({ status: 'Applied', reviewAgainOn: at }, NOW)).toBeNull()
    expect(
      laterUntil({ status: 'Pending', reviewAgainOn: null }, NOW)
    ).toBeNull()
    expect(
      laterUntil({ status: 'Pending', reviewAgainOn: 'not a date' }, NOW)
    ).toBeNull()
  })
})

describe('asideOf', () => {
  const set = '2026-10-08T18:00:00.000Z'
  it('reads the weeks off its History line', () => {
    expect(
      asideOf(reviewAgainAt(NOW, 5), [{ at: set, did: 'later', weeks: 5 }])
    ).toEqual({ since: set, weeks: 5 })
  })
  it('takes the line that ends on the date, not an earlier or undone one', () => {
    expect(
      asideOf(reviewAgainAt(NOW, 2), [
        { at: '2026-09-01T09:00:00.000Z', did: 'later' },
        { at: '2026-10-08T17:00:00.000Z', did: 'later', weeks: 8 },
        { at: '2026-10-08T17:01:00.000Z', did: 'undo' },
        { at: set, did: 'later', weeks: 2 },
        { at: '2026-10-09T09:00:00.000Z', did: 'note' },
      ])
    ).toEqual({ since: set, weeks: 2 })
  })
  it('reads a line from before the weeks were kept, stamped just apart', () => {
    expect(
      asideOf('2026-10-15T18:00:02.500Z', [{ at: set, did: 'later' }])
    ).toEqual({ since: set, weeks: 1 })
  })
  it('is a week before the date when no line says', () => {
    const week = { since: set, weeks: 1 }
    expect(asideOf('2026-10-15T18:00:00.000Z')).toEqual(week)
    expect(asideOf('2026-10-15T18:00:00.000Z', [])).toEqual(week)
    expect(
      asideOf('2026-10-15T18:00:00.000Z', [
        { at: '2026-08-01T09:00:00.000Z', did: 'later' },
      ])
    ).toEqual(week)
  })
})

describe('backSince', () => {
  const due = '2026-10-15T18:00:00.000Z'
  const set = { since: '2026-10-08T18:00:00.000Z', weeks: 1 }
  const after = Date.parse('2026-10-16T09:00:00.000Z')
  it('is when it was set aside, once the worker let it back', () => {
    expect(
      backSince(
        { status: 'Pending', reviewAgainOn: null, cameBackOn: due },
        after
      )
    ).toEqual(set)
  })
  it('says the same before the worker gets there', () => {
    expect(
      backSince(
        { status: 'Pending', reviewAgainOn: due, cameBackOn: null },
        after
      )
    ).toEqual(set)
  })
  it('knows a longer wait from its History', () => {
    const history = [{ at: '2026-09-17T18:00:00.000Z', did: 'later', weeks: 4 }]
    const four = { since: '2026-09-17T18:00:00.000Z', weeks: 4 }
    for (const dates of [
      { reviewAgainOn: null, cameBackOn: due },
      { reviewAgainOn: due, cameBackOn: null },
    ]) {
      expect(
        backSince({ status: 'Pending', ...dates, history }, after)
      ).toEqual(four)
    }
  })
  it('is null while it is still set aside, even after an earlier return', () => {
    expect(
      backSince(
        {
          status: 'Pending',
          reviewAgainOn: '2026-10-22T18:00:00.000Z',
          cameBackOn: due,
        },
        after
      )
    ).toBeNull()
  })
  it('ignores a decided item, and one never set aside', () => {
    expect(
      backSince(
        { status: 'Rejected', reviewAgainOn: null, cameBackOn: due },
        after
      )
    ).toBeNull()
    expect(
      backSince(
        { status: 'Pending', reviewAgainOn: null, cameBackOn: null },
        after
      )
    ).toBeNull()
  })
})
