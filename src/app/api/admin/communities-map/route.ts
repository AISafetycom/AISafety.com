/*
  Communities map editor API.

  GET   /api/admin/communities-map             → { fetchedAt, communities }
                                                 (live Airtable read,
                                                 published + unpublished,
                                                 Hide? excluded)
  GET   /api/admin/communities-map?place=<Location>
                                               → { at }: where that is, or
                                                 null when not found
  PATCH /api/admin/communities-map             → body { id, at, expected },
                                                 each place { lat, lng } or
                                                 null; writes ONLY Latitude
                                                 and Longitude → { at }

  GET needs the communitiesMapEditor area, PATCH its edit grant. Never
  revalidates anything: /communities refreshes on its own schedule.
*/

import { NextRequest } from 'next/server'
import { canEditCommunitiesMap, canViewCommunitiesMap } from '@/lib/admin/auth'
import {
  getCommunityPlace,
  listCommunitiesLive,
  updateCommunityPlace,
} from '@/lib/admin/communities-map'
import { validatePinMove } from '@/lib/admin/communities-map-core'
import { isMapEditorConfigured } from '@/lib/admin/map-editor'
import { ValidationError } from '@/lib/admin/map-editor-core'
import { samePlace } from '@/lib/admin/queue-pin'
import { geocodeCity } from '@/lib/assistant/geocode'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

/** What went wrong goes to the server log in full; the page gets the status
 *  and a plain line, since Airtable's own text names tables and fields. Its
 *  rate limit (then about 30 seconds of refusals) comes back as 429, so the
 *  page can wait and try again. */
function failed(what: string, err: unknown): Response {
  const message = err instanceof Error ? err.message : String(err)
  console.error(`[communities-map] ${what} failed: ${message}`)
  return /\b429\b/.test(message)
    ? json({ error: 'Airtable is busy. Try again in about 30 seconds.' }, 429)
    : json({ error: `The ${what} failed. Details are in the server log.` }, 502)
}

export async function GET(req: NextRequest) {
  if (!(await canViewCommunitiesMap())) {
    return json({ error: 'unauthorized' }, 401)
  }
  const place = req.nextUrl.searchParams.get('place')
  if (place !== null) {
    try {
      return json({ at: await geocodeCity(place.slice(0, 200)) })
    } catch (err) {
      return failed('lookup', err)
    }
  }
  if (!isMapEditorConfigured()) {
    return json({ error: 'AIRTABLE_TOKEN / AIRTABLE_BASE_ID not set' }, 503)
  }
  try {
    const communities = await listCommunitiesLive()
    return json({ fetchedAt: new Date().toISOString(), communities })
  } catch (err) {
    return failed('Airtable read', err)
  }
}

export async function PATCH(req: NextRequest) {
  if (!(await canEditCommunitiesMap())) {
    return json({ error: 'unauthorized' }, 401)
  }
  if (!isMapEditorConfigured()) {
    return json({ error: 'AIRTABLE_TOKEN / AIRTABLE_BASE_ID not set' }, 503)
  }
  let move
  try {
    move = validatePinMove(await req.json())
  } catch (err) {
    if (err instanceof ValidationError) return json({ error: err.message }, 400)
    if (err instanceof SyntaxError) {
      return json({ error: 'body must be JSON' }, 400)
    }
    throw err
  }
  try {
    const now = await getCommunityPlace(move.id)
    if (now === undefined) return json({ error: 'record not found' }, 404)
    if (!samePlace(now, move.expected)) {
      return json({ error: 'stale', current: now }, 409)
    }
    const at = await updateCommunityPlace(move.id, move.at)
    const words = (p: typeof at) => (p ? `(${p.lat}, ${p.lng})` : 'nowhere')
    console.info(`[communities-map] ${move.id}: ${words(now)} → ${words(at)}`)
    return json({ at })
  } catch (err) {
    return failed('Airtable save', err)
  }
}
