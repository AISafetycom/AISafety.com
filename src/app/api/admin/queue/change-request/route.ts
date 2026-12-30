/*
  "Change a listing" (src/lib/admin/change-request.ts has the picture): the
  popup a Queue worker opens from a listing's card on a public page. For
  anyone with the Queue's "can edit" ticked, with or without a check
  by Bryce ('edit', 'suggest' or 'choose'; Bryce, 11 December 2026); signed out answers
  401, a viewer 403. Both calls must come from the site's own pages
  (own-page.ts).

  GET  /api/admin/queue/change-request?check=1
       → { ok: true }
       Asked once by the tool before it shows its pill, so a browser that
       carries the Queue page's mark but no sign-in that may use the tool
       (signed out, a sign-in that ran out, a mark set by hand) shows
       nothing and drops the mark.

  GET  /api/admin/queue/change-request?record=<rec>
       → { name, page, blocked, open: [{ id, title, source }], saves }
       The listing as Airtable has it now, why nothing can be filed for it
       (an unpublished suggestion, a hidden listing, a page that takes no
       changes), and the open Queue items already on it.

  POST /api/admin/queue/change-request
       body { record, text, path, query?, card?, pictures?: [{ data }] }
       → { saved }
       Stores the screenshots on Vercel Blob (PNG, JPEG, WebP or GIF by
       their own bytes, 1 MB each, 3 MB together, four at most) and saves
       ONE new row in Site corrections, with no email. That row is the only
       Airtable write: nothing here touches the listing or the Queue table.
       The Mac's corrections duty turns the row into a Queue item. The route
       also notes who filed the row (change-filed.ts), so the Queue can show
       that item as the team's own find.

       Off the live site nothing is stored or saved (as /api/site-feedback):
       the request is checked and logged, and the answer is { saved: false }.
       SITE_FEEDBACK_WRITE=1 turns the writes on elsewhere.

  One person files at most 60 an hour.
*/

import { createHash } from 'node:crypto'
import { NextRequest } from 'next/server'
import { put } from '@vercel/blob'
import { Ratelimit } from '@upstash/ratelimit'
import { Redis } from '@upstash/redis'
import { worksQueue } from '@/lib/admin/access'
import { airtableRequest } from '@/lib/admin/airtable'
import { currentAdmin, queueMode } from '@/lib/admin/auth'
import { recordFiled } from '@/lib/admin/change-filed'
import {
  correctionRow,
  correctionText,
  notFileable,
  parseChangeRequest,
  PICTURE_EXTENSIONS,
  pictureType,
  type ChangeListingInfo,
  type FiledListing,
  type PictureType,
} from '@/lib/admin/change-request'
import { notOwnPageRequest } from '@/lib/admin/own-page'
import {
  findListing,
  listForListing,
  QueueError,
  queueTargets,
} from '@/lib/admin/queue'
import { isQueueOwner, ownerOnly } from '@/lib/admin/queue-owner-only'
import { cleanName } from '@/lib/admin/queue-team-chat'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
  })
}

// Same env fallbacks as lib/assistant/rate-limit.ts.
const restUrl =
  process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL
const restToken =
  process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN
const limiter =
  restUrl && restToken
    ? new Ratelimit({
        redis: new Redis({ url: restUrl, token: restToken }),
        limiter: Ratelimit.slidingWindow(60, '1 h'),
        analytics: false,
        prefix: 'aisafety:change-request',
      })
    : null

/** A row saved from a dev server or a preview would reach the real table
 *  and, five minutes later, the real Queue. The same rule and the same
 *  switch as the visitor form (/api/site-feedback). */
function writesEnabled(): boolean {
  return (
    process.env.VERCEL_ENV === 'production' ||
    process.env.SITE_FEEDBACK_WRITE === '1'
  )
}

function airtableConfigured(): boolean {
  return Boolean(process.env.AIRTABLE_TOKEN && process.env.AIRTABLE_BASE_ID)
}

interface Asker {
  email: string
  name: string
}

/** Who is asking, or the refusal to answer with. */
async function asker(
  req: NextRequest,
  write: boolean
): Promise<Asker | Response> {
  if (notOwnPageRequest(req, { json: write })) {
    return json({ error: 'That request did not come from the site.' }, 403)
  }
  const me = await currentAdmin()
  if (!me) return json({ error: 'unauthorized' }, 401)
  const mode = await queueMode()
  if (!worksQueue(mode)) {
    return json({ error: 'This is for people who work the Queue.' }, 403)
  }
  return { email: me.email, name: cleanName(me.name, me.email) }
}

function failure(e: unknown, what: string): Response {
  if (e instanceof QueueError) return json({ error: e.detail }, e.status)
  console.error(
    `[change-request] ${what}:`,
    e instanceof Error ? e.message : String(e)
  )
  return json(
    { error: 'That did not work; details are in the server log.' },
    502
  )
}

/** The listing with its link as the site shows it. */
async function filedListing(found: {
  table: string
  record: string
  page: string
  name: string
}): Promise<FiledListing> {
  // Never throws: a listing without a link is filed without one.
  const { links } = await queueTargets([
    { table: found.table, record: found.record },
  ])
  return {
    table: found.table,
    record: found.record,
    page: found.page,
    name: found.name,
    link: links[found.record] ?? null,
  }
}

