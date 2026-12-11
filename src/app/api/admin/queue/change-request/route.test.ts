import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

// The "Change a listing" route, with the session, Airtable and the Blob
// store replaced. No network.

const h = vi.hoisted(() => {
  // The route builds its Upstash rate limiter when it loads, from these. The
  // Vercel build has them set, and the limiter would then count against the
  // real store; the tests here run without a limiter (as site-feedback's).
  for (const key of [
    'KV_REST_API_URL',
    'KV_REST_API_TOKEN',
    'UPSTASH_REDIS_REST_URL',
    'UPSTASH_REDIS_REST_TOKEN',
  ]) {
    delete process.env[key]
  }
  return {
    me: null as { email: string; name: string } | null,
    mode: null as 'edit' | 'suggest' | 'view' | null,
    listing: null as Record<string, unknown> | null,
    rows: [] as Record<string, unknown>[],
    links: {} as Record<string, string>,
    posts: [] as { path: string; body: unknown }[],
    puts: [] as { path: string; type: string | undefined; bytes: number }[],
    airtableOk: true,
    filed: [] as { correction: string; by: string }[],
    filedOk: true,
  }
})
vi.mock('@/lib/admin/auth', () => ({
  currentAdmin: async () => h.me,
  queueMode: async () => (h.me ? h.mode : null),
}))
vi.mock('@/lib/admin/queue', () => {
  class QueueError extends Error {
    status: number
    detail: string
    constructor(message: string, status = 400) {
      super(message)
      this.status = status
      this.detail = message
    }
  }
  return {
    QueueError,
    findListing: async () => h.listing,
    listForListing: async () => h.rows,
    queueTargets: async () => ({ logos: {}, links: h.links, dates: {} }),
  }
})
vi.mock('@/lib/admin/airtable', () => ({
  airtableRequest: async (path: string, init: { body: string }) => {
    h.posts.push({ path, body: JSON.parse(init.body) })
    return h.airtableOk
      ? new Response(JSON.stringify({ id: 'recNewCorrection1' }))
      : new Response('nope', { status: 422 })
  },
}))
vi.mock('@/lib/admin/change-filed', () => ({
  recordFiled: async (correction: string, by: string) => {
    if (!h.filedOk) throw new Error('Redis is down')
    h.filed.push({ correction, by })
  },
}))
vi.mock('@vercel/blob', () => ({
  put: async (path: string, bytes: Buffer, opts: { contentType?: string }) => {
    h.puts.push({ path, type: opts.contentType, bytes: bytes.length })
    return { url: `https://blob.example/${path}` }
  },
}))

import { SITE_CORRECTIONS } from '@/lib/site-feedback'
import { GET, POST } from './route'

const URL = 'http://localhost/api/admin/queue/change-request'
const RECORD = 'recAbCdEfGhIjKlMn'
const ROB = { email: 'rob@example.org', name: 'Rob Demo' }
const JSON_TYPE = { 'Content-Type': 'application/json' }
const PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4,
]).toString('base64')
const LISTING = {
  table: 'tbluI5Dll697WiSm8',
  record: RECORD,
  page: '/communities',
  name: 'AI Safety Tokyo',
  state: 'published',
}

beforeEach(() => {
  h.me = ROB
  h.mode = 'edit'
  h.listing = { ...LISTING }
  h.rows = []
  h.links = { [RECORD]: 'https://aisafety.tokyo' }
  h.posts = []
  h.puts = []
  h.filed = []
  h.filedOk = true
  h.airtableOk = true
  vi.stubEnv('AIRTABLE_TOKEN', 'test-token')
  vi.stubEnv('AIRTABLE_BASE_ID', 'appTest')
  vi.stubEnv('VERCEL_ENV', 'production')
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})

async function send(
  body: unknown,
  headers: Record<string, string> = JSON_TYPE
) {
  const res = await POST(
    new NextRequest(URL, {
      method: 'POST',
      headers,
      body: typeof body === 'string' ? body : JSON.stringify(body),
    })
  )
  return {
    status: res.status,
    body: (await res.json()) as { saved?: boolean; error?: string },
  }
}

