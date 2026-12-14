import { describe, expect, it } from 'vitest'
import { reviewedAtOf, reviewedTitle } from './queue-reviewed'

describe('reviewedAtOf', () => {
  it('reads the last review time off the proposal', () => {
    expect(reviewedAtOf({ reviewed_at: '2026-09-09T10:00:00.000Z' })).toBe(
      '2026-09-09T10:00:00.000Z'
    )
  })

  it('takes an appeal review when it is newer', () => {
    const p = {
      reviewed_at: '2026-09-09T10:00:00.000Z',
      pushback: { reviewed: '2026-11-02T08:00:00Z' },
    }
    expect(reviewedAtOf(p)).toBe('2026-11-02T08:00:00Z')
    p.pushback.reviewed = '2026-08-01T08:00:00Z'
    expect(reviewedAtOf(p)).toBe('2026-09-09T10:00:00.000Z')
  })

  it('is null when nothing says', () => {
    expect(reviewedAtOf(null)).toBeNull()
    expect(reviewedAtOf({ kind: 'add' })).toBeNull()
    expect(reviewedAtOf({ reviewed_at: 'soon' })).toBeNull()
    expect(reviewedAtOf({ pushback: { reviewed: null } })).toBeNull()
  })
})

describe('reviewedTitle', () => {
  it('says the day, day first', () => {
    expect(reviewedTitle('2026-09-09T10:00:00.000Z')).toBe(
      'Fable last reviewed it on 9 September 2026'
    )
  })
})
