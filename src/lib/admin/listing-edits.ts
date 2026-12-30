/*
 * Who edited a listing the Queue's search found, and which fields (Bryce,
 * 22 Dec 2026: "make it so that we can edit records in queue so that we
 * don't have to go into Airtable"). Such an edit has no Queue row to keep
 * its line of history on, and most listings predate the Queue, so the lines
 * live here: one Upstash list per listing, oldest first, in the shape of a
 * row's own history entries (queue-history.ts). The listing's History shows
 * them among the lines of its rows.
 *
 * Airtable cannot say who: every write from the site is made with the same
 * token, so its own revision history names one account for everybody.
 *
 * It is history on the listing. The latest edits by anyone but the owner are
 * also kept in one list, with the listing's name, for his "Rob: 5 new"
 * (queue-team-done.ts, 30 Dec 2026).
 */

import { Redis } from '@upstash/redis'
import { isRecordId } from './airtable'
import { historyOf, type HistoryEntry } from './queue-history'
import { teamEditOf, type TeamEdit } from './queue-team-done'

const PREFIX = 'aisafety:queue:listing-edits:'
/** The most lines kept for one listing; the oldest go first. */
const MAX_EDITS = 100
/** Beside the lists of the listings: no record id has a dash. */
const TEAM_KEY = `${PREFIX}by-the-team`
const MAX_TEAM_EDITS = 300

// Same env fallbacks as lib/assistant/rate-limit.ts.
const restUrl =
  process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL
const restToken =
  process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN
const redis =
  restUrl && restToken ? new Redis({ url: restUrl, token: restToken }) : null

// A dev server has no Redis: its lines are kept until it stops, so the
// local demo shows them. On globalThis, since each route is its own bundle.
const held = globalThis as unknown as {
  __listingEdits?: Map<string, unknown[]>
  __teamEdits?: TeamEdit[]
}

/** Notes that `by` edited these fields of the listing just now. Throws when
 *  the line cannot be kept: the edit itself is already saved, so the caller
 *  logs it and carries on. */
export async function noteListingEdit(
  record: string,
  by: string | null,
  fields: string[],
  at: string = new Date().toISOString()
): Promise<void> {
  if (!isRecordId(record)) throw new Error(`"${record}" is not a record id`)
  const entry = { at, by, did: 'fix', fields }
  if (redis) {
    const key = PREFIX + record
    await redis.rpush(key, entry)
    await redis.ltrim(key, -MAX_EDITS, -1)
    return
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Upstash Redis is not set up on this server')
  }
  const all = (held.__listingEdits ??= new Map())
  all.set(record, [...(all.get(record) ?? []), entry].slice(-MAX_EDITS))
}

/** The edits made to a listing where the search found it, oldest first. */
export async function listingEdits(record: string): Promise<HistoryEntry[]> {
  if (!isRecordId(record)) return []
  return historyOf(
    redis
      ? await redis.lrange(PREFIX + record, 0, -1)
      : (held.__listingEdits?.get(record) ?? [])
  )
}

/** Keeps an edit by someone other than the owner for his list. Throws when
 *  it cannot, as noteListingEdit does. */
export async function noteTeamEdit(edit: TeamEdit): Promise<void> {
  if (redis) {
    await redis.rpush(TEAM_KEY, edit)
    await redis.ltrim(TEAM_KEY, -MAX_TEAM_EDITS, -1)
    return
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Upstash Redis is not set up on this server')
  }
  held.__teamEdits = [...(held.__teamEdits ?? []), edit].slice(-MAX_TEAM_EDITS)
}

/** Those edits, oldest first. */
export async function teamEdits(): Promise<TeamEdit[]> {
  const all: unknown[] = redis
    ? await redis.lrange(TEAM_KEY, 0, -1)
    : (held.__teamEdits ?? [])
  return all.map(teamEditOf).filter((e): e is TeamEdit => e !== null)
}