async function read(record = RECORD, headers: Record<string, string> = {}) {
  const res = await GET(new NextRequest(`${URL}?record=${record}`, { headers }))
  return {
    status: res.status,
    body: (await res.json()) as Record<string, unknown>,
  }
}

const REQUEST = {
  record: RECORD,
  text: 'The meetup link is dead.',
  path: '/communities',
  query: 'country=Japan',
  card: 'AI Safety Tokyo A community in Tokyo',
}

describe('who may use it', () => {
  it('answers 401 signed out, 403 to a viewer', async () => {
    h.me = null
    expect((await send(REQUEST)).status).toBe(401)
    expect((await read()).status).toBe(401)
    h.me = ROB
    h.mode = 'view'
    expect((await send(REQUEST)).status).toBe(403)
    expect((await read()).status).toBe(403)
    expect(h.posts).toEqual([])
  })

  it('is for Queue edit access only: a suggest grant gets 403', async () => {
    h.mode = 'suggest'
    expect((await send(REQUEST)).status).toBe(403)
    expect((await read()).status).toBe(403)
    expect(h.posts).toEqual([])
    expect(h.puts).toEqual([])
  })

  it('refuses a write that is not JSON, or from another site', async () => {
    expect((await send(REQUEST, { 'Content-Type': 'text/plain' })).status).toBe(
      403
    )
    expect(
      (await send(REQUEST, { ...JSON_TYPE, 'Sec-Fetch-Site': 'cross-site' }))
        .status
    ).toBe(403)
    expect((await read(RECORD, { 'Sec-Fetch-Site': 'same-site' })).status).toBe(
      403
    )
    expect(h.posts).toEqual([])
  })
})

describe('the check before the pill shows', () => {
  async function check() {
    const res = await GET(new NextRequest(`${URL}?check=1`))
    return { status: res.status, body: (await res.json()) as unknown }
  }

  it('says ok to someone with Queue edit access, reading nothing', async () => {
    h.mode = 'edit'
    vi.stubEnv('AIRTABLE_TOKEN', '')
    expect(await check()).toEqual({ status: 200, body: { ok: true } })
  })

  it('answers 401 signed out, 403 to a viewer or a suggest grant', async () => {
    h.me = null
    expect((await check()).status).toBe(401)
    h.me = ROB
    h.mode = 'view'
    expect((await check()).status).toBe(403)
    h.mode = 'suggest'
    expect((await check()).status).toBe(403)
  })
})

describe('GET', () => {
  it('says what the listing is and what is open on it', async () => {
    h.rows = [
      {
        id: 'recQ1',
        title: 'AI Safety Tokyo: Link',
        source: 'Broom',
        status: 'Pending',
      },
      { id: 'recQ2', title: 'Old', source: 'Email', status: 'Applied' },
      { id: 'recQ3', title: 'A DM', source: 'Discord', status: 'Pending' },
    ]
    const res = await read()
    expect(res.status).toBe(200)
    expect(res.body).toEqual({
      name: 'AI Safety Tokyo',
      page: '/communities',
      blocked: null,
      // Decided rows and the owner's Discord items are left out.
      open: [{ id: 'recQ1', title: 'AI Safety Tokyo: Link', source: 'Broom' }],
      saves: true,
    })
  })

  it('says why nothing can be filed for a suggestion', async () => {
    h.listing = { ...LISTING, state: 'unpublished' }
    expect((await read()).body.blocked).toMatch(/own Queue item/)
  })

  it('answers 404 for an id no listing has', async () => {
    h.listing = null
    expect((await read()).status).toBe(404)
  })
})

