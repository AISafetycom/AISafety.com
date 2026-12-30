import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import type { AnalyticsEvent } from '@/lib/analytics/events'

const h = vi.hoisted(() => ({
  recorded: [] as AnalyticsEvent[],
  after: [] as (() => Promise<void>)[],
}))

vi.mock('next/server', async original => ({
  ...(await original<typeof import('next/server')>()),
  after: (fn: () => Promise<void>) => h.after.push(fn),
}))
vi.mock('@/lib/analytics/events', async original => ({
  ...(await original<typeof import('@/lib/analytics/events')>()),
  allowTrack: async () => true,
  recordEvent: async (e: AnalyticsEvent) => void h.recorded.push(e),
}))

import { POST } from './route'

const LINUX = 'Mozilla/5.0 (X11; Linux x86_64) Chrome/142.0.0.0 Safari/537.36'
const GOOGLE_CLOUD = '34.72.0.1'

async function send(
  body: Record<string, unknown>,
  { ip = '203.0.113.7', userAgent = LINUX } = {}
) {
  const res = await POST(
    new NextRequest('https://aisafety.com/api/track', {
      method: 'POST',
      headers: { 'x-forwarded-for': ip, 'user-agent': userAgent },
      body: JSON.stringify(body),
    })
  )
  for (const fn of h.after.splice(0)) await fn()
  return res.status
}

beforeEach(() => {
  h.recorded.length = 0
})

describe('POST /api/track', () => {
  const view = { type: 'page_view', page: '/events', vid: 'v1', watched: true }

  it('stores proof of a robot as one word, never the address or browser', async () => {
    expect(await send(view, { ip: GOOGLE_CLOUD })).toBe(204)
    expect(h.recorded[0].robot).toBe('data_center')
    const stored = JSON.stringify(h.recorded[0])
    expect(stored).not.toContain(GOOGLE_CLOUD)
    expect(stored).not.toContain('Linux')
  })

  it('stores nothing about anyone else', async () => {
    await send(view)
    expect(JSON.parse(JSON.stringify(h.recorded[0]))).not.toHaveProperty(
      'robot'
    )
  })

  it('takes the word of a browser driven by a program, not of a caller', async () => {
    await send({ ...view, webdriver: true })
    await send({ ...view, webdriver: 'yes', robot: 'automated' })
    expect(h.recorded.map(e => e.robot)).toEqual(['automated', undefined])
  })

  it('never takes anyone for a robot while their page is not watching', async () => {
    await send(
      { ...view, watched: undefined, webdriver: true },
      { ip: GOOGLE_CLOUD }
    )
    expect(h.recorded[0].robot).toBeUndefined()
  })

  it('accepts a sign of life, and still refuses unknown types', async () => {
    expect(await send({ type: 'sign_of_life', vid: 'v1' })).toBe(204)
    expect(await send({ type: 'made_up', vid: 'v1' })).toBe(400)
    expect(h.recorded).toHaveLength(1)
  })
})
