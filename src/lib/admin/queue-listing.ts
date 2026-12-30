import type { AttachmentInfo, FieldInfo } from './queue'
import { QUEUE_TABLE_ID } from './queue-prepared'
import type { SearchExcerpt } from './queue-search'

// A listing found by its record id from the Queue's search box (Bryce,
// 16 Nov 2026: "Let's make searching Q for a record ID come up with that
// listing"). A note from Fable names the listings it compared by id, and
// most of them have nothing waiting in the Queue: the published round of a
// program, an older listing a new one might duplicate. The page reads the
// listing itself and shows it, whatever the Queue holds.

/** Where a listing stands: on the site, a suggestion nobody has published
 *  yet, or hidden (archived). */
export type ListingState = 'published' | 'unpublished' | 'hidden'

export interface FoundListing {
  table: string
  record: string
  /** The resource page its table feeds. */
  page: string
  /** Its name column; empty when the record has none. */
  name: string
  state: ListingState
  /** The record in Airtable; null with no base configured. The link is
   *  built on the server, since the base id stays out of this repository. */
  airtable: string | null
  /** The record as it is now, keyed by field name (pictures as links). */
  fields: Record<string, unknown>
  attachments: Record<string, AttachmentInfo[]>
  schema: FieldInfo[]
}

/** A listing the search's words found, in any state, as one quiet line
 *  of the results (queue-listing-search.ts). Opened, it is read in full
 *  by its record id, as a pasted id is. */
export interface ListingMatch {
  table: string
  record: string
  page: string
  name: string
  state: ListingState
  /** Every word is in its name. */
  inName: boolean
  /** Where the words were found when some are not in the name. */
  excerpt: SearchExcerpt | null
}

/** What one search through the listings answers: the best matches, and
 *  whether more were left out (more words narrow it). */
export interface ListingSearch {
  listings: ListingMatch[]
  more: boolean
}

/** Read off the record's two boxes: Hide? outranks Publish?, as on the
 *  site, which shows a record only with Publish? ticked and Hide? not. */
export function listingState(fields: Record<string, unknown>): ListingState {
  if (fields['Hide?'] === true) return 'hidden'
  return fields['Publish?'] === true ? 'published' : 'unpublished'
}

export const LISTING_STATE_LABEL: Record<ListingState, string> = {
  published: 'Published',
  unpublished: 'Not published',
  hidden: 'Hidden',
}

/** What each state means, for the tag's tooltip. */
export const LISTING_STATE_NOTE: Record<ListingState, string> = {
  published: 'On the site now',
  unpublished: 'A suggestion nobody has published',
  hidden: 'Hidden from the site (archived)',
}

// Recurring programs live under /training's "recurring" view.
const RECURRING_TABLE = 'tblEEIbj6dW5oS4cX'

/** The resource tables with the page each one feeds, the busiest first:
 *  the tables whose listings the Queue can show (findListing in queue.ts). */
export const LISTING_TABLES: readonly [table: string, page: string][] = [
  ['tblXbN9swwldwq8f7', '/events'],
  ['tbli1YSCpIuNY2DvL', '/training'],
  [RECURRING_TABLE, '/training'],
  ['tblvzbGL9q9dOO9Nc', '/map'],
  ['tbluI5Dll697WiSm8', '/communities'],
  ['tblRNYJ0m1cmJXKKk', '/self-study'],
  ['tblzMTLDZWZKqTxrq', '/funding'],
  ['tblCTOMzyH3vILL5I', '/media-channels'],
  ['tblf3KKYnmgcjVGhD', '/advisors'],
  ['tbl59Ye8oxvPjoVJv', '/founders'],
  ['tblHT29QNgMYKB8iW', '/projects'],
]
const LISTING_TABLE_IDS = new Set(LISTING_TABLES.map(([table]) => table))

// A listing named in the address: "#listing-rec…", beside an item's
// "#rec…". The two are told apart because Airtable reads a record by its id
// from any table, so a listing's id asked for as an item comes back as one.
const LISTING_HASH_RE = /^#listing-(rec[A-Za-z0-9]{14})$/

/** Pure: the address bar's hash for a listing. */
export function listingHash(record: string): string {
  return `#listing-${record}`
}

/** Pure: the listing a hash names, or null. */
export function listingInHash(hash: string): string | null {
  return LISTING_HASH_RE.exec(hash)?.[1] ?? null
}

const AIRTABLE_RECORD_RE =
  /^https?:\/\/(?:www\.)?airtable\.com\/app[A-Za-z0-9]{14}\/(tbl[A-Za-z0-9]{14})\/(?:viw[A-Za-z0-9]{14}\/)?(rec[A-Za-z0-9]{14})\/?(?:[?#].*)?$/

/** Pure: where in the Queue a link to an Airtable record goes, or null when
 *  it stays as it is (Bryce, 30 Dec 2026, on a review whose "2026" opened
 *  the record of a published round: "It should not link to Airtable unless
 *  really necessary, link to Queue instead"). A listing opens as its waiting
 *  item, or as the listing itself when nothing waits on it; a Queue row
 *  opens as that item. A record of any other table has no view here, and
 *  `own`, the ids of the item the link is read on, would only open the same
 *  item again: both keep Airtable. */
export function queueLinkOf(
  href: string,
  own: readonly (string | null | undefined)[] = []
): string | null {
  const m = AIRTABLE_RECORD_RE.exec(href)
  if (!m) return null
  const [, table, record] = m
  if (own.includes(record)) return null
  if (table === QUEUE_TABLE_ID) return `/admin/queue#${record}`
  if (!LISTING_TABLE_IDS.has(table)) return null
  return `/admin/queue${listingHash(record)}`
}

/** The page as the Queue words it: recurring programs say so. */
export function listingPageLabel(
  listing: Pick<FoundListing, 'table' | 'page'>
): string {
  return listing.table === RECURRING_TABLE
    ? `${listing.page} (recurring)`
    : listing.page
}

/** The live page, landing on the listing's card (every site card carries
 *  its record id as an anchor); null for a listing the site does not show. */
export function listingSiteUrl(
  listing: Pick<FoundListing, 'table' | 'record' | 'page' | 'state'>
): string | null {
  if (listing.state !== 'published') return null
  const view = listing.table === RECURRING_TABLE ? '?view=recurring' : ''
  return `https://aisafety.com${listing.page}${view}#${listing.record}`
}
