// What the server watch remembers (server-watch.ts has the rules): when the
// server last checked in, the silence being counted, and when the watch
// itself last ran, which the server reads back so a stopped cron is noticed
// too. Upstash on the live site, the database the other crons use. Anywhere
// else (a preview, a laptop) it is this process's memory, since every
// environment shares that one database.
import { Redis } from '@upstash/redis'
import { parseSilence, type Silence } from './server-watch'

const SEEN_KEY = 'aisafety:server-watch:seen'
const SILENCE_KEY = 'aisafety:server-watch:silence'
const RAN_KEY = 'aisafety:server-watch:ran'
const LOCK_KEY = 'aisafety:server-watch:lock'
/** Vercel can deliver one cron event twice. The lock is left to expire, so a
 *  second delivery stands down even when the first run has finished: it would
 *  count one check as two. Shorter than the 10 minutes between two events. */
const LOCK_TTL_SECONDS = 5 * 60

export interface ServerWatchStore {
  /** False when a run started in the last five minutes. */
  lock(): Promise<boolean>
  seen(): Promise<string | null>
  setSeen(iso: string): Promise<void>
  silence(): Promise<Silence | null>
  setSilence(s: Silence | null): Promise<void>
  ran(): Promise<string | null>
  setRan(iso: string): Promise<void>
}

function time(v: unknown, what: string): string | null {
  if (v == null) return null
  if (typeof v === 'string' && !Number.isNaN(Date.parse(v))) return v
  // Read as "never", it would switch the alarm off without a word.
  throw new Error(`the stored ${what} is not a time: ${JSON.stringify(v)}`)
}

function redisStore(db: Redis): ServerWatchStore {
  return {
    lock: async () =>
      (await db.set(LOCK_KEY, new Date().toISOString(), {
        nx: true,
        ex: LOCK_TTL_SECONDS,
      })) === 'OK',
    // No expiry on these: a long outage must not be forgotten halfway.
    seen: async () => time(await db.get(SEEN_KEY), 'last check-in'),
    setSeen: async iso => {
      await db.set(SEEN_KEY, iso)
    },
    silence: async () => {
      const raw = await db.get<unknown>(SILENCE_KEY)
      if (raw == null) return null
      const s = parseSilence(raw)
      if (!s)
        console.warn(
          '[server-watch] the stored count is not one this watch wrote; starting again'
        )
      return s
    },
    setSilence: async s => {
      if (s) await db.set(SILENCE_KEY, s)
      else await db.del(SILENCE_KEY)
    },
    ran: async () => time(await db.get(RAN_KEY), 'last run'),
    setRan: async iso => {
      await db.set(RAN_KEY, iso)
    },
  }
}

interface Memory {
  seen: string | null
  silence: Silence | null
  ran: string | null
}

// On globalThis, so the two routes share it on a laptop.
function memory(): Memory {
  const g = globalThis as { __serverWatch?: Memory }
  return (g.__serverWatch ??= { seen: null, silence: null, ran: null })
}

const memoryStore: ServerWatchStore = {
  lock: async () => true,
  seen: async () => memory().seen,
  setSeen: async iso => {
    memory().seen = iso
  },
  silence: async () => memory().silence,
  setSilence: async s => {
    memory().silence = s
  },
  ran: async () => memory().ran,
  setRan: async iso => {
    memory().ran = iso
  },
}

export function isLiveSite(): boolean {
  return process.env.VERCEL_ENV === 'production'
}

export function serverWatchStore(): ServerWatchStore {
  if (!isLiveSite()) return memoryStore
  const url = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL
  const token =
    process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN
  if (!url || !token)
    throw new Error(
      'the Upstash variables are not set, so the server’s check-ins cannot be kept'
    )
  return redisStore(new Redis({ url, token }))
}
