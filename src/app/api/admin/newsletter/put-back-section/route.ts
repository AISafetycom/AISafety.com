/*
  POST /api/admin/newsletter/put-back-section
       body { campaign, group, message?, from? }

  Brings a section taken out of a pipeline draft (remove-section/route.ts)
  back where it was, from the copy stored on the Blob store: its heading,
  Pen's notes and its cards, its manifest group and its plain text. It
  leaves the manifest's `removedSections` list, the text is rebuilt and the
  content marker re-stamped so the draft still verifies. Then each card's
  listing gets its Newsletter tick in Airtable again (Events/Training;
  Funding has none). Cards removed from the section one by one before stay
  out, with their own Put back. The same edit locks as every card edit
  apply. `from` says which button was pressed ('undo' = Undo in the Removed
  line, 'list' = Put back in the list), for the count on /admin/analytics.
  Approvers only (canSendNewsletter) — it edits the email but sends nothing.
  → { cards, removed, removedSections, ticks: { changed, failed } }
    409 with { problems } when the draft fails verification, 400 for a bad
    body or a section that can't be put back, 502 when its copy can't be
    read, 403 when not posted from the admin page itself.
*/

import { NextRequest } from 'next/server'
import { canSendNewsletter } from '@/lib/admin/auth'
import { isSameOriginRequest } from '@/lib/admin/origin'
import {
  DraftProblemError,
  isNewsletterConfigured,
  PutBackError,
  putBackDraftSection,
} from '@/lib/admin/newsletter'
import { countCardEdit } from '@/lib/admin/newsletter-edit-counts'
import { retickNewsletter } from '@/lib/admin/newsletter-listing'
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
  const { campaign, group, message, from } = (body ?? {}) as Record<
    string,
    unknown
  >
  const campaignId = String(campaign ?? '')
  const valid =
    /^\d+$/.test(campaignId) &&
    typeof group === 'string' &&
    /^g\d+$/.test(group) &&
    (message === undefined ||
      (typeof message === 'string' && /^\d+$/.test(message))) &&
    (from === undefined || from === 'undo' || from === 'list')
  if (!valid) {
    return json(
      {
        error:
          'body must be { campaign: id, group: gN, message?: id, from?: "undo" | "list" }',
      },
      400
    )
  }
  let back: Awaited<ReturnType<typeof putBackDraftSection>>
  try {
    back = await putBackDraftSection(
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
    if (err instanceof PutBackError) return json({ error: err.detail }, 400)
    if (err instanceof RemovalCopyError) return json({ error: err.detail }, 502)
    const detail = err instanceof Error ? err.message : String(err)
    console.error(
      `[newsletter] put back section ${campaignId} failed: ${detail}`
    )
    return json(
      {
        error:
          'Putting the section back failed; details are in the server log.',
      },
      502
    )
  }
  // The section is back in the email now; the ticks and the count come
  // after, one listing at a time.
  const ticks = { changed: 0, failed: [] as string[] }
  for (const key of back.keys) {
    const tick = await retickNewsletter(key)
    if (tick.status === 'ticked') ticks.changed++
    if (tick.status === 'failed') {
      console.error(`[newsletter] retick ${key} failed: ${tick.reason}`)
      ticks.failed.push(tick.reason)
    }
  }
  await countCardEdit(
    from === 'undo' ? 'put-back-section-undo' : 'put-back-section'
  )
  return json({
    cards: back.cards,
    removed: back.removed,
    removedSections: back.removedSections,
    subject: back.subject,
    version: back.version,
    ticks,
  })
}
