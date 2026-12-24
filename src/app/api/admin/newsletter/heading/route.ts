/*
  POST /api/admin/newsletter/heading
       body { campaign, group, heading, message? }

  Rewrites one section heading ("Newly announced" → "Newly announced/added")
  inside a pipeline draft in ActiveCampaign (2 Dec 2026, Bryce: "we need to
  be able to edit the header to newly announced / newly added"). Plain text,
  not empty. Rebuilds the plain-text version and re-stamps the content
  marker so the draft still verifies; a rebuild keeps the edit unless Pen's
  draft changed that heading since (~/Newsletter render.py
  merge_headings). `message` (the id the page listed) lets the draft's
  message be read alongside the checks.
  Approvers only (canSendNewsletter) — it edits the email but sends nothing.
  → { cards }
    409 with { problems } when the draft fails verification (or sits on a
    real list, 6/7/8/9, and this isn't production), 400 for a bad section or
    body, 403 when not posted from the admin page itself.
*/

import { NextRequest } from 'next/server'
import { canSendNewsletter } from '@/lib/admin/auth'
import { isSameOriginRequest } from '@/lib/admin/origin'
import {
  DraftProblemError,
  editDraftHeading,
  FieldError,
  isNewsletterConfigured,
} from '@/lib/admin/newsletter'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** Far longer than any heading; a guard, not a house style. */
const MAX_LENGTH = 200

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
  const { campaign, group, heading, message } = (body ?? {}) as Record<
    string,
    unknown
  >
  const campaignId = String(campaign ?? '')
  const valid =
    /^\d+$/.test(campaignId) &&
    typeof group === 'string' &&
    /^g\d+$/.test(group) &&
    typeof heading === 'string' &&
    heading.trim() !== '' &&
    heading.length <= MAX_LENGTH &&
    (message === undefined ||
      (typeof message === 'string' && /^\d+$/.test(message)))
  if (!valid) {
    return json(
      {
        error: `body must be { campaign: id, group: gN, heading: text (1–${MAX_LENGTH} characters), message?: id }`,
      },
      400
    )
  }
  try {
    const result = await editDraftHeading(
      campaignId,
      group as string,
      heading as string,
      message as string | undefined
    )
    return json({ cards: result.cards, version: result.version })
  } catch (err) {
    if (err instanceof DraftProblemError) {
      return json(
        { error: 'the draft failed its checks', problems: err.problems },
        409
      )
    }
    if (err instanceof FieldError) return json({ error: err.detail }, 400)
    const detail = err instanceof Error ? err.message : String(err)
    console.error(`[newsletter] heading edit ${campaignId} failed: ${detail}`)
    return json(
      { error: 'Saving the heading failed; details are in the server log.' },
      502
    )
  }
}
