import { beforeAll, describe, expect, it } from 'vitest'
import { loadPlaces, searchPlaces, type IndexedPlace } from './search'

let places: IndexedPlace[]
beforeAll(async () => {
  places = await loadPlaces()
}, 20000)

const first = (typed: string) => searchPlaces(places, typed)[0]?.value

describe('searchPlaces', () => {
  it('finds small towns', () => {
    expect(first('wellsford')).toBe('Wellsford, New Zealand')
  })

  it('puts the biggest place of a name first', () => {
    expect(first('london')).toBe('London, UK')
    expect(first('dunedin')).toBe('Dunedin, New Zealand')
    expect(first('springfield, i')).toBe('Springfield, Illinois, USA')
  })

  it('leaves out places that only lie near it', () => {
    const names = searchPlaces(places, 'dunedin').map(p => p.name)
    expect(names).toContain('South Dunedin')
    expect(names).not.toContain('Mornington')
  })

  it('needs no accents, and knows common other names', () => {
    expect(first('zurich')).toBe('Zürich, Switzerland')
    expect(first('wroclaw')).toBe('Wrocław, Poland')
    expect(first('bangalore')).toBe('Bangalore, India')
    expect(first('cologne')).toBe('Cologne, Germany')
    expect(first('new york')).toBe('New York, New York, USA')
    expect(first('st louis')).toBe('St Louis, Missouri, USA')
  })

  it('knows other spellings when no name starts with it', () => {
    expect(first('petah tikva')).toBe('Petah Tikva, Israel')
    expect(first('karaganda')).toBe('Karaganda, Kazakhstan')
  })

  it('needs no commas, and takes St, St. or Saint', () => {
    expect(first('london uk')).toBe('London, UK')
    expect(first('paris france')).toBe('Paris, France')
    expect(first('springfield, illinois')).toBe('Springfield, Illinois, USA')
    for (const typed of ['st petersburg', 'st. petersburg', 'saint petersb'])
      expect(first(typed)).toMatch(/Petersburg, Russia$/)
  })

  it('shows a place once, however many names it has', () => {
    const spots = searchPlaces(places, 'new york').map(p => `${p.lat},${p.lng}`)
    expect(new Set(spots).size).toBe(spots.length)
  })

  it('gives at most eight, and nothing for nothing', () => {
    expect(searchPlaces(places, 'san')).toHaveLength(8)
    expect(searchPlaces(places, '  ')).toEqual([])
    expect(searchPlaces(places, 'zzzzzz')).toEqual([])
  })
})
