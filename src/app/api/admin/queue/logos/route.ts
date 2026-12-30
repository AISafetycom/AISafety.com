/*
  Queue names, logos and links in bulk (sessions with the queue area only).

  POST /api/admin/queue/logos  body { targets: [{ table, record, fresh? }] }
    → { names: { "<record id>": "<name>" }, logos: { "<record id>": "<url>" },
        links: { "<record id>": "<url>" },
        dates: { "<record id>": { start, closes } } }

  The list (GET /api/admin/queue) arrives without logos, with each listing's
  name as it was when the item was filed, and a Change row without its
  listing's link, so it is quick; the page calls this the moment the list is
  on screen and fills in the pictures, the names as they are now and the
  links (the link is what S opens). `fresh` reads a record again that was
  read less than five minutes ago, for one that has just been written to. Looking them up means the site's catalog (every
  table, seconds when its cache is cold) plus one read per table for
  unpublished targets, which is why it is not on the list's critical path.
  Read-only. At most TARGETS_PER_CALL targets a call (more is refused: the
  page asks in parts); records without a picture, or without a link, are
  left out of that map. `dates` covers published
  events and training only: the list puts a Change on a listing that
  starts or closes soon in its Urgent section.
*/

import { NextRequest } from 'next/server'
import { canViewQueue } from '@/lib/admin/auth'
import { queueTargets } from '@/lib/admin/queue'
import { TARGETS_PER_CALL } from '@/lib/admin/queue-calls'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
  })
}

export async function POST(req: NextRequest) {
  if (!(await canViewQueue())) return json({ error: 'unauthorized' }, 401)
  let body: Record<string, unknown> = {}
  try {
    const parsed: unknown = await req.json()
    if (parsed && typeof parsed === 'object') {
      body = parsed as Record<string, unknown>
    }
  } catch {
    // handled below
  }
  const targets: { table: string; record: string; fresh: boolean }[] = []
  if (Array.isArray(body.targets)) {
    if (body.targets.length > TARGETS_PER_CALL) {
      return json({ error: `At most ${TARGETS_PER_CALL} targets a call.` }, 400)
    }
    for (const t of body.targets) {
      if (!t || typeof t !== 'object') continue
      const o = t as Record<string, unknown>
      if (typeof o.table !== 'string' || typeof o.record !== 'string') continue
      targets.push({
        table: o.table,
        record: o.record,
        fresh: o.fresh === true,
      })
    }
  }
  try {
    return json(await queueTargets(targets))
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    console.error('[admin-queue] logos', msg)
    return json(
      { error: 'The logos failed; details are in the server log.' },
      502
    )
  }
}
