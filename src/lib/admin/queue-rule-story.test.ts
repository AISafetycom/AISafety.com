import { describe, expect, it } from 'vitest'
import { originButtonLabel, ruleOriginOf } from './queue-rule-story'

const A = 'recAAAAAAAAAAAAAA'
const B = 'recBBBBBBBBBBBBBB'
const C = 'recCCCCCCCCCCCCCC'
const D = 'recDDDDDDDDDDDDDD'

describe('ruleOriginOf', () => {
  it('reads the story the Mac wrote', () => {
    expect(
      ruleOriginOf({
        story: {
          text: ' We turned down its talk. ',
          row: A,
          listing: 'Example Group',
          page: '/communities',
          at: '2026-12-11T05:00:00Z',
        },
        based_on: [B],
      })
    ).toEqual({
      text: 'We turned down its talk.',
      row: A,
      listing: 'Example Group',
      page: '/communities',
    })
  })

  it('finds the item before the story is written, in the Mac’s order', () => {
    expect(
      ruleOriginOf({
        instant: { from: A, listing: 'From the decision', page: '/map' },
        bryce_applies: { rows: [B] },
        based_on: [C],
      })
    ).toEqual({
      text: null,
      row: A,
      listing: 'From the decision',
      page: '/map',
    })
    expect(
      ruleOriginOf({ bryce_applies: { rows: [B] }, based_on: [C] })?.row
    ).toBe(B)
    expect(ruleOriginOf({ based_on: ['nope', C, D] })?.row).toBe(C)
  })

  it('a story with no item still names the one the rule names', () => {
    expect(
      ruleOriginOf({ story: { text: 'Words.', row: null }, based_on: [C] })
    ).toEqual({ text: 'Words.', row: C, listing: null, page: null })
  })

  it('never takes anything but a record id as the item', () => {
    expect(
      ruleOriginOf({
        story: { text: 'Words.', row: 'javascript:alert(1)' },
        bryce_applies: { rows: ['rec1'] },
        based_on: ['#recAAAAAAAAAAAAAA'],
      })?.row
    ).toBeNull()
  })

  it('is null with neither words nor an item', () => {
    expect(ruleOriginOf({ story: { text: '  ' } })).toBeNull()
    expect(ruleOriginOf({})).toBeNull()
    expect(ruleOriginOf(null)).toBeNull()
    expect(ruleOriginOf('text')).toBeNull()
  })
})

describe('originButtonLabel', () => {
  it('names the listing when it is known', () => {
    expect(
      originButtonLabel({ text: null, row: A, listing: 'LISA', page: null })
    ).toBe('Open “LISA” in the Queue')
    expect(
      originButtonLabel({ text: null, row: A, listing: null, page: null })
    ).toBe('Open the item it came from')
  })
})
