import { describe, expect, it } from 'vitest'
import { TABLE_ID } from '../data/communities'
import {
  COMMUNITIES_TABLE_ID,
  hasPins,
  noPinBecause,
  openingZoom,
  pinEdits,
  pinMovedTo,
  pinOn,
  samePlace,
  tidyPlace,
} from './queue-pin'

const CANADA = { lat: 61.0667, lng: -107.9917 }
const fields = { Latitude: CANADA.lat, Longitude: CANADA.lng }

describe('hasPins', () => {
  it('is for the Communities table only', () => {
    expect(COMMUNITIES_TABLE_ID).toBe(TABLE_ID)
    expect(hasPins(TABLE_ID)).toBe(true)
    expect(hasPins('tblOther')).toBe(false)
    expect(hasPins(null)).toBe(false)
  })
})

describe('pinOn', () => {
  it('reads the record with the edits over it', () => {
    expect(pinOn(fields, {})).toEqual(CANADA)
    expect(pinOn(fields, { Latitude: '43.65', Longitude: '-79.38' })).toEqual({
      lat: 43.65,
      lng: -79.38,
    })
    // The equator and Greenwich are places.
    expect(pinOn({ Latitude: 0, Longitude: 0 }, {})).toEqual({ lat: 0, lng: 0 })
  })

  it('is nowhere with a number missing, emptied, or off the globe', () => {
    expect(pinOn({ Latitude: 1 }, {})).toBeNull()
    expect(pinOn(fields, { Longitude: '' })).toBeNull()
    expect(pinOn({ Latitude: 107, Longitude: 61 }, {})).toBeNull()
    expect(pinOn({}, {})).toBeNull()
  })
})

describe('tidyPlace', () => {
  it('keeps four decimals, on a globe turned more than once', () => {
    expect(tidyPlace({ lat: 51.507412, lng: -0.127789 })).toEqual({
      lat: 51.5074,
      lng: -0.1278,
    })
    expect(tidyPlace({ lat: 10, lng: 252.0083 })).toEqual({
      lat: 10,
      lng: -107.9917,
    })
    expect(tidyPlace({ lat: 95, lng: -190 })).toEqual({ lat: 90, lng: 170 })
  })
})

describe('pinEdits and pinMovedTo', () => {
  it('writes both numbers, and reads back as the same place', () => {
    expect(pinOn({}, pinEdits(CANADA))).toEqual(CANADA)
    expect(pinOn(fields, pinEdits(null))).toBeNull()
  })

  it('leaves the other edits alone, and is no edit back where it was', () => {
    const edits = { Name: 'A', Latitude: '1', Longitude: '2' }
    expect(pinMovedTo(edits, CANADA, { lat: 3, lng: 4 })).toEqual({
      Name: 'A',
      Latitude: '3',
      Longitude: '4',
    })
    expect(pinMovedTo(edits, CANADA, CANADA)).toEqual({ Name: 'A' })
    expect(pinMovedTo(edits, null, null)).toEqual({ Name: 'A' })
  })
})

describe('samePlace', () => {
  it('goes by four decimals', () => {
    expect(samePlace(CANADA, { ...CANADA })).toBe(true)
    expect(samePlace(CANADA, { ...CANADA, lat: 61.0668 })).toBe(false)
    expect(samePlace(null, CANADA)).toBe(false)
    expect(samePlace(null, null)).toBe(true)
  })
})

describe('openingZoom', () => {
  it('opens closer on a city than on a country', () => {
    expect(openingZoom('Oxford, UK')).toBeGreaterThan(openingZoom('Canada'))
  })
})

describe('noPinBecause', () => {
  const at = CANADA
  it('goes by the site’s own rule', () => {
    expect(
      noPinBecause({ at, location: 'Canada', activityLevel: 'Active' })
    ).toBeNull()
    expect(
      noPinBecause({ at, location: 'Canada', activityLevel: 'Inactive' })
    ).toBe('Inactive communities have no pin on the site')
    expect(noPinBecause({ at, location: '', activityLevel: 'Active' })).toBe(
      'No pin on the site without a Location'
    )
  })
})
