import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

// POST /api/suggest with Airtable replaced by a pretend fetch and the admin
// mail stubbed: what reaches Airtable, what the form is told, and that the
// team is emailed the row only once it is saved.

const h = vi.hoisted(() => {
  // As in the site-feedback route's test: no rate limiter here.
  for (const key of [
    'KV_REST_API_URL',
    'KV_REST_API_TOKEN',
    'UPSTASH_REDIS_REST_URL',
    'UPSTASH_REDIS_REST_TOKEN',
  ]) {
    delete process.env[key]
  }
  return {
    tasks: [] as (() => unknown)[],
    sendAdminMail: vi.fn(async () => true),
  }
})

vi.mock('next/server', async importOriginal => ({
  ...(await importOriginal<typeof import('next/server')>()),
  after: (task: () => unknown) => void h.tasks.push(task),
}))
vi.mock('@/lib/admin/mail', () => ({ sendAdminMail: h.sendAdminMail }))

import { SUGGEST_PAGES, SUGGESTION_MAIL_SUBJECT } from '@/lib/suggest-listing'
import { POST } from './route'

const { table, fields } = SUGGEST_PAGES.Communities
const typed = {
  page: 'Communities',
  name: 'AI Safety Hanoi',
  link: 'discord.gg/hanoi',
}
const logo = new File(
  ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"/>'],
  '../logo.svg',
  { type: 'image/svg+xml' }
)

function post(values: Record<string, string | File>) {
  const body = new FormData()
  for (const [name, value] of Object.entries(values)) body.append(name, value)
  return POST(
    new NextRequest('https://aisafety.com/api/suggest', {
      method: 'POST',
      body,
    })
  )
}

/** What the team is emailed, once the answer has gone. */
async function emailed() {
  await Promise.all(h.tasks.map(task => task()))
  const calls = h.sendAdminMail.mock.calls as unknown as [
    string,
    string,
    { subject: string; text: string },
  ][]
  return calls.map(([kind, , mail]) => ({ kind, ...mail }))
}

let fetchMock: ReturnType<typeof vi.fn>
const call = (n: number) => {
  const [url, init] = fetchMock.mock.calls[n] as [string, RequestInit]
  return { url, body: JSON.parse(init.body as string) }
}

