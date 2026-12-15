/*
  Screenshots on a note or a question in the Queue (Bryce, 15 Dec 2026:
  "I'd also like to be able to paste screenshots. And Rob should be able to
  as well"). Pasted into the Note box (Send to Rob or Keep here), Ask or
  Reply to Bryce, or an answer, they go with what was written: the page
  shrinks each one (picture-shrink.ts) and sends it as base64 with the
  action; the route checks them here, stores them on the site's Blob store
  under queue/notes/ with an unguessable name (queue-note-store.ts), and
  the record keeps the links beside the words: `pictures` on a note, a
  question or a kept note's History entry, `answerPictures` beside an
  answer (queue-suggest.ts, queue-history.ts).

  The store serves its files publicly, so the random name is the access
  control, as for Change a listing's screenshots and the chatbot's full
  transcripts: a link only ever sits in the admin-only Queue row and on the
  Queue page.

  Without a Blob store (the local demo, a contributor's dev server) the
  picture is kept in the record as a data: link instead, so the box still
  works there. The live site never does that: it refuses instead.

  Dependency-free apart from the picture checks it shares with Change a
  listing, so the page, the route and the tests use it.
*/

import { base64Bytes, CHANGE_LIMITS } from './change-request'

export const NOTE_PICTURE_LIMITS = {
  /** On one note, question or answer. */
  count: 4,
  /** One screenshot, after the browser has shrunk it. */
  bytes: CHANGE_LIMITS.pictureBytes,
  /** All of them together: Vercel takes 4.5 MB a request, and base64 makes
   *  the files a third bigger on the way. */
  total: CHANGE_LIMITS.totalBytes,
} as const

/** Where the store keeps them, under the store's own host. */
export const NOTE_PICTURE_FOLDER = 'queue/notes/'

const BLOB_LINK =
  /^https:\/\/[a-z0-9]+\.public\.blob\.vercel-storage\.com\/queue\/notes\/[0-9a-f]{32}\.(png|jpg|webp|gif)$/
const DATA_LINK =
  /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/
/** A data: link to a screenshot that fits NOTE_PICTURE_LIMITS.bytes. */
const MAX_DATA_LINK = Math.ceil((NOTE_PICTURE_LIMITS.bytes * 4) / 3) + 40

/** A link a stored note may show: one of the store's own under
 *  queue/notes/, or a data: link to a picture (the demo). Anything else,
 *  a hand edit or another site's, is no screenshot of a note. */
export function isNotePicture(v: unknown): v is string {
  if (typeof v !== 'string') return false
  if (BLOB_LINK.test(v)) return true
  return v.length <= MAX_DATA_LINK && DATA_LINK.test(v)
}

/** A stored list of screenshots, as far as it reads: the links that are
 *  screenshots of a note, once each, at most NOTE_PICTURE_LIMITS.count. */
export function notePicturesOf(v: unknown): string[] {
  if (!Array.isArray(v)) return []
  const out: string[] = []
  for (const x of v) {
    if (isNotePicture(x) && !out.includes(x)) out.push(x)
    if (out.length >= NOTE_PICTURE_LIMITS.count) break
  }
  return out
}

/** The screenshots a page sent with a note, a question or an answer: a
 *  list of `{ data }`, each the file as base64. Anything wrong is refused,
 *  never trimmed, so what is kept is what the person saw. Whether each one
 *  really is a picture is read off its bytes where it is stored. */
export function sentNotePictures(
  v: unknown
): { ok: true; pictures: string[] } | { ok: false; error: string } {
  if (v === undefined || v === null) return { ok: true, pictures: [] }
  if (!Array.isArray(v)) {
    return { ok: false, error: 'The screenshots could not be read.' }
  }
  if (v.length > NOTE_PICTURE_LIMITS.count) {
    return {
      ok: false,
      error: `At most ${NOTE_PICTURE_LIMITS.count} screenshots go with one note.`,
    }
  }
  const pictures: string[] = []
  let total = 0
  for (const p of v) {
    const data =
      p && typeof p === 'object' && !Array.isArray(p)
        ? (p as Record<string, unknown>).data
        : null
    if (typeof data !== 'string' || !data || !BASE64.test(data)) {
      return { ok: false, error: 'A screenshot could not be read.' }
    }
    const bytes = base64Bytes(data)
    if (bytes > NOTE_PICTURE_LIMITS.bytes) {
      return { ok: false, error: 'A screenshot is over 1 MB.' }
    }
    total += bytes
    pictures.push(data)
  }
  if (total > NOTE_PICTURE_LIMITS.total) {
    return { ok: false, error: 'The screenshots are over 3 MB together.' }
  }
  return { ok: true, pictures }
}

/** The key a record keeps its screenshots under, only when there are any,
 *  so a note without one reads as it always did. */
export function withPictures<K extends string>(
  key: K,
  pictures: unknown
): Partial<Record<K, string[]>> {
  const kept = notePicturesOf(pictures)
  return kept.length ? ({ [key]: kept } as Record<K, string[]>) : {}
}
