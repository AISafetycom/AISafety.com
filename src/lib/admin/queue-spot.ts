/** A /map addition's place on the Field map, as the Queue handles it.
 *
 *  The map strip under the listing shows where the new pin would go. Until
 *  it is dragged, that is a suggested spot (map-spot.ts), which is not an
 *  edit: nothing is saved on the row for it and nothing is written to
 *  Airtable. It goes out with Publish, as the listing's x and y, unless the
 *  record or the edits already hold both (Bryce, 14 Nov 2026).
 *
 *  A change to a listing already on the map gets the strip too, but only
 *  when it affects where the logo belongs or how big it is, or when someone
 *  asks for it under "Edit another field" (Rob, 17 Dec 2026). Nothing is
 *  ever suggested into a change unasked: its logo moves only if someone
 *  moves it. */

import { MAP_AREA_BY_CATEGORY, placingCategory } from '@/lib/data/map-areas'
import { MAP_TABLE_ID } from './map-editor-core'
import { clampGrid, roundGrid } from './map-geometry'
import type { Spot } from './map-spot'

/** The Map table's two place fields, by Airtable name (the Queue's edits
 *  are keyed by field name). */
export const SPOT_FIELDS = ['x', 'y'] as const

type Fields = Record<string, unknown>

/** Whether a table's listings sit on the Field map. */
export function sitsOnMap(table: string | null): boolean {
  return table === MAP_TABLE_ID
}

/** Whether an item is an addition to the Field map: the kind that always
 *  gets the map strip, and goes out at its suggested spot. */
export function wantsSpot(item: {
  type: string
  targetTable: string | null
}): boolean {
  return item.type === 'Add' && sitsOnMap(item.targetTable)
}

/** Whether an item is a change to a listing on the Field map: the kind that
 *  can show the map strip (spotChange says when it does unasked). */
export function canMoveSpot(item: {
  type: string
  targetTable: string | null
  targetRecord: string | null
}): boolean {
  return (
    item.type === 'Change' &&
    sitsOnMap(item.targetTable) &&
    Boolean(item.targetRecord)
  )
}

/** The map area a listing belongs in, from its categories (comma-joined:
 *  the first decides) and Status; null when it has none. */
export function areaOf(category: string, status: string | null): string | null {
  const placing = placingCategory(category, status)
  return (placing && MAP_AREA_BY_CATEGORY[placing]) || null
}

function words(v: unknown): string {
  if (Array.isArray(v)) return v.map(String).join(', ')
  return typeof v === 'string' ? v.trim() : ''
}

/** What a change does to a listing's logo on the map, from the record's
 *  fields before it and after it. */
export interface SpotChange {
  /** The area the listing belongs in, before and after. */
  from: string | null
  to: string | null
  /** The change affects where the logo belongs (its x, y or area) or how
   *  big it is (Scale): the strip shows without being asked for. */
  shows: boolean
}

export function spotChange(before: Fields, after: Fields): SpotChange {
  const area = (f: Fields) => areaOf(words(f.Category), words(f.Status) || null)
  const from = area(before)
  const to = area(after)
  return {
    from,
    to,
    shows:
      from !== to ||
      words(before.Scale) !== words(after.Scale) ||
      SPOT_FIELDS.some(k => coordinate(before[k]) !== coordinate(after[k])),
  }
}

/** A change's edits once its logo is put somewhere: x and y together, or
 *  neither when that is where the listing goes without them (`base`). */
export function movedTo(
  edits: Record<string, string>,
  base: Spot | null,
  to: Spot | null
): Record<string, string> {
  const out = { ...edits }
  for (const k of SPOT_FIELDS) delete out[k]
  if (!to || (base?.x === to.x && base.y === to.y)) return out
  return { ...out, ...spotEdits(to) }
}

/** A place as the page's editors hold it: x and y as text, both empty for a
 *  listing taken off the map. */
export function spotEdits(to: Spot | null): Record<'x' | 'y', string> {
  return { x: to ? String(to.x) : '', y: to ? String(to.y) : '' }
}

function coordinate(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  if (typeof v !== 'string' || v.trim() === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

/** The place the record holds once the edits are in, or null while either
 *  x or y is missing. */
export function spotOf(fields: Fields, edits: Fields): Spot | null {
  const x = coordinate('x' in edits ? edits.x : fields.x)
  const y = coordinate('y' in edits ? edits.y : fields.y)
  return x === null || y === null ? null : { x, y }
}

/** The edits that go with Publish: the suggested spot fills whichever of x
 *  and y the record and the edits leave empty. Anything already there
 *  stays, and so do the edits when there is no suggestion. */
export function withSpot(
  edits: Record<string, string>,
  fields: Fields,
  suggested: Spot | null | undefined
): Record<string, string> {
  if (!suggested) return edits
  const out = { ...edits }
  for (const k of SPOT_FIELDS) {
    if (coordinate(k in edits ? edits[k] : fields[k]) === null) {
      out[k] = String(suggested[k])
    }
  }
  return out
}

/** A place as Airtable stores it: on the map, to one decimal. */
export function tidySpot(x: number, y: number): Spot {
  return clampGrid(roundGrid(x), roundGrid(y))
}
