import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

// POST /api/admin/queue/listing: who may edit a listing the search found,
// and what the page is told when someone else changed it first. The edit
// itself is tested in queue-edit-listing.test.ts.

const h = vi.hoisted(() => ({
  works: true,
  edit: vi.fn(),
  listing: { record: 'recAAAAAAAAAAAAAA', name: 'A prize' },
}))
vi.mock('next/cache', () => ({
  revalidateTag: vi.fn(),
  revalidatePath: vi.fn(),
  unstable_cache: (fn: unknown) => fn,
}))
vi.mock('@/lib/admin/auth', () => ({
  canWorkQueue: async () => h.works,
  currentAdmin: async () => ({ name: 'Rob', email: 'rob@example.org' }),
}))
vi.mock('@/lib/admin/queue', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/admin/queue')>()),
  editListing: h.edit,
  findListing: async () => h.listing,
}))

import { QueueError } from '@/lib/admin/queue'
import { POST } from './route'

const send = (body: unknown, headers: Record<string, string> = {}) =>
  POST(
    new NextRequest('https://aisafety.com/api/admin/queue/listing', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Sec-Fetch-Site': 'same-origin',
        ...headers,
      },
      body: JSON.stringify(body),
    })
  )
const edit = {
  record: h.listing.record,
  edits: { Name: 'B prize', 'Publish?': false },
  seen: { Name: 'A prize' },
}

beforeEach(() => {
  h.works = true
  h.edit.mockReset()
  h.edit.mockResolvedValue({ listing: h.listing, row: null })
})

describe('POST /api/admin/queue/listing', () => {
  it('saves for someone who works the Queue, never the two boxes', async () => {
    const res = await send(edit)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ listing: h.listing, item: null })
    expect(h.edit.mock.calls[0].slice(0, 4)).toEqual([
      h.listing.record,
      { Name: 'B prize' },
      { Name: 'A prize' },
      'Rob',
    ])
  })

  it('refuses a view-only session and a request from another page', async () => {
    h.works = false
    expect((await send(edit)).status).toBe(401)
    h.works = true
    expect((await send(edit, { 'Sec-Fetch-Site': 'cross-site' })).status).toBe(
      403
    )
    expect(h.edit).not.toHaveBeenCalled()
  })

  it('needs a record, the edits and what the page showed', async () => {
    expect((await send({ ...edit, record: '' })).status).toBe(400)
    expect((await send({ ...edit, seen: null })).status).toBe(400)
    expect((await send({ ...edit, edits: ['Name'] })).status).toBe(400)
    expect(h.edit).not.toHaveBeenCalled()
  })

  it('hands back the listing as it is now when it had changed', async () => {
    h.edit.mockRejectedValue(new QueueError('Name was changed.', 409))
    const res = await send(edit)
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({
      error: 'Name was changed.',
      listing: h.listing,
    })
  })
})
