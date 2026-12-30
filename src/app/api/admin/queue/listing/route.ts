/*
  A listing edited where the Queue's search found it (editListing in
  src/lib/admin/queue.ts), with no Queue item behind it.

  POST /api/admin/queue/listing  body { record, edits, seen }
       → { listing, item }

  Writes straight onto the listing, live or not, so it takes a Queue grant
  that writes: 'edit', or a teammate's ('suggest' or 'choose'), for whom
  fixing a listing after its decision works the same. Hide? is the one
  exception: taking a listing off the site is a decision, so 'suggest' is
  refused it. `seen` is what the page
  showed in each field edited: one that reads differently by now is refused
  (409, with `listing` as it is now). `listing` is the listing as it is after the write; `item` the
  Queue row that published it, when the edit went onto that row too.
  Pictures go through /api/admin/queue/upload.
*/

import { NextRequest } from 'next/server'
import { canWorkQueue, currentAdmin, queueMode } from '@/lib/admin/auth'
import { notOwnPageRequest } from '@/lib/admin/own-page'
import {
  editListing,
  findListing,
  getQueueItem,
  QueueError,
  sanitiseEdits,
} from '@/lib/admin/queue'
import { actingAs } from '@/lib/admin/queue-actor'
import { HIDE_REFUSAL } from '@/lib/admin/queue-check'
import { HIDE_FIELD } from '@/lib/admin/queue-fields'
import { isQueueOwner, ownerOnly } from '@/lib/admin/queue-owner-only'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
  })
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

export async function POST(req: NextRequest) {
  if (notOwnPageRequest(req, { json: true })) {
    return json(
      { error: 'That request did not come from the Queue page.' },
      403
    )
  }
  if (!(await canWorkQueue())) return json({ error: 'unauthorized' }, 401)
  let body: Record<string, unknown> = {}
  try {
    const parsed: unknown = await req.json()
    if (isObject(parsed)) body = parsed
  } catch {
    // empty body: handled below
  }
  const record = typeof body.record === 'string' ? body.record : ''
  if (!record || !isObject(body.edits) || !isObject(body.seen)) {
    return json({ error: 'Nothing to save.' }, 400)
  }
  const { edits, seen } = body
  if (HIDE_FIELD in edits && (await queueMode()) === 'suggest') {
    return json({ error: HIDE_REFUSAL }, 403)
  }
  const me = await currentAdmin()
  const by = me?.name || me?.email || null
  const owner = isQueueOwner(me?.email)
  try {
    const { listing, row } = await actingAs(me?.email, () =>
      editListing(
        record,
        sanitiseEdits(edits, { hide: true }),
        seen,
        by,
        item => owner || !ownerOnly(item)
      )
    )
    console.log(
      `[admin-queue] edited ${Object.keys(edits).join(', ')} on ${record} "${listing.name}" by ${by ?? '?'}`
    )
    return json({ listing, item: row ? await getQueueItem(row) : null })
  } catch (e) {
    if (e instanceof QueueError) {
      // The page shows what the listing holds now, beside what was typed.
      const listing =
        e.status === 409 ? await findListing(record).catch(() => null) : null
      return json(
        { error: e.detail, ...(listing ? { listing } : {}) },
        e.status
      )
    }
    console.error(
      '[admin-queue] listing edit',
      e instanceof Error ? e.message : e
    )
    return json(
      { error: 'The queue could not do that; details are in the server log.' },
      502
    )
  }
}
