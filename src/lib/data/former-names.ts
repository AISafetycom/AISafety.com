import { fetchAirtableRecords, fieldDateOnly, fieldString } from './airtable'
import { hasAirtableCredentials } from './public-api'

// Old names of renamed listings, so a search for the name people still know
// finds the listing for a year after a rebrand. Rows are added each night by
// the former-names watch (~/schema-watch/renames.py), which spots renames in
// the Airtable backup; a row typed in by hand works the same way.
export const TABLE_ID = 'tblKdvoPvXIiBktSa' // Former names

const FIELD = {
  oldName: 'fldVte8BckGcBumDI', // Old name
  listingId: 'fldi7jjXwCMdWFDhD', // Listing ID
  searchUntil: 'fldxn1dMuWG3QbHNf', // Search until
} as const

/** Listing record ID → its old names still within their search window. */
export type FormerNames = Map<string, string[]>

/** Today's date as YYYY-MM-DD (UTC), the format the rows' dates use. */
function today(): string {
  return new Date().toISOString().slice(0, 10)
}

export async function getFormerNames(): Promise<FormerNames> {
  const out: FormerNames = new Map()
  // The public data export has no former names; search just works without.
  if (!hasAirtableCredentials()) return out
  let raw
  try {
    raw = await fetchAirtableRecords({
      tableId: TABLE_ID,
      returnFieldsByFieldId: true,
      fields: Object.values(FIELD),
    })
  } catch (err) {
    // Old names are a bonus: never let them take search or /map down.
    console.warn('Failed to load former names:', err)
    return out
  }
  const now = today()
  for (const record of raw) {
    const f = record.fields
    const oldName = fieldString(f[FIELD.oldName])?.trim()
    const listingId = fieldString(f[FIELD.listingId])?.trim()
    const until = fieldDateOnly(f[FIELD.searchUntil])
    if (!oldName || !listingId) continue
    // A row without an end date counts until someone gives it one.
    if (until && until < now) continue
    const names = out.get(listingId) ?? []
    if (!names.includes(oldName)) names.push(oldName)
    out.set(listingId, names)
  }
  return out
}

/** A listing's old names, minus any it is called again today. */
export function formerNamesFor(
  formerNames: FormerNames,
  id: string,
  ...currentNames: (string | null | undefined)[]
): string[] | undefined {
  const current = new Set(
    currentNames.filter(Boolean).map(n => n!.trim().toLowerCase())
  )
  const names = (formerNames.get(id) ?? []).filter(
    n => !current.has(n.toLowerCase())
  )
  return names.length > 0 ? names : undefined
}
