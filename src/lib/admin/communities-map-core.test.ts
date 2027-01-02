import { describe, expect, it } from 'vitest'
import {
  needsPlace,
  onSite,
  searchCommunities,
  unplacedFirst,
  validatePinMove,
  type EditorCommunity,
} from './communities-map-core'

const LONDON = { lat: 51.5074, lng: -0.1278 }
const community = (over: Partial<EditorCommunity>): EditorCommunity => ({
  id: 'recAAAAAAAAAAAAAA',
  name: 'London group',
  location: 'London, UK',
  activityLevel: 'Active',
  logo: null,
  at: LONDON,
  published: true,
  createdTime: '2026-11-01T00:00:00.000Z',
  ...over,
})

describe('onSite and needsPlace', () => {
  it('goes by the site’s own rule', () => {
    expect(onSite(community({}))).toBe(true)
    expect(onSite(community({ published: false }))).toBe(false)
    expect(onSite(community({ activityLevel: 'Inactive' }))).toBe(false)
    expect(onSite(community({ at: null }))).toBe(false)
    expect(needsPlace(community({}))).toBe(false)
    expect(needsPlace(community({ at: null }))).toBe(true)
    expect(needsPlace(community({ at: null, published: false }))).toBe(true)
  })

  it('asks no place of one with no Location, or an inactive one', () => {
    expect(needsPlace(community({ at: null, location: '' }))).toBe(false)
    expect(needsPlace(community({ at: null, activityLevel: 'Inactive' }))).toBe(
      false
    )
  })
})

describe('unplacedFirst', () => {
  it('puts the published first, then the newest', () => {
    const list = unplacedFirst([
      community({ id: 'placed' }),
      community({ id: 'old', at: null, published: false, createdTime: '1' }),
      community({ id: 'new', at: null, published: false, createdTime: '2' }),
      community({ id: 'live', at: null, createdTime: '0' }),
    ])
    expect(list.map(c => c.id)).toEqual(['live', 'new', 'old'])
  })
})

describe('searchCommunities', () => {
  const all = [
    community({ id: '1', name: 'Oxford circle', location: 'Oxford, UK' }),
    community({ id: '2', name: 'AI Safety London' }),
    community({ id: '3', name: 'London group' }),
    community({ id: '4', name: 'Thames meetup' }),
  ]
  it('finds by name, then by Location', () => {
    expect(searchCommunities(all, ' london ').map(c => c.id)).toEqual([
      '3',
      '2',
      '4',
    ])
    expect(searchCommunities(all, '')).toEqual([])
    expect(searchCommunities(all, 'perth')).toEqual([])
  })
})

describe('validatePinMove', () => {
  const id = 'recAAAAAAAAAAAAAA'

  it('reads a move, a first placing, and its undo', () => {
    expect(
      validatePinMove({ id, at: { lat: 1.23456, lng: 2 }, expected: LONDON })
    ).toEqual({ id, at: { lat: 1.23456, lng: 2 }, expected: LONDON })
    expect(validatePinMove({ id, at: LONDON, expected: null }).expected).toBe(
      null
    )
    expect(validatePinMove({ id, at: null, expected: LONDON }).at).toBe(null)
  })

  it('refuses everything else', () => {
    const refused = [
      null,
      [],
      { at: LONDON, expected: null },
      { id: 'tblAAAAAAAAAAAAAA', at: LONDON, expected: null },
      { id, at: LONDON },
      { id, expected: LONDON },
      { id, at: LONDON, expected: null, fields: { Name: 'x' } },
      { id, at: { ...LONDON, name: 'x' }, expected: null },
      { id, at: { lat: '51', lng: 0 }, expected: null },
      { id, at: { lat: 91, lng: 0 }, expected: null },
      { id, at: { lat: 0, lng: 181 }, expected: null },
      { id, at: { lat: NaN, lng: 0 }, expected: null },
    ]
    for (const body of refused) {
      expect(() => validatePinMove(body), JSON.stringify(body)).toThrow()
    }
  })
})
