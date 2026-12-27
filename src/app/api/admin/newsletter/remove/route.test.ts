import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

// POST /api/admin/newsletter/remove with the draft and Airtable replaced:
// "Never put it in a newsletter" (24 Dec 2026) reaches the listing only
// after its card is out of the draft, and only as a yes or no.

const h = vi.hoisted(() => ({
  steps: [] as unknown[][],
  counted: [] as string[],
  refuse: false,
}))

vi.mock('@/lib/admin/auth', () => ({ canSendNewsletter: async () => true }))
vi.mock('@/lib/admin/newsletter', () => {
  class RemoveCardError extends Error {
    detail = 'that card isn’t in this draft'
  }
  return {
    DraftProblemError: class extends Error {},
    RemovalCopyError: class extends Error {},
    RemoveCardError,
    isNewsletterConfigured: () => true,
    removeDraftCard: async (...args: unknown[]) => {
      if (h.refuse) throw new RemoveCardError()
      h.steps.push(['remove', ...args])
      return { cards: [], removed: [] }
    },
  }
})
vi.mock('@/lib/admin/newsletter-listing', () => ({
  untickNewsletter: async (...args: unknown[]) => {
    h.steps.push(['untick', ...args])
    return { status: 'unticked' }
  },
}))
vi.mock('@/lib/admin/newsletter-edit-counts', () => ({
  countCardEdit: async (kind: string) => void h.counted.push(kind),
}))

import { POST } from './route'

const KEY = 'recLISTING0000001'

function post(body: Record<string, unknown>) {
  return POST(
    new NextRequest('http://localhost/api/admin/newsletter/remove', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Sec-Fetch-Site': 'same-origin',
      },
      body: JSON.stringify({ campaign: '12', group: 'g0', key: KEY, ...body }),
    })
  )
}

beforeEach(() => {
  h.steps = []
  h.counted = []
  h.refuse = false
})

describe('POST /api/admin/newsletter/remove', () => {
  it('leaves the card out of this issue only, unless told otherwise', async () => {
    expect((await post({})).status).toBe(200)
    expect(h.steps).toEqual([
      ['remove', '12', 'g0', KEY, undefined],
      ['untick', KEY, { never: false }],
    ])
    expect(h.counted).toEqual(['remove'])
  })
  it('hands on Never for the card it just removed, and counts it', async () => {
    expect((await post({ never: true })).status).toBe(200)
    expect(h.steps.at(-1)).toEqual(['untick', KEY, { never: true }])
    expect(h.counted).toEqual(['remove', 'remove-never'])
  })
  it('takes no field, value or other record from the page', async () => {
    await post({
      never: true,
      hold: 'Until details are out',
      field: 'flddgpgNm090Uftsq',
      record: 'recSOMEOTHER00001',
    })
    expect(h.steps.at(-1)).toEqual(['untick', KEY, { never: true }])
  })
  it('refuses anything but a yes or no', async () => {
    for (const never of ['Site only', 1, null, { hold: 'Site only' }])
      expect((await post({ never })).status).toBe(400)
    expect(h.steps).toEqual([])
  })
  it('never touches a listing whose card isn’t in the draft', async () => {
    h.refuse = true
    expect((await post({ never: true })).status).toBe(400)
    expect(h.steps).toEqual([])
  })
})
