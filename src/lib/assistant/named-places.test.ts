import { describe, expect, it } from 'vitest'
import { namedPlacesLine, placesWithCommunities } from './named-places'
import type { Catalog, Listing } from './types'

const community = (
  id: string,
  name: string,
  location: string,
  activityLevel = 'Active'
): Listing => ({
  id: `community:${id}`,
  type: 'community',
  name,
  description: '',
  url: '#',
  pageUrl: '/communities',
  meta: { location, activityLevel },
})

const catalog: Catalog = {
  generatedAt: '2026-12-10',
  listings: [
    community('gh', 'AI Safety Ghana', 'Ghana'),
    community('pt1', 'AI Safety Portugal', 'Portugal'),
    community('pt2', 'Porto group', 'Porto, Portugal', 'Semi-active'),
    community('ber1', 'Berlin group one', 'Berlin, Germany'),
    community('ber2', 'Berlin group two', 'Berlin, Germany'),
    community('mun', 'Munich group', 'Munich, Germany'),
    community('ham', 'Hamburg group', 'Hamburg, Germany'),
    community('bonn', 'Bonn group', 'Bonn, Germany'),
    community('mtl', 'Montreal group', 'Montreal, Canada'),
    community('atx', 'Austin group', 'Austin, USA'),
    community('tr', 'Turkey group', 'Turkey'),
    community('uk', 'London group', 'London, UK'),
    community('ens', 'European network', 'Europe'),
    community('ma', 'Morocco group', 'Morocco', 'Inactive'),
    {
      id: 'job:x',
      type: 'job',
      name: 'A job in Ghana',
      description: '',
      url: '#',
      pageUrl: '/jobs',
      meta: { location: 'Ghana' },
    },
  ],
}

const places = (text: string) =>
  placesWithCommunities(catalog, text).map(p => p.place)

describe('placesWithCommunities', () => {
  it('finds a country named in a later message in a later message', () => {
    const found = placesWithCommunities(
      catalog,
      'These days I mostly work on tech policy in Ghana'
    )
    expect(found).toEqual([{ place: 'Ghana', names: ['AI Safety Ghana'] }])
  })

  it('matches lower-case typing and accents either way', () => {
    expect(places('i live in portugal')).toEqual(['Portugal'])
    expect(places("I'm in Montréal")).toEqual(['Montreal'])
  })

  it('lists active groups before semi-active ones and skips inactive ones', () => {
    expect(
      placesWithCommunities(catalog, 'I live in Portugal')[0].names
    ).toEqual(['AI Safety Portugal', 'Porto group'])
    expect(places('Anything in Morocco?')).toEqual([])
  })

  it('keeps the city when the visitor names a city and its country', () => {
    expect(places('I live in Berlin, Germany')).toEqual(['Berlin'])
    expect(places('I live in Germany')).toEqual(['Germany'])
  })

  it('understands common other names', () => {
    expect(places('I work in the United Kingdom')).toEqual(['UK'])
    expect(places('Based in the US, any groups?')).toEqual(['USA'])
    expect(places('i live in the usa')).toEqual(['USA'])
  })

  it('does not read everyday words or names as places', () => {
    expect(places('Austin told me about this site')).toEqual([])
    expect(places("I'm based in Austin")).toEqual(['Austin'])
    expect(places('we cooked a turkey')).toEqual([])
    expect(places('send it to us please')).toEqual([])
    expect(places('Conferences in Europe?')).toEqual([])
  })

  it('does not match a place inside another word', () => {
    expect(places('see aisafetyghana.example.org')).toEqual([])
  })

  it('ignores listings that are not communities', () => {
    const jobsOnly: Catalog = {
      generatedAt: '',
      listings: [catalog.listings.at(-1)!],
    }
    expect(placesWithCommunities(jobsOnly, 'Ghana')).toEqual([])
  })

  it('returns nothing for an empty message', () => {
    expect(places('   ')).toEqual([])
  })
})

describe('namedPlacesLine', () => {
  it('names small places group by group with the search to run', () => {
    const line = namedPlacesLine([
      { place: 'Ghana', names: ['AI Safety Ghana'] },
    ])
    expect(line).toContain('Ghana (AI Safety Ghana)')
    expect(line).toContain("filters: { location: 'Ghana' }")
  })

  it('sends big places to a near search instead of a list', () => {
    const line = namedPlacesLine([
      { place: 'Germany', names: ['a', 'b', 'c', 'd', 'e'] },
    ])
    expect(line).toContain('Germany (5 listed across it')
    expect(line).not.toContain("location: 'Germany'")
  })

  it('is null when nothing matched', () => {
    expect(namedPlacesLine([])).toBeNull()
  })
})
