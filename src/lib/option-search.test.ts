import { describe, expect, it } from 'vitest'
import { COUNTRIES, COUNTRY_ALIASES, isCountry } from './countries'
import { searchOptions } from './option-search'

const search = (query: string) =>
  searchOptions(COUNTRIES, query, COUNTRY_ALIASES)

describe('searchOptions', () => {
  it('keeps every option until something is typed', () => {
    expect(search('  ')).toEqual(COUNTRIES)
  })

  it('finds a country by the names people type for it', () => {
    expect(search('United States')).toEqual(['USA'])
    expect(search('united kingdom')).toEqual(['UK'])
    expect(search('England')).toEqual(['UK'])
    expect(search('UAE')).toEqual(['United Arab Emirates'])
    expect(search('Czech Republic')).toEqual(['Czechia'])
    expect(search('Holland')).toEqual(['Netherlands'])
  })

  it('ignores accents, both ways', () => {
    expect(search('Sao Tome')).toEqual(['São Tomé and Príncipe'])
    expect(search('Türkiye')).toEqual(['Turkey'])
    expect(search('Turkiye')).toEqual(['Turkey'])
    expect(search('côte d’ivoire')).toEqual(['Ivory Coast'])
  })

  it('matches on the option alone when there are no other names', () => {
    expect(searchOptions(['USA', 'UK'], 'england')).toEqual([])
    expect(searchOptions(['USA', 'UK'], 'us')).toEqual(['USA'])
  })

  it('has other names only for countries on the list', () => {
    expect(Object.keys(COUNTRY_ALIASES).filter(c => !isCountry(c))).toEqual([])
  })
})
