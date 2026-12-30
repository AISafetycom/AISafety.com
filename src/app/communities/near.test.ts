import { describe, expect, it } from 'vitest'
import { communitiesNear, nearSummary, type City } from './near'

const warsaw: City = {
  value: 'Warsaw, Poland',
  name: 'Warsaw',
  country: 'Poland',
  lat: 52.23,
  lng: 21.01,
}
const singapore: City = {
  value: 'Singapore',
  name: 'Singapore',
  country: 'Singapore',
  lat: 1.35,
  lng: 103.82,
}

const at = (
  id: string,
  location: string | null,
  latitude: number | null,
  longitude: number | null
) => ({ id, location, latitude, longitude })

const ids = (list: { id: string }[]) => list.map(c => c.id)

describe('communitiesNear', () => {
  it('counts a group within 50 km, and not one further away', () => {
    const { near, countrywide } = communitiesNear(
      [
        at('suburb', 'Pruszków, Poland', 52.17, 20.81),
        at('krakow', 'Kraków, Poland', 50.06, 19.94),
      ],
      warsaw
    )
    expect(ids(near)).toEqual(['suburb'])
    expect(ids(countrywide)).toEqual([])
  })

  it('keeps whole-country and region groups apart, wherever their pin is', () => {
    const { near, countrywide } = communitiesNear(
      [
        at('poland', 'Poland', 52.2, 21),
        at('europe', 'Europe', 50, 10),
        at('germany', 'Germany', 51, 10),
      ],
      warsaw
    )
    expect(ids(near)).toEqual([])
    expect(ids(countrywide)).toEqual(['poland', 'europe'])
  })

  it('goes by distance in a city-state', () => {
    const { near, countrywide } = communitiesNear(
      [at('sash', 'Singapore', 1.29, 103.85)],
      singapore
    )
    expect(ids(near)).toEqual(['sash'])
    expect(ids(countrywide)).toEqual([])
  })

  it('leaves out groups without a place or a pin', () => {
    const { near, countrywide } = communitiesNear(
      [
        at('worldwide', null, null, null),
        at('no pin', 'Warsaw, Poland', null, null),
      ],
      warsaw
    )
    expect([...near, ...countrywide]).toEqual([])
  })
})

describe('nearSummary', () => {
  it('says what was found', () => {
    expect(nearSummary(0, 0, warsaw)).toBe('No communities near Warsaw yet.')
    expect(nearSummary(0, 1, warsaw)).toBe(
      'No communities near Warsaw yet, but 1 covers the whole country.'
    )
    expect(nearSummary(1, 0, warsaw)).toBe('1 community near Warsaw.')
    expect(nearSummary(3, 2, warsaw)).toBe(
      '3 communities near Warsaw, and 2 that cover the whole country.'
    )
  })
})
