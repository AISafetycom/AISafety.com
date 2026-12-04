import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

// GET /api/admin/queue/chat/shared?status=1: the owner's copied chats as
// list rows for a teammate, with the session and Airtable replaced. No
// network.

const h = vi.hoisted(() => ({
  me: null as { email: string; name: string } | null,
  mode: null as 'edit' | 'suggest' | 'view' | null,
  // The Queue row a thread is asked for, as getQueueItem reads it.
  item: null as { source: string } | null,
  itemReads: 0,
}))
vi.mock('@/lib/admin/auth', () => ({
  currentAdmin: async () => h.me,
  queueMode: async () => (h.me ? h.mode : null),
}))
vi.mock('@/lib/admin/queue', () => ({
  getQueueItem: async () => {
    h.itemReads++
    return h.item
  },
}))

import { COPY_FIELD } from '@/lib/admin/queue-chat-shared'
import { ROOT_ADMINS } from '@/lib/admin/users'

const ROUTE = 'http://localhost/api/admin/queue/chat/shared'
const ROB = { email: 'rob@example.org', name: 'Rob Demo' }

function copy(row: string, last: string, email = 'bryce@example.org') {
  return {
    id: `rec${row.slice(3, 17)}`,
    fields: {
      [COPY_FIELD.row]: row,
      [COPY_FIELD.email]: email,
      [COPY_FIELD.last]: last,
    },
  }
}

let pages: { records: unknown[]; offset?: string }[] = []
let asked: string[] = []
let fail = false

beforeEach(() => {
  vi.resetModules()
  vi.stubEnv('AIRTABLE_TOKEN', 'test-token')
  vi.stubEnv('AIRTABLE_BASE_ID', 'appTEST')
  h.me = ROB
  h.mode = 'suggest'
  h.item = { source: 'Email' }
  h.itemReads = 0
  asked = []
  fail = false
  pages = [
    {
      records: [
        copy('recAAAAAAAAAAAAAA', '2026-12-02T05:00:00Z'),
        copy('recBBBBBBBBBBBBBB', '2026-12-01T09:00:00Z', ROB.email),
      ],
      offset: 'next-page',
    },
    { records: [copy('recCCCCCCCCCCCCCC', '2026-11-30T08:00:00Z')] },
  ]
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      asked.push(url)
      if (fail) return new Response('busy', { status: 503 })
      const offset = new URL(url).searchParams.get('offset')
      const page = offset ? pages[1] : pages[0]
      return new Response(JSON.stringify(page), { status: 200 })
    })
  )
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

async function status() {
  const { GET } = await import('./route')
  const res = await GET(new NextRequest(`${ROUTE}?status=1`))
  return {
    status: res.status,
    body: (await res.json()) as { rows?: unknown; error?: string },
  }
}

describe('the owner’s chats as list rows', () => {
  it('reads every page of copies, leaving out the asker’s own', async () => {
    const got = await status()
    expect(got.status).toBe(200)
    expect(got.body.rows).toEqual({
      recAAAAAAAAAAAAAA: { last: '2026-12-02T05:00:00Z' },
      recCCCCCCCCCCCCCC: { last: '2026-11-30T08:00:00Z' },
    })
    expect(asked).toHaveLength(2)
    const first = new URL(asked[0]).searchParams
    expect(first.getAll('fields[]')).toEqual([
      COPY_FIELD.row,
      COPY_FIELD.email,
      COPY_FIELD.last,
    ])
    expect(first.get('filterByFormula')).toBe(`{${COPY_FIELD.last}}!=''`)
  })
  it('reads Airtable again only after 30 seconds', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      await status()
      await status()
      expect(asked).toHaveLength(2)
      vi.setSystemTime(Date.now() + 31_000)
      await status()
      expect(asked).toHaveLength(4)
    } finally {
      vi.useRealTimers()
    }
  })
  it('answers 502 when Airtable fails, and only to people who work the Queue', async () => {
    fail = true
    expect((await status()).status).toBe(502)
    h.mode = 'view'
    expect((await status()).status).toBe(403)
    h.me = null
    expect((await status()).status).toBe(401)
  })
})

describe('the owner’s chat on one of his Discord items', () => {
  async function thread(row: string) {
    const { GET } = await import('./route')
    const res = await GET(new NextRequest(`${ROUTE}?id=${row}`))
    return (await res.json()) as { threads?: unknown[] }
  }

  it('is not read for anyone else', async () => {
    h.item = { source: 'Discord' }
    expect((await thread('recAAAAAAAAAAAAAA')).threads).toEqual([])
    expect(asked).toHaveLength(0)
  })

  it('leaves every other item’s threads to be read as before', async () => {
    await thread('recAAAAAAAAAAAAAA')
    expect(h.itemReads).toBe(1)
    expect(asked).toHaveLength(1)
  })

  it('costs the owner no extra read', async () => {
    h.me = { email: ROOT_ADMINS[0].email, name: 'Bryce' }
    h.mode = 'edit'
    h.item = { source: 'Discord' }
    await thread('recAAAAAAAAAAAAAA')
    expect(h.itemReads).toBe(0)
    expect(asked).toHaveLength(1)
  })
})