export async function GET(req: NextRequest) {
  const who = await asker(req, false)
  if (who instanceof Response) return who
  if (req.nextUrl.searchParams.get('check') === '1') return json({ ok: true })
  if (!airtableConfigured()) {
    return json({ error: 'Airtable is not set up on this server.' }, 503)
  }
  const record = req.nextUrl.searchParams.get('record') ?? ''
  try {
    const found = await findListing(record)
    if (!found) return json({ error: 'No listing has that id.' }, 404)
    const owner = isQueueOwner(who.email)
    const open = (await listForListing(found.record))
      .filter(
        i =>
          (i.status === 'Pending' ||
            i.status === 'Revising' ||
            i.status === 'Failed') &&
          // The owner's Discord items are his alone (queue-owner-only.ts).
          (owner || !ownerOnly(i))
      )
      .map(i => ({ id: i.id, title: i.title, source: i.source }))
    const info: ChangeListingInfo = {
      name: found.name,
      page: found.page,
      blocked: notFileable(found),
      open,
      saves: writesEnabled(),
    }
    return json(info)
  } catch (e) {
    return failure(e, 'reading the listing')
  }
}

/** Store one screenshot, named by its bytes so the same file sent twice is
 *  one copy. A link on the site's own Blob store never runs out, unlike an
 *  Airtable attachment's. */
async function storePicture(bytes: Buffer, type: PictureType): Promise<string> {
  const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 24)
  const { url } = await put(
    `queue/change-requests/${hash}.${PICTURE_EXTENSIONS[type]}`,
    bytes,
    {
      access: 'public',
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: type,
    }
  )
  return url
}

export async function POST(req: NextRequest) {
  const who = await asker(req, true)
  if (who instanceof Response) return who
  let body: unknown
  try {
    body = await req.json()
  } catch {
    return json({ error: 'The request is not JSON.' }, 400)
  }
  const parsed = parseChangeRequest(body)
  if (!parsed.ok) return json({ error: parsed.error }, 400)
  const request = parsed.request

  // The type is read off each file, never taken from the browser.
  const pictures: { bytes: Buffer; type: PictureType }[] = []
  for (const p of request.pictures) {
    const bytes = Buffer.from(p.data, 'base64')
    const type = pictureType(bytes)
    if (!type) {
      return json(
        { error: 'A screenshot is not a PNG, JPEG, WebP or GIF picture.' },
        400
      )
    }
    pictures.push({ bytes, type })
  }

  if (limiter) {
    try {
      const { success } = await limiter.limit(who.email)
      if (!success) {
        return json(
          { error: 'That is 60 in an hour, the most one person can file.' },
          429
        )
      }
    } catch (err) {
      // Redis unreachable: a broken count must not stop a signed-in
      // teammate filing a change.
      console.warn(
        `[change-request] rate-limit check failed, allowing the request: ${err instanceof Error ? err.message : String(err)}`
      )
    }
  }

  const saves = writesEnabled()
  if (!airtableConfigured()) {
    if (saves) {
      console.error(
        '[change-request] AIRTABLE_TOKEN / AIRTABLE_BASE_ID not set'
      )
      return json({ error: 'Airtable is not set up on this server.' }, 500)
    }
    // A dev server without the base: nothing to check the listing against.
    console.log(
      `[change-request] not the live site; ${who.name} would file for ${request.record} on ${request.path}: ${request.text} (${pictures.length} screenshots)`
    )
    return json({ saved: false })
  }

  try {
    const found = await findListing(request.record)
    if (!found) return json({ error: 'No listing has that id.' }, 404)
    const blocked = notFileable(found)
    if (blocked) return json({ error: blocked }, 409)
    const listing = await filedListing(found)

    if (!saves) {
      const text = correctionText({
        request,
        by: who.name,
        listing,
        pictureUrls: pictures.map((_p, i) => `(screenshot ${i + 1})`),
        at: new Date(),
      })
      console.log(
        '[change-request] not the live site; would save to Site corrections:',
        correctionRow({ text, listing, path: request.path }).fields
      )
      return json({ saved: false })
    }

    // The screenshots first: a row is never saved without the pictures the
    // person sent with it.
    const pictureUrls: string[] = []
    for (const p of pictures) {
      pictureUrls.push(await storePicture(p.bytes, p.type))
    }
    const text = correctionText({
      request,
      by: who.name,
      listing,
      pictureUrls,
      at: new Date(),
    })
    const row = correctionRow({ text, listing, path: request.path })
    const res = await airtableRequest(row.table, {
      method: 'POST',
      body: JSON.stringify({ fields: row.fields }),
      signal: AbortSignal.timeout(15_000),
    })
    if (!res.ok) {
      console.error(
        `[change-request] Airtable refused the row: ${res.status} ${await res.text()}`
      )
      return json({ error: 'The request could not be saved.' }, 502)
    }
    const saved = (await res.json()) as { id: string }
    try {
      await recordFiled(saved.id, who.name)
    } catch (err) {
      // The row is saved and will reach the Queue either way. Without the
      // note its item shows under Requests, not as a team find.
      console.warn(
        `[change-request] ${saved.id} is saved, but who filed it could not be noted: ${err instanceof Error ? err.message : String(err)}`
      )
    }
    console.log(
      `[change-request] ${saved.id} filed for ${listing.name} (${listing.record}, ${listing.page}) by ${who.name}, ${pictureUrls.length} screenshots`
    )
    return json({ saved: true })
  } catch (e) {
    return failure(e, 'filing the request')
  }
}
