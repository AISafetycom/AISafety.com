// Which of a record's fields the Queue page shows.
//
// The page lists a listing's fields for the person deciding: every column
// but Airtable's own bookkeeping (by name) and anything Airtable computes
// (formulas, lookups, counts, timestamps, by type) – Bryce, 11 Sept 2026:
// "only the fields I may plausibly want to edit". The site goes by the
// same two rules when it works out what a page showed of an addition's
// record (queue-shown.ts), so they live here, where both read them. Pure.

/** Airtable's bookkeeping columns, by name, and any column we have retired
 *  but not deleted yet, whose name ends in (LEGACY) (Bryce, 2 January 2027,
 *  on Communities' "Type (LEGACY)": "Should we remove this field if it's
 *  legacy?"). */
export const HOUSEKEEPING =
  /^(created|date added|last modified|created time|record id|submitter's email|.*\(legacy\))$/i

/** The field types Airtable computes: nobody edits these. */
export const COMPUTED_TYPES = new Set([
  'formula',
  'rollup',
  'lookup',
  'multipleLookupValues',
  'count',
  'autoNumber',
  'createdTime',
  'lastModifiedTime',
  'createdBy',
  'lastModifiedBy',
  'button',
])

/** Whether the page shows this field of a record. `type` is the field's
 *  Airtable type, or nothing when the table's field list is not known. */
export function pageShowsField(name: string, type?: string | null): boolean {
  return !HOUSEKEEPING.test(name) && !COMPUTED_TYPES.has(type ?? '')
}

/** The box that takes a listing off its page: ticked, it is hidden
 *  (archived), whatever Publish? says. Anyone deciding can tick it on a
 *  listing found by the search, on a decided item, or beside a change
 *  (Bryce, 30 Dec 2026: "I can't see the hide field"). An addition still
 *  waiting has Reject for that. */
export const HIDE_FIELD = 'Hide?'

/** Our own notes on a listing: the column has this name in every table. */
const NOTES = /^internal notes$/i

/** Fields in the order they came, with Internal notes after all the others
 *  (Bryce, 24 Dec 2026: "Internal notes should always be the last field to
 *  be shown, including when we add a new field"). Airtable lists a new
 *  column last, so by the table's own order each one would land under the
 *  notes. Everything on the page that lists fields goes through this. */
export function notesLast<T>(
  items: readonly T[],
  nameOf: (item: T) => string
): T[] {
  const isNotes = (item: T) => NOTES.test(nameOf(item).trim())
  return [...items.filter(i => !isNotes(i)), ...items.filter(isNotes)]
}