describe('POST', () => {
  it('saves one Site corrections row, with no email', async () => {
    const res = await send(REQUEST)
    expect(res).toEqual({ status: 200, body: { saved: true } })
    expect(h.posts).toHaveLength(1)
    expect(h.posts[0].path).toBe(SITE_CORRECTIONS.table)
    const fields = (h.posts[0].body as { fields: Record<string, string> })
      .fields
    expect(Object.keys(fields).sort()).toEqual(
      [
        SITE_CORRECTIONS.correction,
        SITE_CORRECTIONS.page,
        SITE_CORRECTIONS.listingName,
        SITE_CORRECTIONS.resource,
      ].sort()
    )
    expect(fields[SITE_CORRECTIONS.listingName]).toBe('AI Safety Tokyo')
    expect(fields[SITE_CORRECTIONS.resource]).toBe('Communities')
    expect(fields[SITE_CORRECTIONS.page]).toBe('communities')
    const text = fields[SITE_CORRECTIONS.correction]
    expect(
      text.startsWith('The meetup link is dead.\n\nFiled by Rob Demo')
    ).toBe(true)
    expect(text).toContain('on aisafety.com/communities?country=Japan')
    expect(text).toContain(`(record ${RECORD})`)
    expect(text).toContain('Its link on the site: https://aisafety.tokyo')
    // Who filed it is their name, never their address.
    expect(text).not.toContain('rob@example.org')
  })

  it('notes who filed the row, by the id Airtable gave it', async () => {
    expect((await send(REQUEST)).body.saved).toBe(true)
    expect(h.filed).toEqual([
      { correction: 'recNewCorrection1', by: 'Rob Demo' },
    ])
  })

  it('still saves the row when the note cannot be written', async () => {
    h.filedOk = false
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(await send(REQUEST)).toEqual({ status: 200, body: { saved: true } })
    expect(h.posts).toHaveLength(1)
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('who filed it could not be noted')
    )
    warn.mockRestore()
  })

  it('stores the screenshots first and links them on the row', async () => {
    const res = await send({ ...REQUEST, pictures: [{ data: PNG }] })
    expect(res.body).toEqual({ saved: true })
    expect(h.puts).toHaveLength(1)
    expect(h.puts[0].path).toMatch(
      /^queue\/change-requests\/[0-9a-f]{24}\.png$/
    )
    expect(h.puts[0].type).toBe('image/png')
    const text = (h.posts[0].body as { fields: Record<string, string> }).fields[
      SITE_CORRECTIONS.correction
    ]
    expect(text).toContain(
      `Screenshot:\nhttps://blob.example/${h.puts[0].path}`
    )
  })

  it('refuses a file that is not a picture, storing nothing', async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')
    const res = await send({
      ...REQUEST,
      pictures: [{ data: svg.toString('base64') }],
    })
    expect(res.status).toBe(400)
    expect(h.puts).toEqual([])
    expect(h.posts).toEqual([])
  })

  it('files nothing for a suggestion, a hidden listing or an unknown id', async () => {
    h.listing = { ...LISTING, state: 'unpublished' }
    expect((await send(REQUEST)).status).toBe(409)
    h.listing = { ...LISTING, state: 'hidden' }
    expect((await send(REQUEST)).status).toBe(409)
    h.listing = { ...LISTING, page: '/projects' }
    expect((await send(REQUEST)).status).toBe(409)
    h.listing = null
    expect((await send(REQUEST)).status).toBe(404)
    expect(h.posts).toEqual([])
  })

  it('checks the request but saves nothing off the live site', async () => {
    vi.stubEnv('VERCEL_ENV', 'preview')
    const res = await send({ ...REQUEST, pictures: [{ data: PNG }] })
    expect(res).toEqual({ status: 200, body: { saved: false } })
    expect(h.puts).toEqual([])
    expect(h.posts).toEqual([])
    expect(h.filed).toEqual([])
    expect((await read()).body.saves).toBe(false)
    // A bad request is still refused there.
    expect((await send({ ...REQUEST, text: '' })).status).toBe(400)
  })

  it('says so when Airtable refuses the row', async () => {
    h.airtableOk = false
    const res = await send(REQUEST)
    expect(res.status).toBe(502)
    expect(res.body.saved).toBeUndefined()
    expect(h.filed).toEqual([])
  })
})
