import { describe, expect, it } from 'vitest'
import { matchSuggestions } from './suggestions'

const list = [
  { value: 'Global EA Summit' },
  { value: 'EA Summit: Paris 2026' },
  { value: 'Teams summit' },
  { value: 'EA Summit: Boston 2026', detail: 'Events' },
]

describe('matchSuggestions', () => {
  it('puts names starting with the text first, then word starts, then the rest', () => {
    const names = [
      { value: 'Teamsummit' },
      { value: 'Global EA Summit' },
      { value: 'Summit Series' },
    ]
    expect(matchSuggestions(names, 'summit').map(s => s.value)).toEqual([
      'Summit Series',
      'Global EA Summit',
      'Teamsummit',
    ])
  })

  it('ignores case and spaces at the ends', () => {
    expect(matchSuggestions(list, '  ea sum ').map(s => s.value)).toEqual([
      'EA Summit: Paris 2026',
      'EA Summit: Boston 2026',
      'Global EA Summit',
    ])
  })

  it('keeps the detail line', () => {
    expect(matchSuggestions(list, 'boston')).toEqual([
      { value: 'EA Summit: Boston 2026', detail: 'Events' },
    ])
  })

  it('ignores accents and the dots in initials', () => {
    const cities = [{ value: 'Zürich' }, { value: 'Washington D.C., USA' }]
    expect(matchSuggestions(cities, 'zurich')).toEqual([cities[0]])
    expect(matchSuggestions(cities, 'washington dc')).toEqual([cities[1]])
  })

  it('shows 8 at most, and nothing for an empty box', () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ value: `City ${i}` }))
    expect(matchSuggestions(many, 'city')).toHaveLength(8)
    expect(matchSuggestions(many, '  ')).toEqual([])
  })

  it('shows them all with showAll', () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ value: `City ${i}` }))
    expect(matchSuggestions(many, 'city', true)).toHaveLength(12)
    expect(matchSuggestions(many, '', true)).toEqual(many)
  })
})
