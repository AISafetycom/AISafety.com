/*
  POST /api/admin/newsletter/card
       body { campaign, group, key, message?, fields?: { name: text },
              fit?: text, note?: text, listing?: text,
              listingField?: 'desc' | 'title' }

  Edits text on one card inside a pipeline draft in ActiveCampaign: any of
  its fields (`title`, `m0`… lines under the title, `desc`, `b0`… rows at the
  bottom — plain text, not empty), a line the card lacks by its slot name
  (`bgrant`, `mtime`…, newsletter.ts CARD_SLOT_NAMES; 2 Dec 2026: empty
  boxes in the editor; emptying an added line takes it out again) and, on
  funding cards, the "Consider
  applying if" line (`fit`; empty removes it) and Pen's line on a funder
  that takes no applications (`note`, 30 Dec 2026; empty removes it).
  Rebuilds the plain-text version and re-stamps the content marker so the
  draft still verifies.
  The page saves by itself as Bryce types (25 Sept 2026), one card at a
  time. `listing` writes that text to the listing in Airtable instead — his
  "Use this description on the site too" button (its Description) or, with
  `listingField: 'title'`, "Use this title on the site too" (its Name; 6 Nov
  2026) — a separate call so typing never touches the site. Since 9 Dec
  2026 `listingField` can be any line the site's listing shows
  (newsletter-site-rows.ts: `status`, `who`, `grant`, `place`, `dates`,
  `host`, `cost`, `apply`, `stipend`, `hours`, `entry`, `focus`) or `link`,
  and the text is read back into the fields the site draws that line from.
  `link` changes where the card links in the email (newsletter-card-link.ts:
  a new click-counter list for it). `message` (the id the page listed)
  lets the draft's message be read alongside the checks: one round trip
  less on every save.
  Approvers only (canSendNewsletter) — it edits the email but sends nothing,
  so no fresh-session requirement.
  → { cards } for a text or link edit, { listing: { ok, table, note? } |
    { ok: false, reason } } for a listing update
    409 with { problems } when the draft fails verification (or sits on a
    real list, 6/7/8/9, and this isn't production), 400 for a bad card, field
    or body, 403 when not posted from the admin page itself.

  GET /api/admin/newsletter/card?href=<the card's link>
  Where a card's link sends the reader now, for the editor's Link box: the
  address without tracking tags. → { url }, 400 for a bad href, 502 when
  the click counter's list can't be read.
*/

import { NextRequest } from 'next/server'
import { canSendNewsletter } from '@/lib/admin/auth'
import { isSameOriginRequest } from '@/lib/admin/origin'
import {
  DraftProblemError,
  CARD_SLOT_NAMES,
  editDraftCard,
  editDraftCardLink,
  FieldError,
  FitError,
  isNewsletterConfigured,
} from '@/lib/admin/newsletter'
import { LinkError, linkTarget } from '@/lib/admin/newsletter-card-link'
import { updateListingRow } from '@/lib/admin/newsletter-listing'
import { cleanLink, isSiteRow } from '@/lib/admin/newsletter-site-rows'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** Longer than any text on a card; a guard, not a house style. */
const MAX_LENGTH = 2000
const FIELD_NAME_RE = /^(title|desc|[mb]\d{1,2})$/

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
  })
}

