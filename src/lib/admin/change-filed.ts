/*
 * Who filed each "Change a listing" request (change-request.ts), so the
 * Queue can show the item it becomes as the team's own find and say who
 * found it, not as a visitor's request.
 *
 * The request reaches the Queue as a Site corrections row, the same door a
 * visitor's correction uses, and the row's words ("Filed by Rob with …")
 * prove nothing: anyone can type them into the public form. So the admin
 * route, and only it, notes here which rows it saved: one Upstash hash,
 * Site corrections record id → the teammate's name. The Queue's corrections
 * duty writes that same record id onto the Queue item it files (the
 * Proposal's `submission.record`, ~/Queue/corrections.py _finish_row), so
 * the Queue page can match an item to its note. A visitor can reach neither
 * the hash nor that id.
 *
 * A lost or unwritten note is harmless: the item shows under Requests, as
 * it did before this existed.
 */

import { Redis } from '@upstash/redis'

const KEY = 'aisafety:change-request:filed'

// Same env fallbacks as lib/assistant/rate-limit.ts.
const restUrl =
  process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL
const restToken =
  process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN
const redis =
  restUrl && restToken ? new Redis({ url: restUrl, token: restToken }) : null

const RECORD_ID_RE = /^rec[A-Za-z0-9]{14}$/

/** The hash as the Queue reads it: Site corrections record id → who filed
 *  it. An entry that is not a record id with a name is left out, with a
 *  warning, so one bad entry cannot pass for a team find. */
export function filedNames(
  hash: Record<string, unknown> | null | undefined
): Record<string, string> {
  const names: Record<string, string> = {}
  for (const [id, value] of Object.entries(hash ?? {})) {
    const name = typeof value === 'string' ? value.trim() : ''
    if (!RECORD_ID_RE.test(id) || !name) {
      console.warn(`[change-filed] ignoring a malformed entry: ${id}`)
      continue
    }
    names[id] = name
  }
  return names
}

/** Notes that `by` filed the Site corrections row `correction` with
 *  "Change a listing". Throws when the note cannot be written (no Redis, or
 *  Redis refuses): the caller says so and carries on, since the row itself
 *  is saved. */
export async function recordFiled(
  correction: string,
  by: string
): Promise<void> {
  if (!RECORD_ID_RE.test(correction)) {
    throw new Error(`"${correction}" is not a record id`)
  }
  if (!by.trim()) throw new Error('no name to record')
  if (!redis) throw new Error('Upstash Redis is not set up on this server')
  await redis.hset(KEY, { [correction]: by.trim() })
}

/** Every row filed with "Change a listing": Site corrections record id →
 *  who filed it. Empty on a server without Redis (a dev server), where
 *  nothing is filed either. */
export async function filedChanges(): Promise<Record<string, string>> {
  if (!redis) return {}
  return filedNames(await redis.hgetall<Record<string, unknown>>(KEY))
}
