import { generateKeyPairSync, sign } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { ROOT_ADMINS } from '@/lib/admin/users'

// The check-in and the watch together, with Upstash and the mail script
// replaced: who may call them, what is kept, and when the owner is emailed.

interface SentMail {
  kind: string
  to: string
  subject: string
  text: string
  html: string
}

const pair = generateKeyPairSync('ed25519')
const h = vi.hoisted(() => ({
  publicKey: '',
  db: new Map<string, unknown>(),
  expires: new Map<string, number>(),
  redisDown: false,
  sent: [] as SentMail[],
  mailWorks: true,
}))
h.publicKey = pair.publicKey
  .export({ format: 'der', type: 'spki' })
  .toString('base64')

vi.mock('@upstash/redis', () => ({
  Redis: class {
    async get(key: string) {
      if (h.redisDown) throw new Error('Upstash is down')
      return h.db.get(key) ?? null
    }
    async set(
      key: string,
      value: unknown,
      opts?: { nx?: boolean; ex?: number }
    ) {
      if (h.redisDown) throw new Error('Upstash is down')
      if ((h.expires.get(key) ?? Infinity) <= Date.now()) h.db.delete(key)
      if (opts?.nx && h.db.has(key)) return null
      h.db.set(key, JSON.parse(JSON.stringify(value)))
      if (opts?.ex) h.expires.set(key, Date.now() + opts.ex * 1000)
      else h.expires.delete(key)
      return 'OK'
    }
    async del(key: string) {
      if (h.redisDown) throw new Error('Upstash is down')
      h.db.delete(key)
      return 1
    }
  },
}))

vi.mock('@/lib/admin/mail', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/admin/mail')>()),
  sendAdminMail: async (
    kind: string,
    to: string,
    mail: { subject: string; text: string; html: string }
  ) => {
    if (!h.mailWorks) return false
    h.sent.push({ kind, to, ...mail })
    return true
  },
}))

vi.mock('@/lib/admin/server-watch', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/admin/server-watch')>()),
  get SERVER_PUBLIC_KEY() {
    return h.publicKey
  },
}))

const URL = 'https://aisafety.com/api/admin/server-watch'
const START = new Date('2026-12-28T10:00:00Z').getTime()

function clock(minutes: number) {
  vi.setSystemTime(START + minutes * 60_000)
}

async function watch(authorization: string | null = 'Bearer s3cret') {
  const { GET } = await import('./route')
  const headers = new Headers()
  if (authorization) headers.set('authorization', authorization)
  const res = await GET(new NextRequest(URL, { headers }))
  return { status: res.status, body: await res.json() }
}

async function checkIn(body?: string) {
  const { POST } = await import('./check-in/route')
  const at = new Date().toISOString()
  const sig = sign(
    null,
    Buffer.from(`fable-server check-in v1 ${at}`),
    pair.privateKey
  ).toString('base64')
  const res = await POST(
    new NextRequest(`${URL}/check-in`, {
      method: 'POST',
      body: body ?? JSON.stringify({ at, sig }),
    })
  )
  return { status: res.status, body: await res.json() }
}

