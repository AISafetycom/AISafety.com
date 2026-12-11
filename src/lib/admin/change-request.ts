// "Change a listing" (Bryce, 11 December 2026): someone with Queue edit access
// is looking at a public page, right-clicks a listing's card, says what
// should change and adds screenshots. Nothing is written to the listing.
//
// The request is saved as a row in Site corrections, the table the site's
// own "Suggest a correction" form fills, with no email on it. The Queue's
// corrections duty on the owner's Mac (~/Queue/corrections.py, every five
// minutes) picks it up as it does a visitor's: Fable checks the request
// against public pages and files a Change item, or a "needs you" item when
// it cannot be turned into fields. The item then waits in the Queue like
// any other. With no email there is no reply to draft.
//
// Why not the Queue's Fable chat: that chat runs only on an existing Queue
// item, and most listings have none.
//
// Pure: no fetch, no env, no Node imports, so the popup, the route and the
// tests share it.

import { formatDate } from '../format-date'
import { SITE_CORRECTIONS } from '../site-feedback'

export const CHANGE_LIMITS = {
  /** What the person typed. */
  text: 3000,
  /** The card's own words, as the page showed them. */
  card: 1500,
  path: 200,
  query: 300,
  pictures: 4,
  /** One screenshot, after the browser has shrunk it. */
  pictureBytes: 1_000_000,
  /** All of them together: Vercel takes 4.5 MB a request, and base64 makes
   *  the files a third bigger on the way. */
  totalBytes: 3_000_000,
} as const

/** The picture types Fable can see, by their first bytes. */
export type PictureType =
  | 'image/png'
  | 'image/jpeg'
  | 'image/webp'
  | 'image/gif'

export const PICTURE_EXTENSIONS: Record<PictureType, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
}

export interface ChangePicture {
  /** The file as base64, without a data: prefix. */
  data: string
}

export interface ChangeRequest {
  /** The listing's Airtable record id, read off its card. */
  record: string
  text: string
  /** The page the card was on, e.g. '/communities'. */
  path: string
  /** That page's query string, without the '?': its view and filters. */
  query?: string
  /** The card's words as the page showed them. */
  card?: string
  pictures: ChangePicture[]
}

export type ParsedChangeRequest =
  | { ok: true; request: ChangeRequest }
  | { ok: false; error: string }

const RECORD_ID_RE = /^rec[A-Za-z0-9]{14}$/
// The same shape the visitor form takes for a path (site-feedback.ts).
const PATH_RE = /^\/[A-Za-z0-9/_-]*$/
// A query string as the site's own filters write one. Nothing that could
// start a link of its own.
const QUERY_RE = /^[A-Za-z0-9_.~%+&=,:-]*$/
const BASE64_RE = /^[A-Za-z0-9+/]+={0,2}$/

function str(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

/** A page's query string as the popup sends it: without the '?', and left
 *  out altogether when it is long or holds anything unusual. It only says
 *  which view and filters were on, and must never stop a request. */
export function safeQuery(search: string): string {
  const query = search.replace(/^\?/, '')
  return query.length <= CHANGE_LIMITS.query && QUERY_RE.test(query)
    ? query
    : ''
}

/** How many bytes a base64 string holds. */
export function base64Bytes(data: string): number {
  const pad = data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0
  return Math.floor((data.length * 3) / 4) - pad
}

/** Check a request from the popup. Anything wrong is refused, never
 *  trimmed, so what is filed is what the person saw. */
export function parseChangeRequest(body: unknown): ParsedChangeRequest {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'The request is not an object.' }
  }
  const b = body as Record<string, unknown>
  const record = str(b.record)
  if (!RECORD_ID_RE.test(record)) {
    return { ok: false, error: 'That is not a listing.' }
  }
  const text = str(b.text)
  if (!text) return { ok: false, error: 'Say what should change.' }
  if (text.length > CHANGE_LIMITS.text) {
    return {
      ok: false,
      error: `That is over ${CHANGE_LIMITS.text} characters.`,
    }
  }
  const path = str(b.path)
  if (!PATH_RE.test(path) || path.length > CHANGE_LIMITS.path) {
    return { ok: false, error: 'The page is not one of the site’s.' }
  }
  const query = str(b.query)
  if (query.length > CHANGE_LIMITS.query || !QUERY_RE.test(query)) {
    return { ok: false, error: 'The page’s filters could not be read.' }
  }
  const card = str(b.card).replace(/\s+/g, ' ')
  if (card.length > CHANGE_LIMITS.card) {
    return { ok: false, error: 'The card’s text is too long.' }
  }
  const sent = b.pictures === undefined ? [] : b.pictures
  if (!Array.isArray(sent) || sent.length > CHANGE_LIMITS.pictures) {
    return {
      ok: false,
      error: `At most ${CHANGE_LIMITS.pictures} screenshots go with one request.`,
    }
  }
  const pictures: ChangePicture[] = []
  let total = 0
  for (const p of sent) {
    const data =
      p && typeof p === 'object' ? str((p as Record<string, unknown>).data) : ''
    if (!data || !BASE64_RE.test(data)) {
      return { ok: false, error: 'A screenshot could not be read.' }
    }
    const bytes = base64Bytes(data)
    if (bytes > CHANGE_LIMITS.pictureBytes) {
      return { ok: false, error: 'A screenshot is over 1 MB.' }
    }
    total += bytes
    pictures.push({ data })
  }
  if (total > CHANGE_LIMITS.totalBytes) {
    return { ok: false, error: 'The screenshots are over 3 MB together.' }
  }
  return {
    ok: true,
    request: {
      record,
      text,
      path,
      ...(query && { query }),
      ...(card && { card }),
      pictures,
    },
  }
}

