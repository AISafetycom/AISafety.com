/*
  GET /api/admin/newsletter/live?draft=<id>&m=<message id>&have=<version>
                                 [&seen=<version>]

  Has this draft been edited since the page's copy of it (`have`)? A page
  with the draft's preview open asks every few seconds, so a change made on
  someone else's computer shows by itself (24 Dec 2026). Answered from the
  note each edit leaves in Upstash (newsletter-live.ts); ActiveCampaign is
  read only when that note is a version the page hasn't got.

  `seen` = the noted version the page last read the draft for. A draft
  rewritten outside the page (Pen's builder) no longer matches its note, and
  without this every question after that would read ActiveCampaign again.

  Approvers and view-only reviewers (canViewNewsletter). Changes nothing.
  → { changed: false }
    { changed: true, noted, content } with the cards, what was taken out,
      the subject, the preview line and the version as they are now
*/

import { NextRequest } from 'next/server'
import { canViewNewsletter } from '@/lib/admin/auth'
import {
  draftContent,
  DraftProblemError,
  isNewsletterConfigured,
} from '@/lib/admin/newsletter'
import { notedDraftVersion } from '@/lib/admin/newsletter-live'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const ID_RE = /^\d+$/
const VERSION_RE = /^[0-9a-f]{16}$/

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
  })
}

export async function GET(req: NextRequest) {
  if (!(await canViewNewsletter())) return json({ error: 'unauthorized' }, 401)
  if (!isNewsletterConfigured())
    return json({ error: 'ActiveCampaign is not configured' }, 503)
  const q = req.nextUrl.searchParams
  const draft = q.get('draft') ?? ''
  const message = q.get('m') ?? ''
  const have = q.get('have') ?? ''
  const seen = q.get('seen')
  if (
    !ID_RE.test(draft) ||
    !ID_RE.test(message) ||
    !VERSION_RE.test(have) ||
    (seen !== null && !VERSION_RE.test(seen))
  )
    return json({ error: 'draft and m must be ids, have a version' }, 400)
  try {
    const noted = await notedDraftVersion(draft)
    if (!noted || noted === have || noted === seen)
      return json({ changed: false })
    const content = await draftContent(message)
    if (!content) return json({ error: 'not a pipeline draft' }, 404)
    return json({ changed: true, noted, content })
  } catch (err) {
    if (err instanceof DraftProblemError)
      return json({ error: err.message, problems: err.problems }, 409)
    const detail = err instanceof Error ? err.message : String(err)
    console.error(`[newsletter] live read of draft ${draft} failed: ${detail}`)
    return json(
      { error: 'Reading the draft failed; details are in the server log.' },
      502
    )
  }
}
