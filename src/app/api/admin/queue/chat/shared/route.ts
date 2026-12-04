/*
  The owner's Fable chat on one Queue item, for everyone else who works it
  (30 November 2026, queue-chat-shared.ts has the picture). His chat runs
  on his Mac, which nobody else's browser can reach, so the Mac keeps a
  slim copy of each thread (his words and Fable's written answers) in the
  Airtable table "Queue chat copies" (~/Queue/chat_copy.py). This reads it.

  GET /api/admin/queue/chat/shared?id=<Queue row id>
    → { threads: [{ id, name, messages: [{ role, by?, at, text, files? }] }] }
  GET /api/admin/queue/chat/shared?status=1
    → { rows: { <Queue row id>: { last } } }
    Every item the owner has chatted on, with the time of Fable's newest
    reply there, so a teammate's list puts it under "Fable chats" (2
    December 2026, Bryce: Rob's list should show his chats too). The
    copies are read at most once every 30 seconds per server (a page asks
    every 30 seconds); a failed read answers 502 and the page keeps what it
    had.

  On one of the owner's Discord items, which only he sees
  (queue-owner-only.ts), anyone else gets no threads.

  For anyone who works the Queue ('edit' or 'suggest'); signed out answers
  401, a viewer 403. A person's own copy is left out (their page has the
  thread itself). From the admin's own page only (own-page.ts). One
  Airtable read per call; the panel asks when it opens and about once a
  minute while it stays open.
*/

import { NextRequest } from 'next/server'
import { currentAdmin, queueMode } from '@/lib/admin/auth'
import { notOwnPageRequest } from '@/lib/admin/own-page'
import { getQueueItem } from '@/lib/admin/queue'
import { isQueueOwner, ownerOnly } from '@/lib/admin/queue-owner-only'
import {
  copyEmail,
  copyThread,
  COPY_FIELD,
  COPY_TABLE,
  copyStatusRows,
  type OtherThread,
} from '@/lib/admin/queue-chat-shared'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const ROW_RE = /^rec[A-Za-z0-9]{14}$/

// Every copy's row, address and last reply, as last read, for `?status=1`.
const STATUS_TTL_MS = 30 * 1000
// A safety stop: 20 pages of 100 copies (the table had 307 on 2 Dec 2026).
const STATUS_MAX_PAGES = 20
let statusRead: {
  at: number
  records: { fields?: Record<string, unknown> }[]
} | null = null

/** Every copy that has a last reply, read afresh when the last read is
 *  older than STATUS_TTL_MS. Throws with Airtable's answer on a failure. */
async function copyRecords(
  base: string,
  token: string
): Promise<{ fields?: Record<string, unknown> }[]> {
  if (statusRead && Date.now() - statusRead.at < STATUS_TTL_MS) {
    return statusRead.records
  }
  const records: { fields?: Record<string, unknown> }[] = []
  let offset = ''
  for (let page = 0; page < STATUS_MAX_PAGES; page++) {
    const params = new URLSearchParams({
      filterByFormula: `{${COPY_FIELD.last}}!=''`,
      returnFieldsByFieldId: 'true',
      pageSize: '100',
    })
    for (const f of [COPY_FIELD.row, COPY_FIELD.email, COPY_FIELD.last]) {
      params.append('fields[]', f)
    }
    if (offset) params.set('offset', offset)
    const res = await fetch(
      `https://api.airtable.com/v0/${base}/${COPY_TABLE}?${params}`,
      { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' }
    )
    if (!res.ok) {
      throw new Error(
        `Airtable answered ${res.status}: ${(await res.text()).slice(0, 200)}`
      )
    }
    const data = (await res.json()) as {
      records?: { fields?: Record<string, unknown> }[]
      offset?: string
    }
    records.push(...(data.records ?? []))
    if (!data.offset) {
      statusRead = { at: Date.now(), records }
      return records
    }
    offset = data.offset
  }
  console.warn(
    `[queue-chat-shared] more than ${STATUS_MAX_PAGES * 100} chat copies: the rest are left out`
  )
  statusRead = { at: Date.now(), records }
  return records
}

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
  if (mode !== 'edit' && mode !== 'suggest') {
    return json({ error: 'The chat is for people who work the Queue.' }, 403)
  }
  const token = process.env.AIRTABLE_TOKEN
  const base = process.env.AIRTABLE_BASE_ID
  if (req.nextUrl.searchParams.get('status') === '1') {
    if (!token || !base) return json({ rows: {} })
    try {
      return json({
        rows: copyStatusRows(await copyRecords(base, token), me.email),
      })
    } catch (e) {
      console.warn(
        '[queue-chat-shared] the copies could not be listed:',
        e instanceof Error ? e.message : e
      )
      return json(
        { error: 'The owner’s chats could not be read just now.' },
        502
      )
    }
  }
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
