/*
  GET /api/admin/chatbot/key-check — the chatbot alarm, a Vercel cron every
  10 minutes (vercel.json). It sends Anthropic the smallest request the
  chatbot's key can make, on the chatbot's model (one token back, a small
  fraction of a cent a day). When Anthropic refuses it twice in a row for a
  reason the owner can fix (a spending limit, no credit, a dead key, a rate
  limit), the owner gets one email saying which, and where to fix it. The
  rules are in src/lib/assistant/key-check.ts.

  Like every admin cron route, it refuses every request unless CRON_SECRET
  is set and matches (`cronAuthorized`); to try it on a laptop, set
  CRON_SECRET in .env.local and send the same Bearer header.

  Outside production (a preview, a laptop) a run is a dry run: it makes the
  same request to Anthropic and answers with what it would do, including the
  email's words, but emails nobody and keeps its count in memory, since every
  environment shares the one Upstash database.
*/

import Anthropic, { APIError } from '@anthropic-ai/sdk'
import { Redis } from '@upstash/redis'
import { NextRequest, NextResponse } from 'next/server'
import { cronAuthorized } from '@/lib/admin/auth'
import { chatbotKeyAlertMail, sendAdminMail } from '@/lib/admin/mail'
import { ROOT_ADMINS } from '@/lib/admin/users'
import {
  classify,
  describeFailure,
  markTold,
  parseState,
  step,
  type KeyCheckResult,
  type KeyCheckState,
} from '@/lib/assistant/key-check'
import { DEFAULT_MODEL_ID } from '@/lib/assistant/models'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
// The request to Anthropic gets 15 seconds a try and the SDK's two retries,
// and the email up to 20 seconds more.
export const maxDuration = 120

const STATE_KEY = 'aisafety:chatbot:key-check:state'
const LOCK_KEY = 'aisafety:chatbot:key-check:lock'
/** The stored count outlives a stopped cron by a week, no longer. */
const STATE_TTL_SECONDS = 7 * 24 * 60 * 60
/** Vercel can deliver one cron event twice; the second run stands down. */
const LOCK_TTL_SECONDS = 110

async function checkKey(apiKey: string | undefined): Promise<KeyCheckResult> {
  if (!apiKey) {
    // The chatbot answers 503 without it, so this is an outage like any
    // other, and one the owner can fix.
    return {
      ok: false,
      status: null,
      type: 'authentication_error',
      code: null,
      message: 'ANTHROPIC_API_KEY is not set on the site.',
    }
  }
  // The SDK retries what a retry can help (an overload, a rate limit with a
  // wait time, a dropped connection), so a blip isn't a refused check.
  const client = new Anthropic({ apiKey, timeout: 15_000, maxRetries: 2 })
  try {
    await client.messages.create({
      model: DEFAULT_MODEL_ID,
      max_tokens: 1,
      messages: [{ role: 'user', content: 'ping' }],
    })
    return { ok: true }
  } catch (err) {
    // No response at all (network trouble, a timeout) is an APIError too,
    // one without a status.
    if (err instanceof APIError) return { ok: false, ...describeFailure(err) }
    throw err
  }
}

interface Store {
  /** False when another run holds the lock. */
  lock(): Promise<boolean>
  unlock(): Promise<void>
  get(): Promise<KeyCheckState | null>
  set(state: KeyCheckState | null): Promise<void>
}

function redisStore(db: Redis): Store {
  return {
    async lock() {
      const ok = await db.set(LOCK_KEY, new Date().toISOString(), {
        nx: true,
        ex: LOCK_TTL_SECONDS,
      })
      return ok === 'OK'
    },
    async unlock() {
      await db.del(LOCK_KEY)
    },
    async get() {
      const raw = await db.get<unknown>(STATE_KEY)
      if (raw == null) return null
      const state = parseState(raw)
      if (!state)
        console.warn(
          '[chatbot-key-check] the stored count is not one this check wrote; starting again'
        )
      return state
    },
    async set(state) {
      if (state) await db.set(STATE_KEY, state, { ex: STATE_TTL_SECONDS })
      else await db.del(STATE_KEY)
    },
  }
}

// A dry run's count, for as long as the server process lives.
let dryState: KeyCheckState | null = null
const dryStore: Store = {
  lock: async () => true,
  unlock: async () => {},
  get: async () => dryState,
  set: async state => {
    dryState = state
  },
}

function productionStore(): Store {
  // Same env fallback chain as the analytics store and the newsletter
  // watcher, so this lands in the same database.
  const url = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL
  const token =
    process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN
  if (!url || !token)
    throw new Error(
      'the Upstash variables are not set, so the count of refused checks cannot be kept'
    )
  return redisStore(new Redis({ url, token }))
}

export async function GET(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET
  if (!cronAuthorized(req.headers.get('authorization'), cronSecret)) {
    if (!cronSecret)
      console.error('[chatbot-key-check] CRON_SECRET is not set; not running')
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const dry = process.env.VERCEL_ENV !== 'production'
  let store: Store | null = null
  let locked = false
  try {
    store = dry ? dryStore : productionStore()
    locked = await store.lock()
    if (!locked)
      return NextResponse.json({ skipped: 'another run is in progress' })

    const result = await checkKey(process.env.ANTHROPIC_API_KEY)
    const prev = await store.get()
    const { state, alert } = step(prev, result, new Date())

    if (!result.ok)
      console.warn(
        `[chatbot-key-check] refused (${classify(result)}): status ${result.status ?? 'none'}, ${result.message}`
      )
    else if (prev)
      console.log(
        `[chatbot-key-check] passing again after ${prev.fails} refused check(s) since ${prev.since}`
      )

    let emailed = false
    let wouldEmail: { subject: string; text: string } | undefined
    let next = state
    if (alert && state) {
      const mail = chatbotKeyAlertMail({
        problem: state.problem,
        message: state.message,
        since: state.since,
        fails: state.fails,
        model: DEFAULT_MODEL_ID,
      })
      if (dry) {
        wouldEmail = { subject: mail.subject, text: mail.text }
        next = markTold(state)
      } else {
        // "digest" mail can only ever reach the owner's own address; the
        // mail script enforces it.
        const sent = await Promise.all(
          ROOT_ADMINS.map(owner => sendAdminMail('digest', owner.email, mail))
        )
        emailed = sent.some(Boolean)
        if (emailed) next = markTold(state)
        else
          console.error(
            `[chatbot-key-check] the alert "${mail.subject}" did not go out; the next run tries again`
          )
      }
    }
    // Nothing is stored while checks pass, so there is nothing to clear.
    if (next || prev) await store.set(next)

    return NextResponse.json({
      ok: result.ok,
      dry,
      ...(result.ok
        ? {}
        : { problem: classify(result), status: result.status }),
      failsInARow: next?.fails ?? 0,
      emailed,
      ...(wouldEmail ? { wouldEmail } : {}),
    })
  } catch (err) {
    // Upstash couldn't be read or written, or the check threw something that
    // isn't an answer from Anthropic. Nothing was emailed; the next run
    // tries again.
    const message = err instanceof Error ? err.message : String(err)
    console.error(`[chatbot-key-check] run failed: ${message}`)
    return NextResponse.json(
      { error: 'The check run failed; details are in the server log.' },
      { status: 500 }
    )
  } finally {
    if (store && locked) {
      try {
        await store.unlock()
      } catch (err) {
        // The lock expires by itself well before the next run.
        console.warn('[chatbot-key-check] could not release the lock:', err)
      }
    }
  }
}