/** What kind of picture these bytes are, read off the file itself (never
 *  off what the browser called it). Null for anything else. */
export function pictureType(bytes: Uint8Array): PictureType | null {
  const starts = (...sig: number[]) => sig.every((b, i) => bytes[i] === b)
  if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'image/png'
  if (starts(0xff, 0xd8, 0xff)) return 'image/jpeg'
  if (starts(0x47, 0x49, 0x46, 0x38)) return 'image/gif'
  if (
    starts(0x52, 0x49, 0x46, 0x46) &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp'
  }
  return null
}

// Recurring programs have a table of their own under /training.
const RECURRING_TABLE = 'tblEEIbj6dW5oS4cX'

/** The corrections table's Resource choice for each page a change can be
 *  filed on. /jobs is a feed and /projects is retired: neither is here. */
const RESOURCE_BY_PAGE: Record<string, string> = {
  '/events': 'Events',
  '/training': 'Training programs',
  '/map': 'Field map',
  '/communities': 'Communities',
  '/self-study': 'Self-study',
  '/funding': 'Funding',
  '/media-channels': 'Media channels',
  '/advisors': 'Advisors',
  '/founders': 'Founder toolkit',
}

/** The Resource choice for a listing, or null when no change can be filed
 *  for its page. */
export function resourceFor(listing: {
  table: string
  page: string
}): string | null {
  if (listing.table === RECURRING_TABLE) return 'Recurring training programs'
  return RESOURCE_BY_PAGE[listing.page] ?? null
}

export interface FiledListing {
  table: string
  record: string
  page: string
  name: string
  /** The listing's own link, as the site shows it; null when it has none. */
  link: string | null
}

/** Why no change can be filed for a listing in this state, or null when
 *  one can. The words are the popup's. */
export function notFileable(listing: {
  table: string
  page: string
  state: 'published' | 'unpublished' | 'hidden'
}): string | null {
  if (!resourceFor(listing)) {
    return 'Changes are not filed for this page.'
  }
  if (listing.state === 'unpublished') {
    return 'This is an unpublished suggestion: change it on its own Queue item.'
  }
  if (listing.state === 'hidden') {
    return 'This listing is hidden from the site.'
  }
  return null
}

/** The row's Correction text: the person's words first, then where they
 *  came from.
 *
 *  The order matters to the Mac. Its corrections duty takes the first link
 *  in the text as the listing's own website (correction_url), and finds
 *  the listing by that link before trying its name. So a link the person
 *  typed comes first, then the listing's own link, and the screenshots
 *  last. The page is written without "https://" so it is never that link. */
export function correctionText(o: {
  request: ChangeRequest
  /** Who filed it, as the Queue names people (cleanName). */
  by: string
  listing: FiledListing
  /** Where the screenshots were stored, in order. */
  pictureUrls: readonly string[]
  at: Date
}): string {
  const { request, listing } = o
  const where = `aisafety.com${request.path}${request.query ? `?${request.query}` : ''}`
  const lines = [
    request.text,
    '',
    `Filed by ${o.by} with "Change a listing" on ${where}, ${formatDate(o.at)}. No reply is needed.`,
    `Listing: ${listing.name} (record ${listing.record}).`,
  ]
  if (listing.link) lines.push(`Its link on the site: ${listing.link}`)
  if (request.card) lines.push(`Its card read: ${request.card}`)
  if (o.pictureUrls.length) {
    lines.push(
      o.pictureUrls.length === 1 ? 'Screenshot:' : 'Screenshots:',
      ...o.pictureUrls
    )
  }
  return lines.join('\n')
}

/** The Site corrections row, by field id. No email: nobody is to be
 *  answered. */
export function correctionRow(o: {
  text: string
  listing: FiledListing
  path: string
}): { table: string; fields: Record<string, string> } {
  const f = SITE_CORRECTIONS
  const resource = resourceFor(o.listing)
  return {
    table: f.table,
    fields: {
      [f.correction]: o.text,
      // As the visitor form records it: 'events', not '/events'.
      [f.page]: o.path.replace(/^\//, '') || 'home',
      [f.listingName]: o.listing.name,
      ...(resource && { [f.resource]: resource }),
    },
  }
}

/** An open Queue item on the listing, as the popup lists it. */
export interface OpenItem {
  id: string
  title: string
  source: string
}

/** What the popup is told about a listing before anything is sent. */
export interface ChangeListingInfo {
  name: string
  page: string
  /** Why nothing can be filed for it; null when a change can be. */
  blocked: string | null
  open: OpenItem[]
  /** False off the live site: a request is checked and logged, not saved. */
  saves: boolean
}
