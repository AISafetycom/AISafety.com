/** A community's place on the /communities map, as the Queue handles it.
 *
 *  The Queue shows it as a pin on a small copy of that map (PinSpot.tsx)
 *  instead of two numbers to read (Bryce, 2 Jan 2027: "Let's show where it is
 *  on the map instead of the latitude longitude thing"). It is the record's
 *  Latitude and Longitude all the same: a dragged pin is two ordinary edits,
 *  and both always change together. Pure, for the tests. */

import type { Community } from '../data/communities'
import { getsPin } from '../communities-map'

/** The Communities table. Written out: the module that reads it is the
 *  server's (queue-pin.test.ts holds the two together). */
export const COMMUNITIES_TABLE_ID = 'tbluI5Dll697WiSm8'

/** The two place fields, by Airtable name (the Queue's edits are keyed by
 *  field name). */
export const PIN_FIELDS = ['Latitude', 'Longitude'] as const

export function isPinField(field: string): boolean {
  return field === 'Latitude' || field === 'Longitude'
}

export interface Place {
  lat: number
  lng: number
}

/** Another community on the map. */
export interface MapPin extends Place {
  id: string
  name: string
}

type Fields = Record<string, unknown>

/** Whether a table's listings have a pin on the /communities map. */
export function hasPins(table: string | null | undefined): boolean {
  return table === COMMUNITIES_TABLE_ID
}

function degrees(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  if (typeof v !== 'string' || v.trim() === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

/** The place the record holds once the edits are in, or null while either
 *  number is missing or is nowhere on Earth. */
export function pinOn(fields: Fields, edits: Fields): Place | null {
  const of = (k: string) => degrees(k in edits ? edits[k] : fields[k])
  const lat = of('Latitude')
  const lng = of('Longitude')
  if (lat === null || lng === null) return null
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null
}

/** A place as Airtable keeps it: four decimals, about ten meters. A map that
 *  was panned right round the world counts on past 180. */
export function tidyPlace({ lat, lng }: Place): Place {
  const round = (n: number) => Math.round(n * 1e4) / 1e4
  const turned = ((((lng + 180) % 360) + 360) % 360) - 180
  return { lat: round(Math.max(-90, Math.min(90, lat))), lng: round(turned) }
}

export function samePlace(a: Place | null, b: Place | null): boolean {
  if (!a || !b) return a === b
  const near = (x: number, y: number) => Math.abs(x - y) < 0.00005
  return near(a.lat, b.lat) && near(a.lng, b.lng)
}

/** A place as the page's editors hold it: both numbers as text, empty for a
 *  listing taken off the map. */
export function pinEdits(
  to: Place | null
): Record<'Latitude' | 'Longitude', string> {
  return {
    Latitude: to ? String(to.lat) : '',
    Longitude: to ? String(to.lng) : '',
  }
}

/** The edits once the pin is put somewhere: both numbers, or neither when
 *  that is where it goes without them (`base`). */
export function pinMovedTo(
  edits: Record<string, string>,
  base: Place | null,
  to: Place | null
): Record<string, string> {
  const out = { ...edits }
  for (const k of PIN_FIELDS) delete out[k]
  return !to || samePlace(base, to) ? out : { ...out, ...pinEdits(to) }
}

/** The communities whose pin it would sit right on top of. The site can't
 *  zoom those apart, so only one of them could ever be seen or clicked. */
export function pinsUnder(at: Place | null, others: readonly MapPin[]) {
  return at ? others.filter(o => samePlace(o, at)) : []
}

/** Where a looked-up place goes: there, or a few hundred meters off when
 *  another community's pin is already on that spot (groups in one city are
 *  all looked up to its center). */
export function freePlace(at: Place, others: readonly MapPin[]): Place {
  const step = 0.005
  for (let ring = 0; ring < 20; ring++) {
    for (let turn = 0; turn < (ring === 0 ? 1 : 8); turn++) {
      const angle = (turn * Math.PI) / 4
      const to = tidyPlace({
        lat: at.lat + Math.sin(angle) * step * ring,
        lng: at.lng + Math.cos(angle) * step * ring,
      })
      if (!others.some(o => tooClose(o, to, step * 0.9))) return to
    }
  }
  return tidyPlace(at)
}

function tooClose(a: Place, b: Place, gap: number): boolean {
  return Math.hypot(a.lat - b.lat, a.lng - b.lng) < gap
}

/** How far in the map opens: a city ("Oxford, UK") closer than a country or
 *  a region ("Canada"), which is one name. */
export function openingZoom(location: string): number {
  return location.includes(',') ? 4.5 : 1.5
}

/** Why the site would leave its pin off the map, by the site's own rule;
 *  null when it would show. */
export function noPinBecause(c: {
  at: Place | null
  location: string
  activityLevel: string
}): string | null {
  const as = (over: Partial<Pick<Community, 'scope' | 'activityLevel'>>) =>
    getsPin({
      latitude: c.at?.lat ?? 0,
      longitude: c.at?.lng ?? 0,
      scope: 'Local',
      activityLevel: '',
      ...over,
    })
  if (!as({ activityLevel: c.activityLevel })) {
    return `${c.activityLevel} communities have no pin on the site`
  }
  if (!as({ scope: c.location ? 'Local' : 'Global' })) {
    return 'No pin on the site without a Location'
  }
  return null
}
