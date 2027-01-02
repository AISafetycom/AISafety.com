import { describe, expect, it } from 'vitest'
import { TABLE_ID } from '../data/communities'
import {
  COMMUNITIES_TABLE_ID,
  freePlace,
  hasPins,
  noPinBecause,
  openingZoom,
  pinEdits,
  pinMovedTo,
  pinOn,
  pinsUnder,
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

describe('a spot another community has', () => {
  const aigs = { id: 'recA', name: 'AIGS Canada', ...CANADA }
  const near = { id: 'recB', name: 'Near', lat: 61.0717, lng: -107.9917 }

  it('is found by its place', () => {
    expect(pinsUnder(CANADA, [aigs, near])).toEqual([aigs])
    expect(pinsUnder(null, [aigs])).toEqual([])
    expect(samePlace(CANADA, { ...CANADA, lat: 61.0668 })).toBe(false)
  })

  it('sends a looked-up pin a little to the side', () => {
    expect(freePlace(CANADA, [])).toEqual(CANADA)
    const beside = freePlace(CANADA, [aigs, near])
    expect(pinsUnder(beside, [aigs, near])).toEqual([])
    expect(
      Math.hypot(beside.lat - CANADA.lat, beside.lng - CANADA.lng)
    ).toBeLessThan(0.02)
  })

  it('finds room for a whole city of groups', () => {
    const pins: { id: string; name: string; lat: number; lng: number }[] = []
    for (let i = 0; i < 60; i++) {
      const at = freePlace(CANADA, pins)
      expect(pinsUnder(at, pins)).toEqual([])
      pins.push({ id: `rec${i}`, name: `${i}`, ...at })
    }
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
