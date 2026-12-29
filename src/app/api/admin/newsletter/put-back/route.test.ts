import { beforeEach, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

// Remove and Put back with the draft replaced and one listing in a pretend
// Airtable, through both routes: Undo, and Put back in the list later on,
// give the listing back exactly what the removal took (24 Dec 2026).

const KEY = 'recSIMONS00000001'
const NAME = 'fldHDwWtiBFYN9fgf'
const TICK = 'fldRdDbcWhCsoLrQj'
const HOLD = 'fldXBpUPTKDrPWBkc'
const h = vi.hoisted(() => {
  // The Vercel build has Upstash set, and newsletter-never.ts would then
  // write its notes to the real one; without it they stay in this process.
  for (const key of [
    'KV_REST_API_URL',
    'KV_REST_API_TOKEN',
    'UPSTASH_REDIS_REST_URL',
    'UPSTASH_REDIS_REST_TOKEN',
  ])
    delete process.env[key]
  return { fields: {} as Record<string, unknown> }
})

vi.mock('@/lib/admin/auth', () => ({ canSendNewsletter: async () => true }))
vi.mock('@/lib/admin/newsletter', () => {
  class Refused extends Error {}
  const done = async () => ({ cards: [], removed: [] })
  return {
    DraftProblemError: Refused,
    PutBackError: Refused,
    RemoveCardError: Refused,
    isNewsletterConfigured: () => true,
    removeDraftCard: done,
    putBackDraftCard: done,
  }
})
vi.mock('@/lib/admin/newsletter-edit-counts', () => ({
  countCardEdit: async () => {},
}))
vi.mock('@/lib/admin/airtable', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/admin/airtable')>()),
  airtableRequest: async (path: string, init: RequestInit = {}) => {
    if (init.method === 'PATCH')
      for (const [k, v] of Object.entries(
        (JSON.parse(String(init.body)) as { fields: Record<string, unknown> })
          .fields
      ))
        if (v === false || v === null) delete h.fields[k]
        else h.fields[k] = v
    return Response.json({ id: KEY, fields: h.fields })
  },
}))

import { POST as remove } from '../remove/route'
import { POST as putBack } from './route'

const post = async (
  route: (req: NextRequest) => Promise<Response>,
  body: Record<string, unknown> = {}
) => {
  const res = await route(
    new NextRequest('http://localhost/api/admin/newsletter/put-back', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Sec-Fetch-Site': 'same-origin',
      },
      body: JSON.stringify({ campaign: '12', group: 'g0', key: KEY, ...body }),
    })
  )
  expect(res.status).toBe(200)
  return ((await res.json()) as { tick: unknown }).tick
}

beforeEach(() => {
  h.fields = { [NAME]: 'Simons', [TICK]: true }
})

for (const from of ['undo', 'list'] as const) {
  it(`leaves a hold the removal didn’t set (${from})`, async () => {
    for (const hold of ['Site only', 'Until details are out']) {
      h.fields[HOLD] = hold
      await post(remove)
      expect(h.fields).toEqual({ [NAME]: 'Simons', [HOLD]: hold })
      expect(await post(putBack, { from })).toEqual({ status: 'ticked', hold })
      expect(h.fields[HOLD]).toBe(hold)
    }
  })
  it(`takes back the one it did set (${from})`, async () => {
    await post(remove, { never: true })
    expect(h.fields).toEqual({ [NAME]: 'Simons', [HOLD]: 'Site only' })
    expect(await post(putBack, { from })).toEqual({
      status: 'ticked',
      undone: 'Site only',
    })
    expect(h.fields).toEqual({ [NAME]: 'Simons', [TICK]: true })
  })
}
