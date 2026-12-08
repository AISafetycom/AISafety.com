import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { ROOT_ADMINS } from '@/lib/admin/users'
import { DEFAULT_MODEL_ID } from '@/lib/assistant/models'

// GET /api/admin/chatbot/key-check with Anthropic, Upstash and the mail
// script replaced: who may run it, what a dry run answers, and when the live
// site emails the owner. The errors are the SDK's own classes, built from
// the bodies Anthropic's docs give for each refusal. The route keeps a dry
// run's count in module memory, so every test loads a fresh copy of it.

interface SentMail {
  kind: string
  to: string
  subject: string
  text: string
}

const h = vi.hoisted(() => ({
  create: vi.fn<(body: unknown) => Promise<unknown>>(),
  clients: [] as unknown[],
  db: new Map<string, unknown>(),
  redisDown: false,
  sent: [] as SentMail[],
  mailWorks: true,
}))

vi.mock('@anthropic-ai/sdk', async importOriginal => {
  const real = await importOriginal<typeof import('@anthropic-ai/sdk')>()
  class FakeAnthropic {
    messages = { create: h.create }
    constructor(opts: unknown) {
      h.clients.push(opts)
    }
  }
  return { ...real, default: FakeAnthropic }
})

vi.mock('@upstash/redis', () => ({
  Redis: class {
    async get(key: string) {
      if (h.redisDown) throw new Error('Upstash is down')
      return h.db.get(key) ?? null
    }
    async set(key: string, value: unknown, opts?: { nx?: boolean }) {
      if (h.redisDown) throw new Error('Upstash is down')
      if (opts?.nx && h.db.has(key)) return null
      h.db.set(key, JSON.parse(JSON.stringify(value)))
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
    mail: { subject: string; text: string }
  ) => {
    if (!h.mailWorks) return false
    h.sent.push({ kind, to, subject: mail.subject, text: mail.text })
    return true
  },
}))

const CHECK_URL = 'https://aisafety.com/api/admin/chatbot/key-check'
const STATE = 'aisafety:chatbot:key-check:state'
const LOCK = 'aisafety:chatbot:key-check:lock'
const LIMIT_SENTENCE =
  'You have reached your specified API usage limits. You will regain access on 2027-01-01 at 00:00 UTC.'

let logged: string[] = []

async function check(authorization: string | null = 'Bearer s3cret') {
  const { GET } = await import('./route')
  const headers = new Headers()
  if (authorization) headers.set('authorization', authorization)
  const res = await GET(new NextRequest(CHECK_URL, { headers }))
  return { status: res.status, body: await res.json() }
}

/** The error the SDK throws for an answer from Anthropic. Imported here, not
 *  at the top, so it is the same class the freshly loaded route checks. */
async function refusal(
  status: number,
  type: string,
  message: string,
  details?: { error_code: string }
) {
  const { APIError } = await import('@anthropic-ai/sdk')
  return APIError.generate(
    status,
    {
      type: 'error',
      error: { type, message, ...(details ? { details } : {}) },
      request_id: 'req_test',
    },
    undefined,
    new Headers()
  )
}

const spendLimit = () => refusal(400, 'invalid_request_error', LIMIT_SENTENCE)
const overloaded = () => refusal(529, 'overloaded_error', 'Overloaded')

function live() {
  vi.stubEnv('VERCEL_ENV', 'production')
}

beforeEach(() => {
  vi.resetModules()
  vi.stubEnv('CRON_SECRET', 's3cret')
  vi.stubEnv('ANTHROPIC_API_KEY', 'sk-ant-test')
  vi.stubEnv('KV_REST_API_URL', 'https://fake.upstash.test')
  vi.stubEnv('KV_REST_API_TOKEN', 'fake')
  h.create.mockReset().mockResolvedValue({ id: 'msg_1' })
  h.clients.length = 0
  h.db.clear()
  h.redisDown = false
  h.sent.length = 0
  h.mailWorks = true
  logged = []
  for (const level of ['log', 'warn', 'error'] as const)
    vi.spyOn(console, level).mockImplementation((...args) => {
      logged.push(`${level}: ${args.join(' ')}`)
    })
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('who may run it', () => {
  it('refuses a request without the cron secret, or with the wrong one', async () => {
    expect((await check(null)).status).toBe(401)
    expect((await check('Bearer nope')).status).toBe(401)
    expect(h.create).not.toHaveBeenCalled()
  })

  it('refuses everything while CRON_SECRET is not set, and says so in the log', async () => {
    vi.stubEnv('CRON_SECRET', '')
    expect((await check('Bearer ')).status).toBe(401)
    expect(h.create).not.toHaveBeenCalled()
    expect(logged.join('\n')).toContain('CRON_SECRET is not set')
  })
})

describe('the request to Anthropic', () => {
  it('is one token on the chatbot’s model, with the chatbot’s key', async () => {
    const { status, body } = await check()
    expect(status).toBe(200)
    expect(body).toEqual({
      ok: true,
      dry: true,
      failsInARow: 0,
      emailed: false,
    })
    expect(h.clients).toEqual([
      { apiKey: 'sk-ant-test', timeout: 15_000, maxRetries: 2 },
    ])
    expect(h.create).toHaveBeenCalledTimes(1)
    expect(h.create).toHaveBeenCalledWith({
      model: DEFAULT_MODEL_ID,
      max_tokens: 1,
      messages: [{ role: 'user', content: 'ping' }],
    })
  })
})

describe('a dry run (a laptop, a preview)', () => {
  it('shows the email it would send on the second refusal, sends nothing and leaves Upstash alone', async () => {
    h.create.mockRejectedValue(await spendLimit())

    const first = await check()
    expect(first.body).toEqual({
      ok: false,
      dry: true,
      problem: 'limit',
      status: 400,
      failsInARow: 1,
      emailed: false,
    })

    const second = await check()
    expect(second.body).toMatchObject({
      ok: false,
      dry: true,
      problem: 'limit',
      failsInARow: 2,
      emailed: false,
    })
    expect(second.body.wouldEmail.subject).toBe(
      'Chatbot down: spending limit or credit'
    )
    expect(second.body.wouldEmail.text).toContain(LIMIT_SENTENCE)
    expect(second.body.wouldEmail.text).toContain(
      'https://platform.claude.com/spending/spend-limits'
    )

    // Once per outage, in a dry run too.
    const third = await check()
    expect(third.body.failsInARow).toBe(3)
    expect(third.body.wouldEmail).toBeUndefined()

    expect(h.sent).toEqual([])
    expect(h.db.size).toBe(0)
  })
})

describe('on the live site', () => {
  it('emails the owner once on the second refusal in a row, then stays quiet until a check passes', async () => {
    live()
    h.create.mockRejectedValue(await spendLimit())

    expect((await check()).body).toMatchObject({
      ok: false,
      dry: false,
      problem: 'limit',
      failsInARow: 1,
      emailed: false,
    })
    expect(h.sent).toEqual([])

    expect((await check()).body).toMatchObject({
      failsInARow: 2,
      emailed: true,
    })
    expect(h.sent).toHaveLength(1)
    expect(h.sent[0]).toMatchObject({
      kind: 'digest',
      to: ROOT_ADMINS[0].email,
      subject: 'Chatbot down: spending limit or credit',
    })
    expect(h.sent[0].text).toContain(LIMIT_SENTENCE)
    expect(h.db.get(STATE)).toMatchObject({
      fails: 2,
      problem: 'limit',
      told: ['limit'],
    })

    expect((await check()).body).toMatchObject({
      failsInARow: 3,
      emailed: false,
    })
    expect(h.sent).toHaveLength(1)

    // The limit is raised: the count is cleared, and nobody is emailed.
    h.create.mockResolvedValue({ id: 'msg_2' })
    expect((await check()).body).toEqual({
      ok: true,
      dry: false,
      failsInARow: 0,
      emailed: false,
    })
    expect(h.db.has(STATE)).toBe(false)
    expect(h.sent).toHaveLength(1)
    expect(logged.join('\n')).toContain('passing again after 3 refused')
    // Every run gave its lock back.
    expect(h.db.has(LOCK)).toBe(false)
  })

  it('tries the email again at the next check when it did not go out', async () => {
    live()
    h.create.mockRejectedValue(await spendLimit())
    h.mailWorks = false
    await check()
    expect((await check()).body).toMatchObject({
      failsInARow: 2,
      emailed: false,
    })
    expect(logged.join('\n')).toContain(
      'did not go out; the next run tries again'
    )
    expect(h.db.get(STATE)).toMatchObject({ told: [] })

    h.mailWorks = true
    expect((await check()).body).toMatchObject({
      failsInARow: 3,
      emailed: true,
    })
    expect(h.sent).toHaveLength(1)
  })

  it('says which problem it is: the tier’s cap, a dead key, a rate limit', async () => {
    live()
    h.create.mockRejectedValue(
      await refusal(429, 'rate_limit_error', 'Monthly cap reached.', {
        error_code: 'enforced_spend_limit_reached',
      })
    )
    await check()
    await check()
    expect(h.sent.at(-1)?.subject).toBe(
      'Chatbot down: Anthropic’s monthly cap reached'
    )

    // No check passed in between, so this is the same outage with a new
    // cause: one more email, at once.
    h.create.mockRejectedValue(
      await refusal(401, 'authentication_error', 'invalid x-api-key')
    )
    await check()
    expect(h.sent.at(-1)?.subject).toBe(
      'Chatbot down: its Anthropic key is refused'
    )
    expect(h.sent.at(-1)?.text).toContain(
      'https://platform.claude.com/keys/api-keys'
    )

    h.create.mockRejectedValue(
      await refusal(429, 'rate_limit_error', 'Too many requests.')
    )
    await check()
    expect(h.sent.at(-1)?.subject).toBe('Chatbot down: Anthropic rate limit')
    expect(h.sent).toHaveLength(3)
  })

  it('never emails about trouble on Anthropic’s own side', async () => {
    live()
    h.create.mockRejectedValue(await overloaded())
    for (let i = 0; i < 4; i++)
      expect((await check()).body).toMatchObject({
        ok: false,
        problem: 'anthropic',
        status: 529,
        failsInARow: 0,
        emailed: false,
      })

    const { APIConnectionError } = await import('@anthropic-ai/sdk')
    h.create.mockRejectedValue(
      new APIConnectionError({ message: 'Connection error.' })
    )
    expect((await check()).body).toMatchObject({
      ok: false,
      problem: 'anthropic',
      status: null,
    })
    expect(h.sent).toEqual([])
    expect(h.db.has(STATE)).toBe(false)
  })

  it('treats a missing key as a dead one, without calling Anthropic', async () => {
    live()
    vi.stubEnv('ANTHROPIC_API_KEY', '')
    await check()
    expect((await check()).body).toMatchObject({
      ok: false,
      problem: 'key',
      emailed: true,
    })
    expect(h.clients).toEqual([])
    expect(h.sent[0].subject).toBe('Chatbot down: its Anthropic key is refused')
    expect(h.sent[0].text).toContain(
      'ANTHROPIC_API_KEY is not set on the site.'
    )
  })

  it('stands down while another run holds the lock', async () => {
    live()
    h.db.set(LOCK, '2026-12-08T10:00:00.000Z')
    expect((await check()).body).toEqual({
      skipped: 'another run is in progress',
    })
    expect(h.create).not.toHaveBeenCalled()
    // The other run's lock is not this run's to release.
    expect(h.db.has(LOCK)).toBe(true)
  })

  it('starts the count again when the stored one is not its own', async () => {
    live()
    h.db.set(STATE, { fails: 'many' })
    h.create.mockRejectedValue(await spendLimit())
    expect((await check()).body).toMatchObject({ failsInARow: 1 })
    expect(logged.join('\n')).toContain('starting again')
  })

  it('fails loudly, and emails nobody, when Upstash is down or not set up', async () => {
    live()
    h.create.mockRejectedValue(await spendLimit())
    h.redisDown = true
    const down = await check()
    expect(down.status).toBe(500)
    expect(logged.join('\n')).toContain('run failed: Upstash is down')

    h.redisDown = false
    for (const name of [
      'KV_REST_API_URL',
      'KV_REST_API_TOKEN',
      'UPSTASH_REDIS_REST_URL',
      'UPSTASH_REDIS_REST_TOKEN',
    ])
      vi.stubEnv(name, '')
    const unset = await check()
    expect(unset.status).toBe(500)
    expect(logged.join('\n')).toContain('the Upstash variables are not set')
    expect(h.sent).toEqual([])
  })

  it('fails loudly on an error that is not an answer from Anthropic', async () => {
    live()
    h.create.mockRejectedValue(new TypeError('boom'))
    const { status, body } = await check()
    expect(status).toBe(500)
    expect(body.error).toContain('details are in the server log')
    expect(logged.join('\n')).toContain('run failed: boom')
    expect(h.db.has(LOCK)).toBe(false)
  })
})
