import { describe, expect, it } from 'vitest'
import type { SearchEntry } from '@/lib/data/search-index'
import {
  alreadyListed,
  comparableListings,
  matchLink,
  matchName,
} from '@/lib/listing-match'
import type { SuggestPage } from '@/lib/suggest-listing'

const entry = (
  id: string,
  title: string,
  url: string,
  more: Partial<SearchEntry> = {}
): SearchEntry => ({
  type: 'training',
  id,
  title,
  url,
  subtitle: '',
  description: '',
  category: '',
  logo: null,
  recurring: false,
  ...more,
})

const listings = comparableListings(
  [
    entry('recArena', 'ARENA 8.0', 'https://www.arena.education/'),
    entry(
      'recMats',
      'ML Alignment & Theory Scholars (MATS): Winter 2027',
      'https://matsprogram.org/apply?cohort=winter'
    ),
    entry(
      'recTais',
      'Technical AI Safety',
      'https://bluedot.org/courses/technical-ai-safety'
    ),
    entry('recBlue', 'BlueDot Impact', 'https://bluedot.org'),
    entry('recLw', 'LessWrong', 'https://www.lesswrong.com/'),
    entry('recNoLink', 'Pathfinder', '/training'),
  ],
  'Training programs'
)

const name = (typed: string) => matchName(listings, typed)?.id ?? null
const link = (typed: string) => matchLink(listings, typed)?.id ?? null

describe('comparableListings', () => {
  it("keeps to one page's listings", () => {
    const index = [
      entry('recA', 'A program', 'https://a.org'),
      entry('recB', 'A funder', 'https://b.org', { type: 'funder' }),
    ]
    expect(comparableListings(index, 'Funding').map(l => l.id)).toEqual([
      'recB',
    ])
  })

  it("links to a listing's card, on the tab it's under", () => {
    const href = (e: SearchEntry, page: SuggestPage) =>
      comparableListings([e], page)[0].href
    const url = 'https://a.org/'
    expect(href(entry('recA', 'A', url), 'Training programs')).toBe(
      '/training#recA'
    )
    expect(
      href(
        entry('recA', 'A', url, { recurring: true }),
        'Recurring training programs'
      )
    ).toBe('/training?view=recurring#recA')
    expect(
      href(
        entry('recA', 'A', url, { type: 'community', view: 'local' }),
        'Communities'
      )
    ).toBe('/communities?view=local#recA')
    // Its page doesn't show it, so its own site.
    expect(
      href(
        entry('recA', 'A', url, { type: 'map', filteredOut: true }),
        'Field map'
      )
    ).toBe(
      'https://a.org/?utm_source=aisafety.com&utm_medium=referral&utm_campaign=suggest'
    )
  })

  it('knows a listing by the names it had before too', () => {
    const renamed = comparableListings(
      [entry('recA', 'Novum', 'https://n.org', { formerNames: ['Oldname'] })],
      'Training programs'
    )
    expect(matchName(renamed, 'oldname')?.title).toBe('Novum')
  })
})

describe('matchName', () => {
  it.each([
    ['the same name', 'ARENA 8.0', 'recArena'],
    ['another case and spacing', '  arena  8.0 ', 'recArena'],
    ['another round', 'ARENA 9', 'recArena'],
    ['no round', 'Arena', 'recArena'],
    ['its acronym', 'MATS', 'recMats'],
    ['its long name', 'ML Alignment and Theory Scholars', 'recMats'],
    ['a slip', 'Pathfindr', 'recNoLink'],
    ['two letters swapped', 'Pathfinedr', 'recNoLink'],
    ['only common words, all of them', 'technical AI safety', 'recTais'],
  ])('finds %s', (_, typed, id) => {
    expect(name(typed)).toBe(id)
  })

  it.each([
    ['nothing', ''],
    ['punctuation', '–'],
    ['only common words', 'AI Safety Fellowship 2027'],
    ['a name that only contains it', 'Pathfinder Labs Oxford'],
    ['a short name one letter off', 'MATH'],
  ])('leaves %s', (_, typed) => {
    expect(name(typed)).toBeNull()
  })
})

describe('matchLink', () => {
  it.each([
    ['the same page', 'https://www.arena.education/', 'recArena'],
    ['no https:// or www.', 'arena.education', 'recArena'],
    ['http', 'http://arena.education', 'recArena'],
    ['tracking', 'https://arena.education/?utm_source=x', 'recArena'],
    ['a section', 'https://arena.education/#apply', 'recArena'],
    ['a page within its own', 'https://arena.education/apply', 'recArena'],
    [
      'the closest listing, not the first',
      'https://bluedot.org/courses/technical-ai-safety/1',
      'recTais',
    ],
    ['its query', 'matsprogram.org/apply?cohort=winter', 'recMats'],
    ["a home page, when the listing's is deeper", 'matsprogram.org', 'recMats'],
    ['the home page itself over a deeper one', 'bluedot.org', 'recBlue'],
  ])('finds %s', (_, typed, id) => {
    expect(link(typed)).toBe(id)
  })

  it.each([
    ['nothing', ''],
    ['another site', 'https://arena.com'],
    ['another query', 'https://matsprogram.org/apply?cohort=summer'],
    ["someone's page on a shared site", 'https://lesswrong.com/posts/abc'],
    ['words', 'the ARENA website'],
  ])('leaves %s', (_, typed) => {
    expect(link(typed)).toBeNull()
  })
})

describe('alreadyListed', () => {
  it('names one listing once, under the name', () => {
    expect(
      alreadyListed(listings, { name: 'Arena', link: 'arena.education' })
    ).toEqual({
      name: { id: 'recArena', title: 'ARENA 8.0', href: '/training#recArena' },
      link: null,
    })
  })

  it('names two when the name and the link point at different ones', () => {
    const found = alreadyListed(listings, {
      name: 'MATS',
      link: 'arena.education',
    })
    expect([found.name?.id, found.link?.id]).toEqual(['recMats', 'recArena'])
  })

  it('names none for something new', () => {
    expect(
      alreadyListed(listings, { name: 'Brand New', link: 'brandnew.org' })
    ).toEqual({ name: null, link: null })
    expect(alreadyListed(listings, { name: '', link: '' })).toEqual({
      name: null,
      link: null,
    })
  })
})