export async function POST(req: NextRequest) {
  // Only the admin page itself may post here (see isSameOriginRequest).
  if (!isSameOriginRequest(req))
    return json({ error: 'cross-site request refused' }, 403)
  if (!(await canSendNewsletter())) return json({ error: 'unauthorized' }, 401)
  if (!isNewsletterConfigured()) {
    return json(
      { error: 'ACTIVECAMPAIGN_URL / ACTIVECAMPAIGN_KEY not set' },
      503
    )
  }
  let body: unknown
  try {
    body = await req.json()
  } catch {
    return json({ error: 'body must be JSON' }, 400)
  }
  const {
    campaign,
    group,
    key,
    fields,
    fit,
    note,
    link,
    listing,
    listingField,
    message,
  } = (body ?? {}) as Record<string, unknown>
  const campaignId = String(campaign ?? '')
  const values: Record<string, string> = {}
  let fieldsOk = fields === undefined
  if (fields && typeof fields === 'object' && !Array.isArray(fields)) {
    fieldsOk = Object.entries(fields).every(
      ([name, value]) =>
        (FIELD_NAME_RE.test(name) || CARD_SLOT_NAMES.has(name)) &&
        typeof value === 'string' &&
        value.length <= MAX_LENGTH
    )
    if (fieldsOk) Object.assign(values, fields)
  }
  const valid =
    /^\d+$/.test(campaignId) &&
    typeof group === 'string' &&
    /^g\d+$/.test(group) &&
    typeof key === 'string' &&
    /^[A-Za-z0-9_-]+$/.test(key) &&
    fieldsOk &&
    (fit === undefined ||
      (typeof fit === 'string' && fit.length <= MAX_LENGTH)) &&
    (note === undefined ||
      (typeof note === 'string' && note.length <= MAX_LENGTH)) &&
    (link === undefined ||
      (typeof link === 'string' &&
        link.trim() !== '' &&
        link.length <= MAX_LENGTH &&
        fields === undefined &&
        fit === undefined &&
        note === undefined &&
        listing === undefined)) &&
    (message === undefined ||
      (typeof message === 'string' && /^\d+$/.test(message))) &&
    (listing === undefined ||
      (typeof listing === 'string' &&
        listing.trim() !== '' &&
        listing.length <= MAX_LENGTH)) &&
    (listingField === undefined ||
      (typeof listing === 'string' && isSiteRow(listingField)))
  if (!valid) {
    return json(
      {
        error:
          'body must be { campaign: id, group: gN, key, fields?: { name: text }, fit?: text, note?: text }, { campaign, group, key, link: address } or { campaign, group, key, listing: text, listingField?: a site line }',
      },
      400
    )
  }
  if (typeof listing === 'string') {
    const text = listing.replace(/\s+/g, ' ').trim()
    const result = await updateListingRow(
      key as string,
      isSiteRow(listingField) ? listingField : 'desc',
      text
    )
    if (!result.ok)
      console.error(
        `[newsletter] listing update ${key} failed: ${result.reason}`
      )
    return json({ listing: result })
  }
  if (typeof link === 'string') {
    try {
      return json(
        await editDraftCardLink(
          campaignId,
          group as string,
          key as string,
          link,
          message as string | undefined
        )
      )
    } catch (err) {
      if (err instanceof DraftProblemError)
        return json(
          { error: 'the draft failed its checks', problems: err.problems },
          409
        )
      if (err instanceof FieldError) return json({ error: err.detail }, 400)
      const detail = err instanceof Error ? err.message : String(err)
      console.error(`[newsletter] link edit ${campaignId} failed: ${detail}`)
      return json(
        { error: 'Saving the link failed; details are in the server log.' },
        502
      )
    }
  }
  try {
    const result = await editDraftCard(
      campaignId,
      group as string,
      key as string,
      values,
      {
        fit: fit as string | undefined,
        note: note as string | undefined,
      },
      message as string | undefined
    )
    return json(result)
  } catch (err) {
    if (err instanceof DraftProblemError) {
      return json(
        { error: 'the draft failed its checks', problems: err.problems },
        409
      )
    }
    if (err instanceof FieldError || err instanceof FitError) {
      return json({ error: err.detail }, 400)
    }
    const message = err instanceof Error ? err.message : String(err)
    console.error(`[newsletter] card edit ${campaignId} failed: ${message}`)
    return json(
      { error: 'Saving the text failed; details are in the server log.' },
      502
    )
  }
}

export async function GET(req: NextRequest) {
  if (!(await canSendNewsletter())) return json({ error: 'unauthorized' }, 401)
  const href = req.nextUrl.searchParams.get('href') ?? ''
  if (!href || href.length > MAX_LENGTH || !/^https?:\/\//.test(href))
    return json({ error: 'href must be the card’s link' }, 400)
  try {
    const { url } = await linkTarget(href)
    return json({ url: cleanLink(url) ?? url })
  } catch (err) {
    if (err instanceof LinkError) return json({ error: err.detail }, 502)
    throw err
  }
}
