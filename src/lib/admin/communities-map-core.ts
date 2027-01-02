/*
  Pure logic for the communities map editor (/admin/communities-map): what it
  knows about a community, which ones are missing from the map, and the check
  on a move before it is written. The places themselves are queue-pin.ts's,
  shared with the Queue's map.

  No server imports: the page, the API and the tests all read it.
*/

import { ValidationError } from './map-editor-core'
import { noPinBecause, type Place } from './queue-pin'

export interface EditorCommunity {
  id: string
  name: string
  location: string
  activityLevel: string
  /** Airtable's own short-lived link: for the signed-in browser only. */
  logo: string | null
  /** Null while either number is missing. */
  at: Place | null
  /** False for one not on the site yet, a suggestion say. */
  published: boolean
  createdTime: string | null
}

/** Whether visitors see its pin. */
export function onSite(c: EditorCommunity): boolean {
  return c.published && c.at !== null && noPinBecause(c) === null
}

/** Whether it has no pin but should: one open to anyone, anywhere (no
 *  Location) needs none, and an inactive one is left off on purpose. */
export function needsPlace(c: EditorCommunity): boolean {
  return c.at === null && noPinBecause(c) === null
}

/** Those, the published first (they are missing from the live map), then the
 *  newest. */
export function unplacedFirst(all: readonly EditorCommunity[]) {
  return all.filter(needsPlace).sort((a, b) => {
    if (a.published !== b.published) return a.published ? -1 : 1
    const t = (b.createdTime ?? '').localeCompare(a.createdTime ?? '')
    return t !== 0 ? t : a.name.localeCompare(b.name)
  })
}

/** By name or Location, names that start with the words first. */
export function searchCommunities(
  all: readonly EditorCommunity[],
  query: string
): EditorCommunity[] {
  const q = query.trim().toLowerCase()
  if (!q) return []
  const rank = (c: EditorCommunity) => {
    const name = c.name.toLowerCase()
    if (name.startsWith(q)) return 0
    if (name.includes(q)) return 1
    return c.location.toLowerCase().includes(q) ? 2 : 3
  }
  return all
    .map(c => ({ c, rank: rank(c) }))
    .filter(x => x.rank < 3)
    .sort((a, b) => a.rank - b.rank || a.c.name.localeCompare(b.c.name))
    .map(x => x.c)
}

export interface PinMove {
  id: string
  /** Null takes it off the map: the undo of a first placing. */
  at: Place | null
  /** Where the page last saw it; the write is refused (409) when Airtable
   *  has it somewhere else by now. */
  expected: Place | null
}

const RECORD_ID_RE = /^rec[A-Za-z0-9]{14}$/

function onlyKeys(v: unknown, keys: string[], what: string) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) {
    throw new ValidationError(`${what} must be an object`)
  }
  for (const k of Object.keys(v)) {
    if (!keys.includes(k)) {
      throw new ValidationError(`unexpected key in ${what}: ${k}`)
    }
  }
  return v as Record<string, unknown>
}

function place(v: unknown, what: string): Place | null {
  if (v === null) return null
  const { lat, lng } = onlyKeys(v, ['lat', 'lng'], what)
  const within = (n: unknown, max: number): n is number =>
    typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= max
  if (!within(lat, 90) || !within(lng, 180)) {
    throw new ValidationError(`${what} must be a place on Earth`)
  }
  return { lat, lng }
}

/** Reads a PATCH body. Anything but a record, a place and the expected place
 *  is rejected, so a request can never reach another field. */
export function validatePinMove(body: unknown): PinMove {
  const { id, at, expected } = onlyKeys(body, ['id', 'at', 'expected'], 'body')
  if (typeof id !== 'string' || !RECORD_ID_RE.test(id)) {
    throw new ValidationError('id must be an Airtable record id')
  }
  return { id, at: place(at, 'at'), expected: place(expected, 'expected') }
}
