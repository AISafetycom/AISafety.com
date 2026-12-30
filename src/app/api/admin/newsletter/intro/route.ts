/*
  POST /api/admin/newsletter/intro
       body { campaign, intro, message? }

  Rewrites the intro of a pipeline draft in ActiveCampaign, in any of the
  four newsletters (30 Dec 2026, Bryce: "please make the intro paragraph
  editable", "Same for all newsletters"). `intro` is its paragraphs, each a
  list of { text, href?, strong?, em? } (lib/admin/newsletter-intro.ts), not
  empty; `href` is where the link goes, and a new one gets a counted link of
  its own. The inbox preview line follows its first sentence. Rebuilds the
  plain-text version and re-stamps the content marker so the draft still
  verifies; a rebuild keeps the edit unless the intro is built differently
  since (~/Newsletter render.py merge_intro). `message` (the id the page
  listed) lets the draft's message be read alongside the checks.
  Approvers only (canSendNewsletter) — it edits the email but sends nothing.
  → { intro, preview, version, cards, removed, removedSections, subject }
    409 with { problems } when the draft fails verification (or sits on a
    real list, 6/7/8/9, and this isn't production), 400 for a bad body, 403
    when not posted from the admin page itself.
*/

import { NextRequest } from 'next/server'
import { canSendNewsletter } from '@/lib/admin/auth'
import { isSameOriginRequest } from '@/lib/admin/origin'
import {
  DraftProblemError,
  editDraftIntro,
  FieldError,
  isNewsletterConfigured,
} from '@/lib/admin/newsletter'
import type { Intro } from '@/lib/admin/newsletter-intro'
import type { Run } from '@/lib/newsletter-text'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** Far longer than any intro; guards, not a house style. */
const MAX_LENGTH = 3000
const MAX_RUNS = 200
const MAX_LINK = 2000

function isRun(raw: unknown): raw is Run {
  const r = (raw ?? {}) as Record<string, unknown>
  return (
    typeof r.text === 'string' &&
    (r.href === undefined ||
      (typeof r.href === 'string' && r.href.length <= MAX_LINK)) &&
    (r.strong === undefined || typeof r.strong === 'boolean') &&
    (r.em === undefined || typeof r.em === 'boolean')
  )
}

/** The posted intro, its runs' own keys only; null when it isn't one. */
function introFrom(raw: unknown): Intro | null {
  if (!Array.isArray(raw) || !raw.every(Array.isArray)) return null
  const runs = raw.flat() as unknown[]
  if (runs.length > MAX_RUNS || !runs.every(isRun)) return null
  const length = runs.reduce((n, r) => n + r.text.length, 0)
  if (length > MAX_LENGTH || !runs.some(r => r.text.trim())) return null
  return (raw as Run[][]).map(p =>
    p.map(({ text, href, strong, em }) => ({ text, href, strong, em }))
  )
}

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
  const { campaign, message, ...rest } = (body ?? {}) as Record<string, unknown>
  const intro = introFrom(rest.intro)
  const campaignId = String(campaign ?? '')
  const valid =
    /^\d+$/.test(campaignId) &&
    intro !== null &&
    (message === undefined ||
      (typeof message === 'string' && /^\d+$/.test(message)))
  if (!valid) {
    return json(
      {
        error: `body must be { campaign: id, intro: [[{ text, href?, strong?, em? }]] (1–${MAX_LENGTH} characters), message?: id }`,
      },
      400
    )
  }
  try {
    return json(
      await editDraftIntro(campaignId, intro, message as string | undefined)
    )
  } catch (err) {
    if (err instanceof DraftProblemError) {
      return json(
        { error: 'the draft failed its checks', problems: err.problems },
        409
      )
    }
    if (err instanceof FieldError) return json({ error: err.detail }, 400)
    const detail = err instanceof Error ? err.message : String(err)
    console.error(`[newsletter] intro edit ${campaignId} failed: ${detail}`)
    return json(
      { error: 'Saving the intro failed; details are in the server log.' },
      502
    )
  }
}
