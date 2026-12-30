import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { RULE_CHAT_BY } from '@/lib/admin/queue-rule-edits'
import { RULE_TESTING_REFUSAL } from '@/lib/admin/queue-rule-tested'
import { RULE_REFUSAL } from '@/lib/admin/queue-check'
import { ROOT_ADMINS } from '@/lib/admin/users'

// A rule whose test is still running, or went against Bryce, is on nobody's
// page but its proposer's, and its proposer can't apply it (Bryce, 24 Dec
// 2026: "If a rule ever goes against me, then it's a bad rule and shouldn't
// be suggested").

const OWNER = ROOT_ADMINS[0].email
const ROB = 'rob.demo@example.org'
const PLAIN = { id: 'recRULE0000000001', type: 'Rule', title: 'Passed' }
const HIDDEN = {
  id: 'recRULE0000000002',
  type: 'Rule',
  title: 'Against him',
  ruleTesting: 'hidden',
}
const ROBS = { ...HIDDEN, id: 'recRULE0000000003', [RULE_CHAT_BY]: ROB }
const ALL = [PLAIN, HIDDEN, ROBS]

const h = vi.hoisted(() => ({
  email: '',
  /** What anyone but Bryce is granted. */
  mode: 'suggest',
  item: null as Record<string, unknown> | null,
  applied: [] as string[],
}))
vi.mock('next/cache', () => ({
  revalidateTag: vi.fn(),
  revalidatePath: vi.fn(),
  unstable_cache: (fn: unknown) => fn,
}))
vi.mock('@/lib/admin/auth', () => ({
  canViewQueue: async () => true,
  canWorkQueue: async () => true,
  queueMode: async () => (h.email === OWNER ? 'edit' : h.mode),
  currentAdmin: async () => ({ name: 'Someone', email: h.email }),
}))
vi.mock('@/lib/admin/queue-map', () => ({ mapForStrip: vi.fn() }))
vi.mock('@/lib/admin/queue', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/admin/queue')>()),
  listQueue: async () => ALL,
  getQueueItem: async () => h.item,
  acceptItem: async (item: { id: string }) => {
    h.applied.push(item.id)
  },
}))
vi.mock('@/lib/admin/queue-team-relay', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/admin/queue-team-relay')>()),
  teamRelay: () => ({ online: async () => true }),
}))

import { GET, POST } from './route'

async function listed() {
  const res = await GET(new NextRequest('http://localhost/api/admin/queue'))
  const { items } = (await res.json()) as { items: { id: string }[] }
  return items.map(i => i.id)
}
async function apply(item: Record<string, unknown>, action = 'accept') {
  h.item = item
  const res = await POST(
    new NextRequest('http://localhost/api/admin/queue', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: item.id,
        action,
        did: 'accept',
        shown: item.shown,
      }),
    })
  )
  return { status: res.status, ...((await res.json()) as { error?: string }) }
}

describe('a rule still being tested', () => {
  beforeEach(() => {
    vi.stubEnv('QUEUE_CHAT_OWNERS', '')
    h.applied = []
    h.mode = 'suggest'
  })

  it('is on no page but its proposer’s', async () => {
    h.email = OWNER
    expect(await listed()).toEqual([PLAIN.id])
    h.email = ROB
    expect(await listed()).toEqual([PLAIN.id, ROBS.id])
  })

  it('is not there for Bryce to apply', async () => {
    h.email = OWNER
    expect((await apply(HIDDEN)).status).toBe(404)
    expect(h.applied).toEqual([])
  })

  it('is never a teammate’s to apply or suggest', async () => {
    h.email = ROB
    for (const action of ['accept', 'suggest']) {
      const got = await apply(ROBS, action)
      expect(got).toEqual({ status: 403, error: RULE_REFUSAL })
    }
    expect(h.applied).toEqual([])
  })

  it('can’t be applied yet by a proposer with full edit', async () => {
    h.email = ROB
    h.mode = 'edit'
    const got = await apply(ROBS)
    expect(got).toEqual({ status: 409, error: RULE_TESTING_REFUSAL })
    expect(h.applied).toEqual([])
  })

  it('stays Bryce’s to apply while his chat rewords it', async () => {
    h.email = OWNER
    const reworded = { ...PLAIN, ruleTesting: 'shown', shown: 'as he saw it' }
    expect((await apply(reworded)).status).toBe(200)
    expect(h.applied).toEqual([PLAIN.id])
  })
})
