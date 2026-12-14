import { describe, expect, it } from 'vitest'

import type { ListingMatch } from './queue-listing'
import {
  FORMULA_WORDS_MAX,
  listingFormula,
  rankListings,
  wordPattern,
} from './queue-listing-search'

/** What Airtable's REGEX_MATCH does with a pattern, near enough: RE2's
 *  (?i) flag as JavaScript's i. */
function lets(pattern: string | null, text: string): boolean {
  if (!pattern) throw new Error('no pattern')
  return new RegExp(pattern.replace(/^\(\?i\)/, ''), 'iu').test(text)
}

describe('wordPattern', () => {
  it('lets through the word in any case, hyphens aside', () => {
    const p = wordPattern('cofounding')
    expect(lets(p, 'AI Safety Co-founding Sprint')).toBe(true)
    expect(lets(p, 'cofounding')).toBe(true)
    expect(lets(wordPattern('co-founder'), 'Cofounder matching')).toBe(true)
    expect(lets(p, 'founding')).toBe(false)
  })

  it('lets through accented letters for plain ones', () => {
    expect(lets(wordPattern('zurich'), 'Meetup in Zürich')).toBe(true)
    expect(lets(wordPattern('cafe'), 'Café')).toBe(true)
  })

  it('never writes a backslash or a quote', () => {
    for (const w of ['a"b', 'a\\b', 'a]b', 'a^b', 'c++', '(x)', '/events']) {
      const p = wordPattern(w) ?? ''
      expect(p).not.toMatch(/[\\"]/)
      expect(lets(p, w)).toBe(true)
    }
  })

  it('is null for a word of hyphens only', () => {
    expect(wordPattern('-')).toBeNull()
  })
})

describe('listingFormula', () => {
  it('needs every word in one of the fields, the longest first', () => {
    const f = listingFormula(['fldA', 'fldB'], ['ai', 'sprint'])
    const text = 'CONCATENATE({fldA},"  ",{fldB})'
    expect(f).toBe(
      `AND(REGEX_MATCH(${text},"${wordPattern('sprint')}"),` +
        `REGEX_MATCH(${text},"${wordPattern('ai')}"))`
    )
  })

  it('holds only the longest words', () => {
    const f = listingFormula(['fldA'], ['a', 'bb', 'ccc', 'dddd', 'eeeee'])
    expect(f.match(/REGEX_MATCH/g)).toHaveLength(FORMULA_WORDS_MAX)
    expect(f).not.toContain('"(?i)[aàáâãäåāăą]"')
  })

  it('lets nothing through for words of hyphens only', () => {
    expect(listingFormula(['fldA'], ['-'])).toBe('FALSE()')
  })
})

describe('rankListings', () => {
  const m = (over: Partial<ListingMatch>): ListingMatch => ({
    table: 'tblAAAAAAAAAAAAAA',
    record: 'recAAAAAAAAAAAAAA',
    page: '/events',
    name: 'B',
    state: 'published',
    inName: false,
    excerpt: null,
    ...over,
  })

  it('puts name matches first, then published, unpublished, hidden', () => {
    const ranked = rankListings([
      m({ name: 'Hidden', state: 'hidden' }),
      m({ name: 'Draft', state: 'unpublished' }),
      m({ name: 'Zed', state: 'published' }),
      m({ name: 'Live', state: 'published' }),
      m({ name: 'In name', state: 'hidden', inName: true }),
    ])
    expect(ranked.map(r => r.name)).toEqual([
      'In name',
      'Live',
      'Zed',
      'Draft',
      'Hidden',
    ])
  })
})
