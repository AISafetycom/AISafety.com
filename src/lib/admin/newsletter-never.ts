/*
  What "Never put it in a newsletter" replaced (24 Dec 2026), so that putting
  the card back undoes that and no more. "Never" sets the listing's
  Newsletter hold to "Site only" (newsletter-listing.ts); a "Site only"
  somebody else chose looks the same in Airtable, and must stay.

  So the hold the listing had before is noted here, in Upstash, by its record
  id: Undo and Put back both find it, from any computer, and in the draft a
  rebuild makes too. Every removal of a listing's card notes or clears it, so
  a note is always about the latest one. No note = that removal didn't set the
  hold, or it can't be told: the hold then stays, and the page says so.

  Without Upstash (a laptop) the notes live in this process.
*/

import { Redis } from '@upstash/redis'

const PREFIX = 'aisafety:newsletter:hold-before-never:'
/** Longer than any issue waits for its approval. */
const SECONDS = 30 * 24 * 60 * 60

// The same Upstash database the site's analytics use.
const restUrl =
  process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL
const restToken =
  process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN
const store =
  restUrl && restToken ? new Redis({ url: restUrl, token: restToken }) : null

/** The hold before "Never" ("Until details are out"), null for none. */
interface Before {
  hold: string | null
}

// On globalThis: the dev server may load this file once per route.
const g = globalThis as { __newsletterNever?: Map<string, Before> }
const local = (g.__newsletterNever ??= new Map())

const failed = (what: string, recordId: string, err: unknown) =>
  console.warn(
    `[newsletter] ${what} the hold ${recordId} had before Never failed: ${err instanceof Error ? err.message : String(err)}`
  )

/** Note what a removal's "Never" replaced; null when that removal didn't
 *  set the hold. Never throws: the card is already out of the email, and
 *  without the note the hold stays when it's put back. */
export async function noteBeforeNever(
  recordId: string,
  before: Before | null
): Promise<void> {
  try {
    if (!store) {
      if (before) local.set(recordId, before)
      else local.delete(recordId)
    } else if (before)
      await store.set(PREFIX + recordId, before, { ex: SECONDS })
    else await store.del(PREFIX + recordId)
  } catch (err) {
    failed('noting', recordId, err)
  }
}

/** What the latest removal's "Never" replaced; null when it set nothing or
 *  that can't be told. Never throws, for the same reason. */
export async function beforeNever(recordId: string): Promise<Before | null> {
  try {
    if (!store) return local.get(recordId) ?? null
    return (await store.get<Before>(PREFIX + recordId)) ?? null
  } catch (err) {
    failed('reading', recordId, err)
    return null
  }
}
