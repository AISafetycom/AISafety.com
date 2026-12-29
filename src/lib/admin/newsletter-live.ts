/*
  Two people on /admin/newsletter at once (24 Dec 2026, Bryce: "Can we make
  it so that the previews stay live for when Rob or I make changes").

  - After every edit the draft's new version (the checksum of its email) is
    noted here, in Upstash. A page with that draft's preview open asks for it
    every few seconds (/api/admin/newsletter/live), so a change made on one
    computer shows on the other without ActiveCampaign being read each time.
    Nothing is noted about who made the change.
  - Edits to one draft take turns. Each one reads the email, changes it and
    writes the whole of it back, which can take ActiveCampaign ten seconds:
    two side by side would each write back without the other's change.

  Without Upstash (a laptop) both live in this process.
*/

import { randomUUID } from 'node:crypto'
import { Redis } from '@upstash/redis'

const VERSION_PREFIX = 'aisafety:newsletter:draft-version:'
/** Longer than any issue waits for its approval. */
const VERSION_SECONDS = 30 * 24 * 60 * 60

const LOCK_PREFIX = 'aisafety:newsletter:edit-lock:'
/** Longer than an edit takes at ActiveCampaign's slowest, so a lock left
 *  behind by a server that died lets go by itself. */
const LOCK_SECONDS = 120
const LOCK_WAIT_MS = 25_000
const LOCK_RETRY_MS = 250

// The same Upstash database the site's analytics use.
const restUrl =
  process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL
const restToken =
  process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN
const store =
  restUrl && restToken ? new Redis({ url: restUrl, token: restToken }) : null

// On globalThis: the dev server may load this file once per route.
const g = globalThis as {
  __newsletterLive?: { versions: Map<string, string>; locks: Map<string, true> }
}
const local = (g.__newsletterLive ??= { versions: new Map(), locks: new Map() })

/** Note a draft's version after an edit. Never throws: the edit has gone
 *  through by then, and pages that miss the note still see the change on
 *  their next full read. */
export async function noteDraftVersion(
  draftId: string,
  version: string
): Promise<void> {
  try {
    if (store)
      // The "v" keeps it text: Upstash hands back a checksum that happens to
      // be all digits as a number, and a long one loses its last digits.
      await store.set(VERSION_PREFIX + draftId, `v${version}`, {
        ex: VERSION_SECONDS,
      })
    else local.versions.set(draftId, version)
  } catch (err) {
    console.warn(
      `[newsletter] noting draft ${draftId}'s version failed: ${err instanceof Error ? err.message : String(err)}`
    )
  }
}

/** The version the last edit on the page left the draft at; null when it
 *  hasn't been edited there (lately). */
export async function notedDraftVersion(
  draftId: string
): Promise<string | null> {
  if (!store) return local.versions.get(draftId) ?? null
  const v = await store.get<string>(VERSION_PREFIX + draftId)
  return v == null ? null : v.replace(/^v/, '')
}

/** Another edit kept the draft's turn for longer than this one could wait. */
export class EditBusyError extends Error {}

/** Run one edit of a draft once any other edit of it has finished. Throws
 *  EditBusyError when its turn doesn't come. */
export async function inTurn<T>(
  draftId: string,
  edit: () => Promise<T>,
  waitMs = LOCK_WAIT_MS
): Promise<T> {
  const key = LOCK_PREFIX + draftId
  const mine = randomUUID()
  const until = Date.now() + waitMs
  while (!(await claim(key, mine))) {
    if (Date.now() >= until)
      throw new EditBusyError(`draft ${draftId} is still being edited`)
    await new Promise(r => setTimeout(r, LOCK_RETRY_MS))
  }
  try {
    return await edit()
  } finally {
    await release(key, mine)
  }
}

async function claim(key: string, mine: string): Promise<boolean> {
  if (store) {
    try {
      const set = await store.set(key, mine, { nx: true, ex: LOCK_SECONDS })
      return set === 'OK'
    } catch (err) {
      // Upstash is down: the edit goes on, and says so itself (it checks the
      // approval lock there too, and refuses when it can't).
      console.warn(
        `[newsletter] claiming ${key} failed: ${err instanceof Error ? err.message : String(err)}`
      )
      return true
    }
  }
  if (local.locks.has(key)) return false
  local.locks.set(key, true)
  return true
}

/** Never throws: the edit's own outcome is what the page needs to hear, and
 *  the lock runs out by itself. */
async function release(key: string, mine: string): Promise<void> {
  if (!store) {
    local.locks.delete(key)
    return
  }
  try {
    // Not another edit's lock, should this one have outlasted its own.
    if ((await store.get<string>(key)) === mine) await store.del(key)
  } catch (err) {
    console.warn(
      `[newsletter] releasing ${key} failed: ${err instanceof Error ? err.message : String(err)}`
    )
  }
}