beforeEach(() => {
  h.tasks = []
  h.sendAdminMail.mockClear()
  fetchMock = vi.fn(async () => Response.json({ id: 'recNEWNEWNEWNEWNE' }))
  vi.stubGlobal('fetch', fetchMock)
  vi.stubEnv('AIRTABLE_TOKEN', 'test-token')
  vi.stubEnv('AIRTABLE_BASE_ID', 'appTEST')
  vi.stubEnv('VERCEL_ENV', 'production')
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'log').mockImplementation(() => {})
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('POST /api/suggest', () => {
  it("saves a row in the page's own table, then emails the team the row", async () => {
    const res = await post(typed)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ logo: 'none' })

    // The row and nothing else: a comment on it would make it look like the
    // team's own to Comb and the Queue.
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(call(0)).toEqual({
      url: `https://api.airtable.com/v0/appTEST/${table}`,
      body: {
        fields: {
          [fields.name]: 'AI Safety Hanoi',
          [fields.link]: 'https://discord.gg/hanoi',
        },
      },
    })

    expect(h.sendAdminMail).not.toHaveBeenCalled()
    const [mail] = await emailed()
    expect(mail.kind).toBe('team')
    expect(mail.subject).toBe('AISafety.com suggestion: AI Safety Hanoi')
    expect(mail.text).toContain(
      `https://airtable.com/appTEST/${table}/recNEWNEWNEWNEWNE`
    )
  })

  it("puts the logo on the row's logo field, an SVG as a PNG", async () => {
    const res = await post({ ...typed, logo })
    expect(await res.json()).toEqual({ logo: 'saved' })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    const { url, body } = call(1)
    expect(url).toBe(
      `https://content.airtable.com/v0/appTEST/recNEWNEWNEWNEWNE/${fields.logo}/uploadAttachment`
    )
    expect(body.contentType).toBe('image/png')
    expect(body.filename).toBe('logo.png')
    expect(Buffer.from(body.file, 'base64').subarray(1, 4).toString()).toBe(
      'PNG'
    )
  })

  it('keeps the suggestion when Airtable refuses the logo, and says so', async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ id: 'recNEWNEWNEWNEWNE' }))
    fetchMock.mockResolvedValueOnce(new Response('no', { status: 422 }))
    const res = await post({ ...typed, logo })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ logo: 'failed' })
    expect((await emailed())[0].text).toContain("it couldn't be saved")
  })

  it('refuses a logo that is no image before saving anything', async () => {
    const res = await post({
      ...typed,
      logo: new File(['<html></html>'], 'logo.png', { type: 'image/png' }),
    })
    expect(res.status).toBe(422)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('pretends to take a bot’s honeypot submission and saves nothing', async () => {
    const res = await post({ ...typed, website: 'http://spam.example' })
    expect(res.status).toBe(200)
    expect(fetchMock).not.toHaveBeenCalled()
    expect(h.tasks).toHaveLength(0)
  })

  it('refuses a malformed suggestion', async () => {
    const res = await post({ ...typed, link: 'javascript:alert(1)' })
    expect(res.status).toBe(400)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('refuses what is no form at all', async () => {
    const res = await POST(
      new NextRequest('https://aisafety.com/api/suggest', {
        method: 'POST',
        body: '{}',
        headers: { 'content-type': 'application/json' },
      })
    )
    expect(res.status).toBe(400)
  })

  it('only logs off the live site, so dev servers and previews never reach the real tables', async () => {
    vi.stubEnv('VERCEL_ENV', 'preview')
    const res = await post({ ...typed, logo })
    expect(res.status).toBe(200)
    expect(fetchMock).not.toHaveBeenCalled()
    expect(h.tasks).toHaveLength(0)
  })

  it('tells the form when Airtable refuses the row, and the owner what was sent', async () => {
    fetchMock.mockResolvedValueOnce(new Response('bad', { status: 422 }))
    const res = await post(typed)
    expect(res.status).toBe(502)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const mails = await emailed()
    expect(mails).toHaveLength(1)
    expect(mails[0].kind).toBe('digest')
    // Not a subject the Queue takes for a suggestion.
    expect(mails[0].subject).not.toContain(SUGGESTION_MAIL_SUBJECT)
    expect(mails[0].text).toContain('AI Safety Hanoi')
    expect(mails[0].text).toContain('422 bad')
  })

  it("logs what was sent when the owner can't be emailed either", async () => {
    fetchMock.mockResolvedValueOnce(new Response('bad', { status: 422 }))
    h.sendAdminMail.mockResolvedValueOnce(false)
    await post(typed)
    await emailed()
    expect(console.error).toHaveBeenLastCalledWith(
      expect.stringContaining('not emailed'),
      expect.objectContaining({ [fields.name]: 'AI Safety Hanoi' })
    )
  })

  it('waits while Airtable is busy, for the row and for the logo', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] })
    const busy = () => new Response('busy', { status: 429 })
    fetchMock
      .mockResolvedValueOnce(busy())
      .mockResolvedValueOnce(busy())
      .mockResolvedValueOnce(Response.json({ id: 'recNEWNEWNEWNEWNE' }))
      .mockResolvedValueOnce(busy())
    const answer = post({ ...typed, logo })
    await vi.waitFor(async () => {
      await vi.runAllTimersAsync()
      expect(fetchMock).toHaveBeenCalledTimes(5)
    })
    vi.useRealTimers()
    expect(await (await answer).json()).toEqual({ logo: 'saved' })
  })

  it('gives up when Airtable stays busy', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] })
    fetchMock.mockImplementation(async () => new Response('', { status: 429 }))
    const answer = post(typed)
    await vi.waitFor(async () => {
      await vi.runAllTimersAsync()
      expect(fetchMock).toHaveBeenCalledTimes(5)
    })
    vi.useRealTimers()
    expect((await answer).status).toBe(502)
  })
})
