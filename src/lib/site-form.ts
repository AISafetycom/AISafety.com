import { Ratelimit } from '@upstash/ratelimit'
import { Redis } from '@upstash/redis'
import { after } from 'next/server'
import { postToAirtable } from '@/lib/airtable-post'
import { getClientIp } from '@/lib/assistant/rate-limit'
import { sendAdminMail } from '@/lib/admin/mail'
import { escapeHtml } from '@/lib/site-feedback'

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

// The owner hears when a form can't save, with what was sent, so nothing a
// visitor wrote is lost. At most this many a day from each form: the first few
// say all there is to say.
const DAILY_ALERT_CAP = 3

/** Emails the owner that something about a form went wrong. False when it
 *  couldn't, or when `kind` has had its emails for today. */
async function alertOwner(
  kind: string,
  cap: number,
  subject: string,
  lines: string[]
): Promise<boolean> {
  if (!(await underCap(kind, cap))) return false
  // "digest" mail can only ever reach the owner.
  return sendAdminMail('digest', '', {
    subject,
    text: lines.join('\n\n'),
    html: lines
      .map(line => `<p>${escapeHtml(line).replace(/\n/g, '<br>')}</p>`)
      .join('\n'),
  })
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
  const failed = (why: string, status: number, answer: string) => {
    after(async () => {
      const told = await alertOwner(
        `${form}:alert`,
        DAILY_ALERT_CAP,
        `The site couldn't save a form (${form})`,
        [
          'A visitor sent this and saw an error. It may not be in Airtable, so here it is:',
          Object.values(fields).join('\n'),
          `Why: ${why}`,
        ]
      )
      // The log is then the only place left with what they wrote.
      if (!told) console.error(`[${form}] not saved and not emailed:`, fields)
    })
    return { ok: false as const, response: new Response(answer, { status }) }
  }
  const baseId = process.env.AIRTABLE_BASE_ID
  if (!process.env.AIRTABLE_TOKEN || !baseId) {
    console.error(`[${form}] AIRTABLE_TOKEN / AIRTABLE_BASE_ID not set`)
    return failed('the Airtable keys are not set', 500, 'not configured')
  }
  let why: string
  try {
    const res = await postToAirtable(
      `https://api.airtable.com/v0/${baseId}/${table}`,
      { fields },
      15_000
    )
    if (res.ok) {
      const recordId = ((await res.json()) as { id: string }).id
      return {
        ok: true,
        recordId,
        recordUrl: `https://airtable.com/${baseId}/${table}/${recordId}`,
      }
    }
    why = `Airtable refused the row: ${res.status} ${(await res.text()).slice(0, 500)}`
    console.error(`[${form}] ${why}`)
  } catch (err) {
    why = `the call to Airtable failed: ${err instanceof Error ? err.message : String(err)}`
    console.error(`[${form}] Airtable call failed:`, err)
  }
  return failed(why, 502, 'save failed')
}

/** Counts one email of this kind, and says whether it's within the day's cap. */
async function underCap(kind: string, cap: number): Promise<boolean> {
  if (!redis) return true
  try {
    const key = `aisafety:${kind}:${new Date().toISOString().slice(0, 10)}`
    const count = await redis.incr(key)
    if (count === 1) await redis.expire(key, 2 * 24 * 60 * 60)
    return count <= cap
  } catch (err) {
    // Redis down: send anyway; the per-IP limit above still holds.
    console.warn(
      `[${kind}] mail cap check failed – sending anyway: ${err instanceof Error ? err.message : String(err)}`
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
  if (!(await underCap(`${form}:mail`, DAILY_MAIL_CAP))) {
    console.warn(
      `[${form}] over ${DAILY_MAIL_CAP} emails today; saved ${recordUrl} without emailing`
    )
    await alertOwner(
      `${form}:capped`,
      1,
      `More than ${DAILY_MAIL_CAP} form emails today (${form})`,
      [
        `The rest of today's are saved in Airtable but not emailed, so the Queue can't draft replies to them. This one: ${recordUrl}`,
      ]
    )
    return
  }
  // "team" mail can only ever reach the team: the recipients are fixed in
  // the mail script, which ignores the address sent with it. sendAdminMail
  // logs a failure and never throws.
  await sendAdminMail('team', '', mail)
}
