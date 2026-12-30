/** Where a new listing sits on its page. Eight resource tables order their
 *  cards by a whole-number Sort field (Funding, Self-study, Communities,
 *  Media channels, Advisors, Projects, Founder toolkit, Recurring training),
 *  lowest first, with a record that has no Sort at the very top – which is
 *  where an addition landed until the Queue could place it (Bryce, 30 Sept
 *  2026: "we need a way of setting where in the list it's sorted to").
 *
 *  The page reads the published listings in the site's order and turns a
 *  chosen slot into a Sort value; accepting the addition makes room when
 *  that value is already taken. Pure, so the page and the server share it. */

/** One published listing, as the page lists it. */
export interface Placed {
  id: string
  name: string
  sort: number | null
  featured: boolean
  /** What kind of listing it is ("Podcast"), on a page that says. */
  category: string | null
  /** Its logo's link, which Airtable lets run out after a few hours; null
   *  with none (Projects keeps no pictures at all). */
  logo: string | null
}

/** The field every one of those tables keeps its order in. */
export const SORT_FIELD = 'Sort'

/** The field that says what kind of listing each one is, by its permanent
 *  id, shown beside the name in the Position list (Bryce, 29 Dec 2026: "in
 *  addition to the name, include the category"). Projects has none. */
const CATEGORY_FIELDS: Record<string, string> = {
  tblCTOMzyH3vILL5I: 'fldEnZ1ZYO1849kV1', // Media channels: Type
  tbl59Ye8oxvPjoVJv: 'fldu8ymguU2ndeGgF', // Founder toolkit: Type
  tblzMTLDZWZKqTxrq: 'fldu44vSLT2tH4fqh', // Funding: Type
  tblEEIbj6dW5oS4cX: 'fld86l7WsvLm8jm86', // Training (recurring): Type
  tblRNYJ0m1cmJXKKk: 'fldkyFFjqE02A5nPP', // Self-study: Focus ("Category" on its cards)
  tblf3KKYnmgcjVGhD: 'fldKAVyL9lBOFy8Ht', // Advisors: Focus areas
  tbluI5Dll697WiSm8: 'fldtB4DH4pavlH2HF', // Communities: Platform
}

/** The name the table's category field goes by now; null when the page has
 *  none, or the table no longer has the field. */
export function categoryField(
  table: string | null | undefined,
  schema: readonly { id: string; name: string }[]
): string | null {
  const id = table ? CATEGORY_FIELDS[table] : undefined
  return (id && schema.find(f => f.id === id)?.name) || null
}

/** A category as the list shows it: one option, or several with commas
 *  (an edit already holds them that way). Null for none. */
export function categoryText(v: unknown): string | null {
  const parts = (Array.isArray(v) ? v : [v])
    .filter((x): x is string => typeof x === 'string')
    .map(x => x.trim())
    .filter(Boolean)
  return parts.length ? parts.join(', ') : null
}

/** The category of the listing with these fields, keyed by name. */
export function categoryOf(
  table: string | null | undefined,
  schema: readonly { id: string; name: string }[],
  fields: Record<string, unknown>
): string | null {
  const field = categoryField(table, schema)
  return field ? categoryText(fields[field]) : null
}

/** Whether a table keeps its page in a manual order: it has a number
 *  field called Sort. */
export function keepsOrder(
  schema: readonly { name: string; type: string }[]
): boolean {
  return schema.some(f => f.name === SORT_FIELD && f.type === 'number')
}

/** Whether an addition still needs a place before it can be published:
 *  its page keeps a manual order and `sort` (the edit, else the record's
 *  value) is empty. Accept waits for one, because with no Sort the listing
 *  would show at the very top (Tracks @ XLab did, until 28 Oct 2026). */
export function needsPlace(
  type: string,
  schema: readonly { name: string; type: string }[],
  sort: unknown
): boolean {
  return type === 'Add' && keepsOrder(schema) && sortValue(sort) === null
}

/** What Accept says when an addition has no place yet. */
export const NO_PLACE =
  'Pick its position on the page first: with no Sort it would show at the very top.'

/** The slot (0 = top) a listing with this Sort takes among `order`: after
 *  every listing with a lower Sort and every one with none (Airtable puts
 *  those first), before the rest. A tie goes first, because accepting moves
 *  the listing that holds the value down one (roomFor). No Sort is the top. */
export function slotOf(order: Placed[], sort: number | null): number {
  if (sort === null) return 0
  return order.filter(p => p.sort === null || p.sort < sort).length
}

/** Where a listing with this Sort sits among its page's published
 *  listings, as the field list on a change names it (Bryce, 13 Dec 2026:
 *  "make position appear here"): "#3 of 41". The listing is counted once,
 *  whether or not the page shows it yet. */
export function placeText(
  order: Placed[],
  record: string,
  sort: number | null
): string {
  const list = order.filter(p => p.id !== record)
  if (sort === null) return `At the top, with no Sort (of ${list.length + 1})`
  return `#${slotOf(list, sort) + 1} of ${list.length + 1}`
}

/** The Sort that puts a new listing at `slot` (0 = top, order.length =
 *  bottom), between the listings on either side of it: ten after the one
 *  above when the gap allows (the spacing the tables use), else halfway,
 *  else one after it – a value accepting frees by moving the next ones
 *  down (roomFor). Slots among the listings with no Sort count as the top
 *  of the numbered ones. */
export function sortForSlot(order: Placed[], slot: number): number {
  const s = Math.max(0, Math.min(slot, order.length))
  let above: number | null = null
  for (let i = s - 1; i >= 0; i--) {
    const v = order[i].sort
    if (v !== null) {
      above = v
      break
    }
  }
  let below: number | null = null
  for (let i = s; i < order.length; i++) {
    const v = order[i].sort
    if (v !== null) {
      below = v
      break
    }
  }
  if (above === null && below === null) return 10
  if (above === null) {
    const b = below as number
    if (b > 20) return b - 10
    if (b >= 2) return Math.floor(b / 2)
    return b
  }
  if (below === null) return above + 10
  const gap = below - above
  if (gap > 20) return above + 10
  if (gap >= 2) return above + Math.floor(gap / 2)
  return above + 1
}

/** The listings that move down one so `sort` is free for `self`: the one
 *  holding it and each one straight after with no gap (a new 1686 among
 *  1685, 1686, 1687, 1690 moves 1686 and 1687 to 1687 and 1688). Nothing
 *  when the value is free. */
export function roomFor(
  order: Placed[],
  sort: number,
  self?: string
): { id: string; name: string; sort: number }[] {
  const at = new Map<number, Placed[]>()
  for (const p of order) {
    if (p.id === self || p.sort === null) continue
    at.set(p.sort, [...(at.get(p.sort) ?? []), p])
  }
  const out: { id: string; name: string; sort: number }[] = []
  for (let n = sort; at.has(n); n++) {
    for (const p of at.get(n) ?? []) {
      out.push({ id: p.id, name: p.name, sort: n + 1 })
    }
  }
  return out
}

/** A Sort value as the page holds it (text, from an edit or the record)
 *  read back as a number; null for empty or anything that is not one. */
export function sortValue(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  if (typeof v !== 'string' || !v.trim()) return null
  const n = Number(v.trim())
  return Number.isFinite(n) ? n : null
}
