/*
  The communities on the /communities map, as the Queue's map under a
  community draws them (src/app/admin/queue/PinSpot.tsx): the published ones
  the site gives a pin, where Airtable has them this minute, so one published
  a moment ago is there too. Read-only.
*/

import { getsPin } from '../communities-map'
import { scopeOf, TABLE_ID } from '../data/communities'
import { listAll } from './airtable'
import { pinOn, type MapPin } from './queue-pin'

const words = (v: unknown) => (typeof v === 'string' ? v.trim() : '')

export async function pinsForQueue(): Promise<MapPin[]> {
  const params = new URLSearchParams({
    filterByFormula: 'AND({Publish?}, NOT({Hide?}))',
  })
  for (const f of [
    'Name',
    'Location',
    'Latitude',
    'Longitude',
    'Activity level',
  ]) {
    params.append('fields[]', f)
  }
  const rows = await listAll<Record<string, unknown>>(TABLE_ID, params)
  return rows.flatMap(({ id, fields }) => {
    const at = pinOn(fields, {})
    const shows =
      at &&
      getsPin({
        latitude: at.lat,
        longitude: at.lng,
        scope: scopeOf(words(fields.Location) || null),
        activityLevel: words(fields['Activity level']),
      })
    return shows ? [{ id, name: words(fields.Name) || '(no name)', ...at }] : []
  })
}