beforeEach(() => {
  vi.resetModules()
  vi.useFakeTimers({ toFake: ['Date'] })
  clock(0)
  vi.stubEnv('VERCEL_ENV', 'production')
  vi.stubEnv('CRON_SECRET', 's3cret')
  vi.stubEnv('KV_REST_API_URL', 'https://fake.upstash.test')
  vi.stubEnv('KV_REST_API_TOKEN', 'token')
  h.db.clear()
  h.expires.clear()
  h.redisDown = false
  h.sent = []
  h.mailWorks = true
  delete (globalThis as { __serverWatch?: unknown }).__serverWatch
  for (const m of ['log', 'warn', 'error'] as const)
    vi.spyOn(console, m).mockImplementation(() => {})
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('the live site', () => {
  it('emails the owner once about an outage, and says when it ends', async () => {
    expect(await checkIn()).toEqual({
      status: 200,
      body: { ok: true, watched: null, alarm: null, unsent: false },
    })
    for (let m = 5; m <= 105; m += 10) {
      clock(m)
      await watch()
    }
    expect(h.sent).toHaveLength(1)
    const [mail] = h.sent
    expect(mail.kind).toBe('digest')
    expect(mail.to).toBe(ROOT_ADMINS[0].email)
    expect(mail.subject).toBe('The Fable server has gone silent')
    expect(mail.text).toMatch(
      /^Start a Claude Code session and paste this email\./
    )
    expect(mail.html).toContain(
      '<strong>Start a Claude Code session and paste this email.</strong>'
    )
    expect(mail.text).toContain('server-silent-20261228100000')

    clock(110)
    expect((await checkIn()).body).toEqual({
      ok: true,
      watched: new Date(START + 105 * 60_000).toISOString(),
      alarm: 'server-silent-20261228100000',
      unsent: false,
    })
    clock(115)
    expect((await watch()).body).toMatchObject({ ok: true, checks: 0 })
    clock(120)
    expect((await checkIn()).body.alarm).toBeNull()
    expect(h.sent).toHaveLength(1)
  })

  it('sends a reminder a day later', async () => {
    await checkIn()
    for (let m = 5; m <= 24 * 60 + 65; m += 10) {
      clock(m)
      await watch()
    }
    expect(h.sent.map(m => m.subject)).toEqual([
      'The Fable server has gone silent',
      'The Fable server is still silent',
    ])
  })

  it('tries again when the email does not go out', async () => {
    await checkIn()
    h.mailWorks = false
    for (const m of [40, 50, 60, 70]) {
      clock(m)
      await watch()
    }
    h.mailWorks = true
    clock(80)
    expect((await watch()).body.emailed).toBe(true)
    expect(h.sent).toHaveLength(1)
  })

  it('tells the server, and later the owner, when no email went out', async () => {
    await checkIn()
    h.mailWorks = false
    for (const m of [40, 50, 60, 70]) {
      clock(m)
      await watch()
    }
    clock(75)
    // Nobody was emailed about it, so there is nothing to label.
    expect((await checkIn()).body).toMatchObject({ alarm: null, unsent: true })
    clock(80)
    expect((await watch()).body).toMatchObject({ ok: true, emailed: false })
    clock(85)
    expect((await checkIn()).body.unsent).toBe(true)
    h.mailWorks = true
    clock(90)
    await watch()
    expect(h.sent.map(m => m.subject)).toEqual([
      'The Fable server was silent, and is back',
    ])
    expect(h.sent[0].text).toMatch(/^Nothing for you to do/)
    clock(95)
    expect((await checkIn()).body.unsent).toBe(false)
    clock(100)
    await watch()
    clock(110)
    await watch()
    expect(h.sent).toHaveLength(1)
  })

  it('counts a cron event delivered twice once', async () => {
    await checkIn()
    for (const m of [40, 50]) {
      clock(m)
      await watch()
      clock(m + 0.5)
      expect((await watch()).body.skipped).toBeTruthy()
    }
    expect(h.sent).toEqual([])
    clock(60)
    await watch()
    expect(h.sent).toHaveLength(1)
  })

  it('emails nobody when the store is empty, down or holds nonsense', async () => {
    for (const m of [0, 100, 200, 300]) {
      clock(m)
      expect((await watch()).status).toBe(200)
    }
    await checkIn()
    h.redisDown = true
    for (const m of [400, 500, 600, 700]) {
      clock(m)
      expect((await watch()).status).toBe(500)
    }
    expect((await checkIn()).status).toBe(500)
    h.redisDown = false
    h.db.set('aisafety:server-watch:seen', 'yesterday')
    expect((await watch()).status).toBe(500)
    expect(h.sent).toEqual([])
  })

  it('does not count a failed run as a run', async () => {
    await checkIn()
    clock(5)
    await watch()
    h.db.set('aisafety:server-watch:seen', 'yesterday')
    clock(15)
    await watch()
    expect(h.db.get('aisafety:server-watch:ran')).toBe(
      new Date(START + 5 * 60_000).toISOString()
    )
  })

  it('takes nothing but the cron and the server', async () => {
    expect((await watch(null)).status).toBe(401)
    expect((await watch('Bearer wrong')).status).toBe(401)
    expect((await checkIn('{')).status).toBe(400)
    expect((await checkIn('{}')).status).toBe(401)
    expect((await checkIn('"' + 'x'.repeat(600) + '"')).status).toBe(413)
    expect(h.db.size).toBe(0)
    vi.stubEnv('CRON_SECRET', '')
    expect((await watch('Bearer ')).status).toBe(401)
  })

  it('answers 503 until it has the server’s key, and ignores a test key', async () => {
    const real = h.publicKey
    h.publicKey = ''
    vi.stubEnv('SERVER_WATCH_PUBLIC_KEY', real)
    expect((await checkIn()).status).toBe(503)
    h.publicKey = real
  })
})

describe('anywhere else', () => {
  it('keeps everything in memory and only says what it would send', async () => {
    vi.stubEnv('VERCEL_ENV', 'preview')
    await checkIn()
    let last
    for (const m of [40, 50, 60]) {
      clock(m)
      last = await watch()
    }
    expect(last?.body.wouldEmail.subject).toBe(
      'The Fable server has gone silent'
    )
    expect(h.sent).toEqual([])
    expect(h.db.size).toBe(0)
  })
})
