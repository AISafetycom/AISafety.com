/*
  The owner's Fable chat on one Queue item, for everyone else who works it
  (30 November 2026, queue-chat-shared.ts has the picture). His chat runs
  on his Mac, which nobody else's browser can reach, so the Mac keeps a
  slim copy of each thread (his words and Fable's written answers) in the
  Airtable table "Queue chat copies" (~/Queue/chat_copy.py). This reads it.

  GET /api/admin/queue/chat/shared?id=<Queue row id>
    → { threads: [{ id, name, messages: [{ role, by?, at, text, files? }] }] }

  On one of the owner's Discord items, which only he sees
  (queue-owner-only.ts), anyone else gets no threads.

  For anyone who works the Queue ('edit', 'suggest' or 'choose'); signed out answers
  401, a viewer 403. A person's own copy is left out (their page has the
  thread itself). From the admin's own page only (own-page.ts). One
  Airtable read per call; the panel asks when it opens and about once a
  minute while it stays open.
*/

import { NextRequest } from 'next/server'
import { worksQueue } from '@/lib/admin/access'
import { currentAdmin, queueMode } from '@/lib/admin/auth'
import { notOwnPageRequest } from '@/lib/admin/own-page'
import { getQueueItem } from '@/lib/admin/queue'
import { isQueueOwner, ownerOnly } from '@/lib/admin/queue-owner-only'
import {
  copyEmail,
  copyThread,
  COPY_FIELD,
  COPY_TABLE,
  type OtherThread,
} from '@/lib/admin/queue-chat-shared'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const ROW_RE = /^rec[A-Za-z0-9]{14}$/

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
  })
}

export async function GET(req: NextRequest) {
  if (notOwnPageRequest(req, { json: false })) {
    return json(
      { error: 'That request did not come from the Queue page.' },
      403
    )
  }
  const me = await currentAdmin()
  if (!me) return json({ error: 'unauthorized' }, 401)
  const mode = await queueMode()
  if (!worksQueue(mode)) {
    return json({ error: 'The chat is for people who work the Queue.' }, 403)
  }
  const token = process.env.AIRTABLE_TOKEN
  const base = process.env.AIRTABLE_BASE_ID
  const row = req.nextUrl.searchParams.get('id') ?? ''
  if (!ROW_RE.test(row)) return json({ error: 'unknown item' }, 400)
  if (!token || !base) return json({ threads: [] })
  // The owner's chat on one of his Discord items is his alone, as the item
  // is (queue-owner-only.ts).
  if (!isQueueOwner(me.email)) {
    const item = await getQueueItem(row)
    if (item && ownerOnly(item)) return json({ threads: [] })
  }
  const params = new URLSearchParams({
    filterByFormula: `{${COPY_FIELD.row}}='${row}'`,
    returnFieldsByFieldId: 'true',
    maxRecords: '5',
  })
  const res = await fetch(
    `https://api.airtable.com/v0/${base}/${COPY_TABLE}?${params}`,
    { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' }
  )
  if (!res.ok) {
    console.warn(
      `[queue-chat-shared] Airtable answered ${res.status} for ${row}: ${(await res.text()).slice(0, 200)}`
    )
    return json({ error: 'The owner’s chat could not be read just now.' }, 502)
  }
  const data = (await res.json()) as {
    records?: { fields?: Record<string, unknown> }[]
  }
  const mine = me.email.trim().toLowerCase()
  const threads: OtherThread[] = []
  for (const r of data.records ?? []) {
    const t = copyThread(r.fields ?? {})
    if (t && copyEmail(t) !== mine) threads.push(t)
  }
  return json({ threads })
}
