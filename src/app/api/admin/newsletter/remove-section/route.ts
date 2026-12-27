/*
  POST /api/admin/newsletter/remove-section   body { campaign, group, message? }

  Takes a whole section out of a pipeline draft in ActiveCampaign (Bryce,
  2 Dec 2026: "I need to be able to delete an entire section", when issue
  #28's "Recently closed" was down to its last card, which can't be removed
  on its own): its heading, Pen's notes under it and its cards go, the text
  is rebuilt and the content marker re-stamped so the draft still verifies,
  and the manifest remembers the section so a rebuild leaves it out too
  (~/Newsletter render.py merge_section_removals). A copy of what went is
  stored on the Blob store first, so Put back (put-back-section/route.ts)
  can bring it back; when it
  can't be stored, the section stays in. Then each card's listing loses its
  Newsletter tick in Airtable, as for a removed card (Events/Training;
  Funding has none). The last section with cards can't go. Approvers only
  (canSendNewsletter) — it edits the email but sends nothing.
  → { cards, removed, removedSections, ticks: { changed, held, failed } },
    `held` = unticked too, but a Newsletter hold keeps them out all the same
    409 with { problems } when the draft fails verification (or sits on a
    real list, 6/7/8/9, and this isn't production, or waves of the issue are
    on their way), 400 for a bad body or a section that can't be removed,
    502 when the copy for Put back can't be stored, 403 when not posted from
    the admin page itself.
*/

import { NextRequest } from 'next/server'
import { canSendNewsletter } from '@/lib/admin/auth'
import { isSameOriginRequest } from '@/lib/admin/origin'
import {
  DraftProblemError,
  isNewsletterConfigured,
  RemoveCardError,
  removeDraftSection,
} from '@/lib/admin/newsletter'
import { countCardEdit } from '@/lib/admin/newsletter-edit-counts'
import { untickNewsletter } from '@/lib/admin/newsletter-listing'
import { RemovalCopyError } from '@/lib/admin/newsletter-removed'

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
  const { campaign, group, message } = (body ?? {}) as Record<string, unknown>
  const campaignId = String(campaign ?? '')
  const valid =
    /^\d+$/.test(campaignId) &&
    typeof group === 'string' &&
    /^g\d+$/.test(group) &&
    (message === undefined ||
      (typeof message === 'string' && /^\d+$/.test(message)))
  if (!valid) {
    return json(
      { error: 'body must be { campaign: id, group: gN, message?: id }' },
      400
    )
  }
  let out: Awaited<ReturnType<typeof removeDraftSection>>
  try {
    out = await removeDraftSection(
      campaignId,
      group as string,
      message as string | undefined
    )
  } catch (err) {
    if (err instanceof DraftProblemError) {
      return json(
        { error: 'the draft failed its checks', problems: err.problems },
        409
      )
    }
    if (err instanceof RemoveCardError) return json({ error: err.detail }, 400)
    if (err instanceof RemovalCopyError) return json({ error: err.detail }, 502)
    const detail = err instanceof Error ? err.message : String(err)
    console.error(`[newsletter] remove section ${campaignId} failed: ${detail}`)
    return json(
      { error: 'Removing the section failed; details are in the server log.' },
      502
    )
  }
  // The section is out of the email now; the ticks are reported beside
  // that, one listing at a time (Airtable allows five requests a second).
  const ticks = { changed: 0, held: 0, failed: [] as string[] }
  for (const key of out.keys) {
    const tick = await untickNewsletter(key)
    if (tick.status === 'unticked') {
      if (tick.hold) ticks.held++
      else ticks.changed++
    }
    if (tick.status === 'failed') {
      console.error(`[newsletter] untick ${key} failed: ${tick.reason}`)
      ticks.failed.push(tick.reason)
    }
  }
  await countCardEdit('remove-section')
  return json({
    cards: out.cards,
    removed: out.removed,
    removedSections: out.removedSections,
    subject: out.subject,
    version: out.version,
    ticks,
  })
}
