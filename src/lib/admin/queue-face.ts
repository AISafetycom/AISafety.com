// The name and picture an item goes by in the Queue's list, kept to what its
// card shows (Bryce, 30 Dec 2026, on an addition he had renamed "… (Boston)"
// that the list still called by its old name: "the side panel sometimes
// doesn't update if the name or something in the card has changed").
//
// A row's Title and logo are from when the item arrived. The name on its
// card can have moved since in three ways, the first one that holds a value
// winning:
//   1. an edit: typed on the page and waiting, or gone out with the decision
//   2. a change's own proposal, unless its field is left out or Fable has
//      already changed it on the listing
//   3. the listing's record as last read: Fable's field check, the chat, or
//      someone in Airtable has rewritten it
// and else it is what the row says.
//
// Pure, so the rules can be tested; the page keeps the state.

import { isPictureField, pictureOf, showsOnWhite } from './queue-picture'

/** The column each table keeps a listing's name in (its primary field):
 *  /map's Long name, Projects' Project Name, Name everywhere else. Never
 *  "Host name" or "Short name". */
const NAME_FIELD = /^(name|long name|project name)$/i

export function isListingName(field: string): boolean {
  return NAME_FIELD.test(field.trim())
}

/** A picture the list shows: /map's pin file is made for a white disc, so
 *  it is not. */
function isListingLogo(field: string): boolean {
  return isPictureField(field) && !showsOnWhite(field)
}

/** What a listing's record holds, as far as it has been read. A key that is
 *  not there was not read; a null logo is a record with no picture. */
export interface RecordFace {
  name?: string
  logo?: string | null
}

export interface ListFace {
  name: string
  logo: string | null
}

export interface FaceItem {
  /** The name and picture the row came with. */
  name: string
  logo: string | null
  /** What a change proposes, while it can still go out or once it has. */
  changes: readonly { field: string; to: unknown }[]
  /** The edits waiting on the item, or the ones that went out with it. */
  edits: Readonly<Record<string, unknown>>
  /** The proposed fields left out with the cross: their edits wait too. */
  leftOut?: readonly string[]
  /** The proposed fields Fable has changed on the listing itself. */
  kept?: readonly string[]
  record?: RecordFace
}

const nameIn = (v: unknown): string | null =>
  typeof v === 'string' && v.trim() ? v.trim() : null

/** The picture a value names: its link, null for an emptied field, or
 *  undefined when it says nothing usable (a file's name, a dead link). */
function logoIn(v: unknown): string | null | undefined {
  if (v === null || v === undefined || v === '') return null
  if (Array.isArray(v) && v.length === 0) return null
  // An edit's text can hold several links; the first is the one shown.
  const one = typeof v === 'string' ? v.split(',')[0].trim() : v
  return pictureOf(one, null, { pictureField: true })?.url ?? undefined
}

/** What the list shows for an item. `dead` says a picture's link has
 *  stopped working, so the next one in line is shown. */
export function listFace(
  item: FaceItem,
  dead: (url: string) => boolean = () => false
): ListFace {
  const out = new Set(item.leftOut ?? [])
  const kept = new Set(item.kept ?? [])
  const edits = Object.entries(item.edits).filter(([k]) => !out.has(k))
  const said: [string, unknown][] = [
    ...edits,
    ...item.changes
      .filter(c => !out.has(c.field) && !kept.has(c.field))
      .map((c): [string, unknown] => [c.field, c.to]),
  ]

  const names = said.filter(([k]) => isListingName(k)).map(([, v]) => nameIn(v))
  const logos = said.filter(([k]) => isListingLogo(k)).map(([, v]) => logoIn(v))
  const usable = (url: string | null | undefined) =>
    url !== undefined && !(url && dead(url))
  const logo = [...logos, item.record?.logo, item.logo].find(usable)
  return {
    name: names.find(Boolean) ?? nameIn(item.record?.name) ?? item.name,
    logo: logo ?? null,
  }
}

/** The face of a record's fields, by name, as the page reads them. `whole`
 *  says they are all of the record's fields, where Airtable leaves an empty
 *  one out: no picture among them then means it has none (one with only
 *  /map's pin file keeps the picture the list has for it). */
export function recordFace(
  fields: Readonly<Record<string, unknown>>,
  whole = false
): RecordFace {
  const out: RecordFace = {}
  const entries = Object.entries(fields)
  const name = nameIn(entries.find(([k]) => isListingName(k))?.[1])
  if (name) out.name = name
  const logos = entries
    .filter(([k]) => isListingLogo(k))
    .map(([, v]) => logoIn(v))
  const logo = logos.find(Boolean) ?? logos.find(l => l === null)
  if (logo !== undefined) out.logo = logo
  else if (whole && !entries.some(([k, v]) => isPictureField(k) && logoIn(v))) {
    out.logo = null
  }
  return out
}

/** The faces with what was just read laid over them; the same object when
 *  nothing is new, so the page draws nothing again. */
export function withFaces(
  was: Readonly<Record<string, RecordFace>>,
  read: Readonly<Record<string, RecordFace>>
): Readonly<Record<string, RecordFace>> {
  const moved = Object.entries(read).filter(
    ([id, face]) =>
      (face.name !== undefined && face.name !== was[id]?.name) ||
      (face.logo !== undefined && face.logo !== was[id]?.logo)
  )
  if (!moved.length) return was
  return {
    ...was,
    ...Object.fromEntries(
      moved.map(([id, face]) => [id, { ...was[id], ...face }])
    ),
  }
}
