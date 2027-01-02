import { Ratelimit } from '@upstash/ratelimit'
import { Redis } from '@upstash/redis'

/** Per-IP rate limits for the endpoints that ask Claude. Strict by design —
 *  we're a small nonprofit paying for tokens out of a fixed grant. */
const DAILY_LIMIT = 50
/** /funding's "Describe your project" search (/api/project-match). */
const PROJECT_DAILY_LIMIT = 20
/** That search for everyone together. It runs on the chatbot's key, so a flood
 *  of searches must not use up the money the chatbot runs on. */
const PROJECT_DAILY_TOTAL = 500

// The Vercel-Upstash Marketplace integration provisions KV_REST_API_URL and
// KV_REST_API_TOKEN (legacy Vercel KV naming). Also accept UPSTASH_REDIS_*
// for installs that use the upstream naming.
const restUrl =
  process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL
const restToken =
  process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN

const redis =
  restUrl && restToken ? new Redis({ url: restUrl, token: restToken }) : null

function perDay(limit: number, prefix: string): Ratelimit | null {
  return redis
    ? new Ratelimit({
        redis,
        limiter: Ratelimit.slidingWindow(limit, '1 d'),
        analytics: false,
        prefix,
      })
    : null
}

const dailyLimit = perDay(DAILY_LIMIT, 'aisafety:assistant:day')
const projectLimit = perDay(PROJECT_DAILY_LIMIT, 'aisafety:project-match:day')
const projectTotal = perDay(PROJECT_DAILY_TOTAL, 'aisafety:project-match:all')

export type RateLimitResult =
  | { ok: true }
  | { ok: false; retryAfterSeconds: number; window: 'day' }

export function checkAssistantRateLimit(ip: string): Promise<RateLimitResult> {
  return check(dailyLimit, ip)
}

export async function checkProjectMatchRateLimit(
  ip: string
): Promise<RateLimitResult> {
  const own = await check(projectLimit, ip)
  return own.ok ? check(projectTotal, 'all') : own
}

async function check(
  limit: Ratelimit | null,
  key: string
): Promise<RateLimitResult> {
  if (!limit) {
    // Redis not configured (dev or misconfigured prod). Allow the request so
    // local dev still works; production builds without redis will be visible
    // in Vercel env-var diff.
    if (process.env.NODE_ENV === 'production') {
      console.warn(
        '[rate-limit] Upstash Redis env vars missing in production – assistant requests are unrestricted.'
      )
    }
    return { ok: true }
  }

  let dayResult
  try {
    dayResult = await limit.limit(key)
  } catch (err) {
    // Redis unreachable or over its request quota (e.g. the Upstash monthly
    // command cap). Fail open like allowTrack does — losing the rate check
    // must not take the whole assistant down with it.
    console.warn(
      `[rate-limit] Redis check failed – allowing request: ${err instanceof Error ? err.message : String(err)}`
    )
    return { ok: true }
  }
  if (!dayResult.success) {
    return {
      ok: false,
      retryAfterSeconds: Math.max(
        1,
        Math.ceil((dayResult.reset - Date.now()) / 1000)
      ),
      window: 'day',
    }
  }
  return { ok: true }
}

/** Extract a client IP from request headers. Falls back to a stable string so
 *  unknown-IP traffic still shares a single bucket rather than bypassing
 *  limits entirely. */
export function getClientIp(headers: Headers): string {
  const forwarded = headers.get('x-forwarded-for')
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim()
    if (first) return first
  }
  return headers.get('x-real-ip') ?? 'unknown'
}
