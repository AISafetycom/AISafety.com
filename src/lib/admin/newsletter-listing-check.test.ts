import { describe, expect, it } from 'vitest'
import {
  cameIn,
  whileChecking,
  withoutGone,
  type CheckState,
} from './newsletter-listing-check'

const groups = (...sections: string[]) =>
  sections.map(s => ({ cards: s.split('').map(key => ({ key })) }))
const ok = (keys: string): CheckState<{ key: string }> => ({
  status: 'ok',
  items: keys.split('').map(key => ({ key })),
})

describe('the listing check while it runs again', () => {
  it('keeps the last answer on the page, so Approve still asks for a tick', () => {
    const last = ok('SV')
    expect(whileChecking(last)).toBe(last)
  })
  it('says it is checking when there is no answer to keep', () => {
    expect(whileChecking(undefined)).toEqual({ status: 'loading' })
    expect(whileChecking({ status: 'error', error: 'slow' })).toEqual({
      status: 'loading',
    })
  })
})

describe('once a card has gone', () => {
  it('drops its warning and keeps the others', () => {
    expect(withoutGone(ok('SV'), groups('TV', 'X'))).toEqual(ok('V'))
  })
  it('changes nothing when every warned card is still there', () => {
    const last = ok('SV')
    expect(withoutGone(last, groups('V', 'ST'))).toBe(last)
    const failed: CheckState<{ key: string }> = { status: 'error', error: 'x' }
    expect(withoutGone(failed, groups('V'))).toBe(failed)
    expect(withoutGone(undefined, groups('V'))).toBeUndefined()
  })
})

describe('a card put back on another computer', () => {
  it('is noticed; one moved or removed isn’t one', () => {
    expect(cameIn(groups('AB'), groups('ABC'))).toBe(true)
    expect(cameIn(groups('AB', 'C'), groups('CB', 'A'))).toBe(false)
    expect(cameIn(groups('AB'), groups('A'))).toBe(false)
  })
})
