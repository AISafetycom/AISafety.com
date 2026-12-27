import { Ratelimit } from '@upstash/ratelimit'
import { Redis } from '@upstash/redis'
import { getClientIp } from '@/lib/assistant/rate-limit'
import { sendAdminMail } from '@/lib/admin/mail'

// What the site's own forms share on the server: the correction, feedback and
// contact form (/api/site-feedback) and the listing suggestion form
// (/api/suggest). Each saves a row in the Airtable table its Airtable form
// filled and emails the team about it, because Airtable only emails about its
// own forms.
//
// The guards are the hackathon form's: a hidden honeypot field and a per-IP
// limit. No CAPTCHA.

// Same env fallbacks as lib/assistant/rate-limit.ts (Vercel-Upstash naming
// first, upstream Upstash naming second).
const restUrl =
  process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL
const restToken =
  process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN
const redis =
  restUrl && restToken ? new Redis({ url: restUrl, token: restToken }) : null

// The team's email goes through the admin mail script, whose daily Gmail
// sending limit the admin's other mail shares. Each of these emails goes to
// three addresses (two work addresses and the Bcc to the owner's Gmail). The
// cap keeps a flood of submissions from flooding the team's inboxes too: past
// this many from one form in a UTC day the rows are still saved, just not
// emailed.
const DAILY_MAIL_CAP = 25

/** Rows saved from a dev server would reach the real tables (and the Queue).
 *  Off the live site they are only logged, unless SITE_FEEDBACK_WRITE=1. */
export function writesEnabled(): boolean {
  return (
    process.env.VERCEL_ENV === 'production' ||
    process.env.SITE_FEEDBACK_WRITE === '1'
  )
}

/** A form's limit on how much one connection sends in an hour. `form` names
 *  the form in Redis and the logs. */
export function hourlyLimit(form: string, max: number) {
  const limiter = redis
    ? new Ratelimit({
        redis,
        limiter: Ratelimit.slidingWindow(max, '1 h'),
        analytics: false,
        prefix: `aisafety:${form}`,
      })
    : null
  /** Whether this request is within it. */
  return async (headers: Headers): Promise<boolean> => {
    if (!limiter) return true
    try {
      return (await limiter.limit(getClientIp(headers))).success
    } catch (err) {
      // Redis unreachable or over quota. Fail open – a broken rate check
      // must not block a real submission.
      console.warn(
        `[${form}] rate-limit check failed – allowing request: ${err instanceof Error ? err.message : String(err)}`
      )
      return true
    }
  }
}

/** Saves a row, by field id. The answer says where, or which status to give
 *  the visitor when it couldn't be saved. */
export async function createRow(
  form: string,
  table: string,
  fields: Record<string, string>
): Promise<
  | { ok: true; recordId: string; recordUrl: string }
  | { ok: false; response: Response }
> {
  const token = process.env.AIRTABLE_TOKEN
  const baseId = process.env.AIRTABLE_BASE_ID
  if (!token || !baseId) {
    console.error(`[${form}] AIRTABLE_TOKEN / AIRTABLE_BASE_ID not set`)
    return {
      ok: false,
      response: new Response('not configured', { status: 500 }),
    }
  }
  try {
    const res = await fetch(`https://api.airtable.com/v0/${baseId}/${table}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ fields }),
      signal: AbortSignal.timeout(15_000),
      cache: 'no-store',
    })
    if (res.ok) {
      const recordId = ((await res.json()) as { id: string }).id
      return {
        ok: true,
        recordId,
        recordUrl: `https://airtable.com/${baseId}/${table}/${recordId}`,
      }
    }
    console.error(
      `[${form}] Airtable refused the row: ${res.status} ${await res.text()}`
    )
  } catch (err) {
    console.error(`[${form}] Airtable call failed:`, err)
  }
  return { ok: false, response: new Response('save failed', { status: 502 }) }
}

async function underMailCap(form: string): Promise<boolean> {
  if (!redis) return true
  try {
    const key = `aisafety:${form}:mail:${new Date().toISOString().slice(0, 10)}`
    const count = await redis.incr(key)
    if (count === 1) await redis.expire(key, 2 * 24 * 60 * 60)
    return count <= DAILY_MAIL_CAP
  } catch (err) {
    // Redis down: send anyway; the per-IP limit above still holds.
    console.warn(
      `[${form}] mail cap check failed – sending anyway: ${err instanceof Error ? err.message : String(err)}`
    )
    return true
  }
}

/** Emails the team a new row. */
export async function emailTeam(
  form: string,
  mail: Parameters<typeof sendAdminMail>[2],
  recordUrl: string
): Promise<void> {
  if (!(await underMailCap(form))) {
    console.warn(
      `[${form}] over ${DAILY_MAIL_CAP} emails today; saved ${recordUrl} without emailing`
    )
    return
  }
  // "team" mail can only ever reach the team: the recipients are fixed in
  // the mail script, which ignores the address sent with it. sendAdminMail
  // logs a failure and never throws.
  await sendAdminMail('team', '', mail)
}
