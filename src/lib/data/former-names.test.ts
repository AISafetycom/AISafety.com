import { describe, expect, it } from 'vitest'
import { formerNamesFor } from './former-names'

describe('formerNamesFor', () => {
  const former = new Map([
    ['rec1', ['Atlas Computing', 'Atlas']],
    ['rec2', ['Old Name']],
  ])

  it("returns a listing's old names", () => {
    expect(formerNamesFor(former, 'rec2', 'New Name')).toEqual(['Old Name'])
  })

  it('leaves out a name the listing has again today', () => {
    expect(formerNamesFor(former, 'rec1', 'atlas', null)).toEqual([
      'Atlas Computing',
    ])
  })

  it('is undefined when nothing is left', () => {
    expect(formerNamesFor(former, 'rec3', 'Anything')).toBeUndefined()
    expect(
      formerNamesFor(new Map([['rec4', ['A']]]), 'rec4', 'A')
    ).toBeUndefined()
  })
})
