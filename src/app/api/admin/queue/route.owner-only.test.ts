import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { ROOT_ADMINS } from '@/lib/admin/users'

// The owner's Discord items are his alone (queue-owner-only.ts, 4 December
// 2026, Bryce: "when Comb finds something in my Discord DMs, it only shows
// on my side, not Rob's"). Every read of Queue rows leaves them out for
// anyone else, and opening or acting on one answers as for a row that no
// longer exists. The owner's page is unchanged.

const DISCORD = { id: 'recDISCORDROW0001', source: 'Discord', title: 'CivAI' }
const EMAIL = { id: 'recEMAILROW000001', source: 'Email', title: 'Some org' }
const BOTH = [DISCORD, EMAIL]

const h = vi.hoisted(() => ({
  email: '',
  mode: 'suggest' as 'edit' | 'suggest',
  item: null as Record<string, unknown> | null,
  closed: [] as string[][],
  calls: [] as string[],
}))
vi.mock('next/cache', () => ({
  revalidateTag: vi.fn(),
  revalidatePath: vi.fn(),
  unstable_cache: (fn: unknown) => fn,
}))
vi.mock('@/lib/admin/auth', () => ({
  canViewQueue: async () => true,
  canWorkQueue: async () => true,
  queueMode: async () => h.mode,
  currentAdmin: async () => ({ name: 'Someone', email: h.email }),
}))
vi.mock('@/lib/admin/queue-map', () => ({ mapForStrip: vi.fn() }))
vi.mock('@/lib/admin/queue', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/admin/queue')>()),
  listQueue: async () => BOTH,
  listDecided: async () => BOTH,
  listTeamDone: async () => BOTH,
  queueTargets: async () => ({ names: {}, logos: {}, links: {}, dates: {} }),
  getQueueItems: async () => BOTH,
  listForListing: async () => BOTH,
  getQueueItem: async () => h.item,
  closeHandledRows: async (items: { id: string }[]) => {
    h.closed.push(items.map(i => i.id))
    return []
  },
  saveEdits: async () => {
    h.calls.push('saveEdits')
  },
}))
vi.mock('@/lib/admin/queue-team-relay', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/admin/queue-team-relay')>()),
  teamRelay: () => ({ online: async () => true }),
}))

import { GET, POST } from './route'

const OWNER = ROOT_ADMINS[0].email
const ROB = 'rob.demo@example.org'

async function get(query = '') {
  const res = await GET(
    new NextRequest(`http://localhost/api/admin/queue${query}`)
  )
  return {
    status: res.status,
    body: (await res.json()) as {
      items?: { id: string }[]
      item?: { id: string }
      error?: string
    },
  }
}
const ids = (items?: { id: string }[]) => (items ?? []).map(i => i.id)

async function post(id: string) {
  const res = await POST(
    new NextRequest('http://localhost/api/admin/queue', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, action: 'edit', edits: {} }),
    })
  )
  return { status: res.status, body: (await res.json()) as { error?: string } }
}

beforeEach(() => {
  vi.stubEnv('QUEUE_AGENT_SECRET', 'test-agent-secret')
  vi.stubEnv('QUEUE_CHAT_OWNERS', '')
  h.email = ROB
  h.mode = 'suggest'
  h.item = null
  h.closed = []
  h.calls = []
})
afterEach(() => {
  vi.unstubAllEnvs()
})

describe('the owner sees his Discord items', () => {
  beforeEach(() => {
    h.email = OWNER
    h.mode = 'edit'
  })

  it('in every list', async () => {
    for (const q of [
      '',
      '?decided=1',
      '?ids=a,b',
      '?history=recLISTING0000001',
    ]) {
      expect(ids((await get(q)).body.items)).toEqual([DISCORD.id, EMAIL.id])
    }
  })

  it('and in what the others did', async () => {
    expect(ids((await get('?team=1')).body.items)).toEqual([
      DISCORD.id,
      EMAIL.id,
    ])
  })

  it('opens and works on one', async () => {
    h.item = DISCORD
    expect((await get(`?id=${DISCORD.id}`)).body.item?.id).toBe(DISCORD.id)
    expect((await post(DISCORD.id)).status).toBe(200)
    expect(h.calls).toEqual(['saveEdits'])
  })
})

describe('anyone else never sees them', () => {
  it('in any list', async () => {
    for (const q of [
      '',
      '?decided=1',
      '?ids=a,b',
      '?history=recLISTING0000001',
    ]) {
      expect(ids((await get(q)).body.items)).toEqual([EMAIL.id])
    }
  })

  it('nor what the others did, whatever their grant', async () => {
    for (const mode of ['suggest', 'edit'] as const) {
      h.mode = mode
      const got = await get('?team=1')
      expect(got.status).toBe(401)
      expect(got.body.items).toBeUndefined()
    }
  })

  it('even with full edit', async () => {
    h.mode = 'edit'
    expect(ids((await get()).body.items)).toEqual([EMAIL.id])
  })

  it('cannot open one by its id', async () => {
    h.item = DISCORD
    const got = await get(`?id=${DISCORD.id}`)
    expect(got.status).toBe(404)
    expect(got.body.item).toBeUndefined()
  })

  it('cannot act on one', async () => {
    h.item = DISCORD
    expect((await post(DISCORD.id)).status).toBe(404)
    expect(h.calls).toEqual([])
  })

  it('still opens and works on every other item', async () => {
    h.item = EMAIL
    expect((await get(`?id=${EMAIL.id}`)).body.item?.id).toBe(EMAIL.id)
    expect((await post(EMAIL.id)).status).toBe(200)
    expect(h.calls).toEqual(['saveEdits'])
  })

  it('while the sync their page asks for still covers every row', async () => {
    const got = await get('?sync=1')
    expect(h.closed).toEqual([[DISCORD.id, EMAIL.id]])
    expect(ids(got.body.items)).toEqual([EMAIL.id])
  })

  it('follows QUEUE_CHAT_OWNERS when it names them', async () => {
    vi.stubEnv('QUEUE_CHAT_OWNERS', ROB)
    expect(ids((await get()).body.items)).toEqual([DISCORD.id, EMAIL.id])
  })
})
