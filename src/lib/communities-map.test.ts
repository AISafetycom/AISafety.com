import { describe, expect, it } from 'vitest'
import { spreadApart } from './communities-map'

const CANADA = { lat: 61.0667, lng: -107.9917 }
const LONDON = { lat: 51.5074, lng: -0.1278 }

const gap = (
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
) => Math.hypot(a.lat - b.lat, a.lng - b.lng)

describe('spreadApart', () => {
  it('draws a pin with a spot of its own exactly there', () => {
    const near = { lat: 61.0717, lng: -107.9867 }
    const spots = spreadApart([
      { id: 'recA', ...CANADA },
      { id: 'recB', ...near },
      { id: 'recC', ...LONDON },
    ])
    expect(spots.get('recA')).toEqual(CANADA)
    expect(spots.get('recB')).toEqual(near)
    expect(spots.get('recC')).toEqual(LONDON)
  })

  it('moves the second of two on one spot about 100 meters', () => {
    const pins = [
      { id: 'recB', ...CANADA },
      { id: 'recA', ...CANADA },
    ]
    const spots = spreadApart(pins)
    expect(spots.get('recA')).toEqual(CANADA)
    expect(gap(spots.get('recB')!, CANADA)).toBeCloseTo(0.001, 6)
    // The same, whatever order the list comes in.
    expect(spreadApart([...pins].reverse())).toEqual(spots)
  })

  it('tells sixty groups on one spot apart', () => {
    const pins = Array.from({ length: 60 }, (_, i) => ({
      id: `rec${String(i).padStart(2, '0')}`,
      ...LONDON,
    }))
    const at = [...spreadApart(pins).values()]
    expect(at).toHaveLength(60)
    for (const [i, a] of at.entries()) {
      for (const b of at.slice(i + 1)) expect(gap(a, b)).toBeGreaterThan(0.0006)
    }
  })
})
