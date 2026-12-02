import { describe, expect, it } from 'vitest'
import { parseSubstackHistory } from './substack-export'

describe('parseSubstackHistory', () => {
  const good = {
    publication: 'aisafetyfunding',
    asOf: Date.parse('2026-10-08T08:00:00Z'),
    onList: 900,
    issues: [
      { t: Date.parse('2026-10-01T15:00:00Z'), n: 850 },
      { t: Date.parse('2026-09-24T15:00:00Z'), n: 840 },
    ],
  }

  it('accepts a history, its issues oldest first', () => {
    expect(parseSubstackHistory(good)?.issues.map(i => i.n)).toEqual([840, 850])
  })

  it('refuses anything else', () => {
    expect(parseSubstackHistory(null)).toBeNull()
    expect(parseSubstackHistory({ ...good, publication: 'other' })).toBeNull()
    expect(parseSubstackHistory({ ...good, issues: [] })).toBeNull()
    expect(
      parseSubstackHistory({ ...good, issues: [{ t: good.asOf, n: -1 }] })
    ).toBeNull()
    expect(
      parseSubstackHistory({ ...good, issues: [{ t: 'soon', n: 1 }] })
    ).toBeNull()
    expect(parseSubstackHistory({ ...good, onList: 1.5 })).toBeNull()
  })
})
