/*
  Server-side Airtable I/O for the communities' pins: the map editor
  (/admin/communities-map) and the Queue's map under a community.

  Reads the Communities table live, never through src/lib/data/airtable.ts
  (cached, published rows only, logos copied to Blob), and writes Latitude and
  Longitude, nothing else, on one record at a time. The logo links of a live
  read expire within hours: they go to the signed-in browser and nowhere else.
*/

import {
  communityFromRecord,
  FIELD,
  TABLE_ID,
  type Community,
} from '../data/communities'
import { publishedFormula } from '../data/airtable'
import { airtableRequest, listAll } from './airtable'
import { onSite, type EditorCommunity } from './communities-map-core'
import { pinOn, type MapPin, type Place } from './queue-pin'

type RawFields = Record<string, unknown>

const placeIn = (fields: RawFields) =>
  pinOn(
    { Latitude: fields[FIELD.latitude], Longitude: fields[FIELD.longitude] },
    {}
  )

const READ: (keyof typeof FIELD)[] = [
  'name',
  'location',
  'activityLevel',
  'logo',
  'latitude',
  'longitude',
  'publish',
]

/** Every community that is not hidden, published or not. */
export async function listCommunitiesLive({
  publishedOnly = false,
} = {}): Promise<EditorCommunity[]> {
  const params = new URLSearchParams({
    filterByFormula: publishedOnly
      ? publishedFormula(FIELD.publish, FIELD.hide)
      : `NOT({${FIELD.hide}})`,
    returnFieldsByFieldId: 'true',
  })
  for (const f of READ) params.append('fields[]', FIELD[f])
  const rows = await listAll<RawFields>(TABLE_ID, params)
  return rows.map(row => {
    // Null only for a row with no name, which the site skips. Listed here all
    // the same: its pin can still be moved.
    const c: Partial<Community> = communityFromRecord(row) ?? {}
    return {
      id: row.id,
      name: c.name ?? '(no name)',
      location: c.location?.trim() ?? '',
      activityLevel: c.activityLevel ?? '',
      logo: c.logo ?? null,
      at: placeIn(row.fields),
      published: row.fields[FIELD.publish] === true,
      createdTime: row.createdTime ?? null,
    }
  })
}

/** The pins on the site this minute, one published a moment ago included,
 *  as the Queue draws them around a community (PinSpot.tsx). */
export async function pinsForQueue(): Promise<MapPin[]> {
  const live = await listCommunitiesLive({ publishedOnly: true })
  return live
    .filter(onSite)
    .map(({ id, name, at }) => ({ id, name, ...(at as Place) }))
}

/** Where one community is now; undefined when there is no such record.
 *  Airtable says so with 404, or with 403 "model not found" for the id of
 *  another table's record. */
export async function getCommunityPlace(
  id: string
): Promise<Place | null | undefined> {
  const res = await airtableRequest(
    `${TABLE_ID}/${id}?returnFieldsByFieldId=true`
  )
  if (res.status === 404) return undefined
  if (!res.ok) {
    const text = await res.text()
    if (res.status === 403 && text.includes('MODEL_NOT_FOUND')) return undefined
    throw new Error(`Airtable read failed: ${res.status} ${text}`)
  }
  return placeIn(((await res.json()) as { fields: RawFields }).fields)
}

/** Writes Latitude and Longitude (nothing else) and returns what Airtable
 *  stored. */
export async function updateCommunityPlace(
  id: string,
  at: Place | null
): Promise<Place | null> {
  const res = await airtableRequest(`${TABLE_ID}/${id}`, {
    method: 'PATCH',
    body: JSON.stringify({
      fields: {
        [FIELD.latitude]: at?.lat ?? null,
        [FIELD.longitude]: at?.lng ?? null,
      },
      returnFieldsByFieldId: true,
    }),
  })
  if (!res.ok) {
    throw new Error(`Airtable update failed: ${res.status} ${await res.text()}`)
  }
  return placeIn(((await res.json()) as { fields: RawFields }).fields)
}
