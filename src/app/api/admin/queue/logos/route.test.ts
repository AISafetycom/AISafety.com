import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { TARGETS_PER_CALL } from '@/lib/admin/queue-calls'

const h = vi.hoisted(() => ({
  view: vi.fn(async () => true),
  targets: vi.fn(async (asked: { record: string }[]) => ({
    logos: Object.fromEntries(asked.map(t => [t.record, 'logo'])),
    links: {},
    dates: {},
  })),
}))
vi.mock('@/lib/admin/auth', () => ({ canViewQueue: h.view }))
vi.mock('@/lib/admin/queue', () => ({ queueTargets: h.targets }))

import { POST } from './route'

const ask = async (n: number) => {
  const res = await POST(
    new NextRequest('http://localhost/api/admin/queue/logos', {
      method: 'POST',
      body: JSON.stringify({
        targets: Array.from({ length: n }, (_, i) => ({
          table: 'tbl',
          record: `rec${i}`,
        })),
      }),
    })
  )
  return { status: res.status, body: await res.json() }
}

describe('POST /api/admin/queue/logos', () => {
  beforeEach(() => vi.clearAllMocks())

  it('answers every target of a full call', async () => {
    const r = await ask(TARGETS_PER_CALL)
    expect(r.status).toBe(200)
    expect(Object.keys(r.body.logos)).toHaveLength(TARGETS_PER_CALL)
  })

  it('refuses more than that, rather than leaving some out unsaid', async () => {
    const r = await ask(TARGETS_PER_CALL + 1)
    expect(r.status).toBe(400)
    expect(r.body.error).toMatch(/400/)
    expect(h.targets).not.toHaveBeenCalled()
  })

  it('passes on which records to read again, and nothing else', async () => {
    await POST(
      new NextRequest('http://localhost/api/admin/queue/logos', {
        method: 'POST',
        body: JSON.stringify({
          targets: [
            { table: 'tbl', record: 'rec1', fresh: true, other: 1 },
            { table: 'tbl', record: 'rec2', fresh: 'yes' },
          ],
        }),
      })
    )
    expect(h.targets).toHaveBeenCalledWith([
      { table: 'tbl', record: 'rec1', fresh: true },
      { table: 'tbl', record: 'rec2', fresh: false },
    ])
  })
})
