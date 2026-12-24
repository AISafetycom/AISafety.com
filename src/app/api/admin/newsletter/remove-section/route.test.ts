import { expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

// POST /api/admin/newsletter/remove-section with the draft and Airtable
// replaced: a held listing isn't counted with those that can go in a later
// issue (24 Dec 2026).

const TICKS: Record<string, unknown> = {
  recNORMAL00000001: { status: 'unticked' },
  recUNTIL000000001: { status: 'unticked', hold: 'Until details are out' },
  recSITEONLY000001: { status: 'unticked', hold: 'Site only' },
  recFUNDER00000001: { status: 'none', why: 'no tick' },
  recBROKEN00000001: { status: 'failed', reason: 'Airtable said no' },
}

vi.mock('@/lib/admin/auth', () => ({ canSendNewsletter: async () => true }))
vi.mock('@/lib/admin/newsletter', () => ({
  DraftProblemError: class extends Error {},
  RemoveCardError: class extends Error {},
  isNewsletterConfigured: () => true,
  removeDraftSection: async () => ({
    cards: [],
    removed: [],
    removedSections: [],
    keys: Object.keys(TICKS),
  }),
}))
vi.mock('@/lib/admin/newsletter-listing', () => ({
  untickNewsletter: async (key: string) => TICKS[key],
}))
vi.mock('@/lib/admin/newsletter-edit-counts', () => ({
  countCardEdit: async () => {},
}))

import { POST } from './route'

it('counts the held listings of a removed section on their own', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const res = await POST(
    new NextRequest('http://localhost/api/admin/newsletter/remove-section', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Sec-Fetch-Site': 'same-origin',
      },
      body: JSON.stringify({ campaign: '12', group: 'g0' }),
    })
  )
  expect(res.status).toBe(200)
  expect((await res.json()).ticks).toEqual({
    changed: 1,
    held: 2,
    failed: ['Airtable said no'],
  })
})
