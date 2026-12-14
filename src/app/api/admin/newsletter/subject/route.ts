/*
  POST /api/admin/newsletter/subject
       body { campaign, subject, message? }

  Rewrites the subject of a pipeline draft in ActiveCampaign (10 Dec 2026,
  Rob: "we should be able to edit the subject line, and Pen should learn
  from our edits"), or with `subject: null` takes that edit out again, so
  the subject is the one the email's cards make. Only for an issue whose
  subject is its highlights line (src/lib/admin/newsletter-subject.ts): the
  edit is noted in the email's subject marker, so the send checks hold the
  draft to it, a rebuild keeps it unless Pen changed its picks since
  (~/Newsletter render.py merge_subject), and learn.py shows Pen both lines
  after the send. Plain text, not empty, at most MAX_SUBJECT characters.
  `message` (the id the page listed) lets the draft's message be read
  alongside the checks.
  Approvers only (canSendNewsletter) — it edits the draft but sends nothing.
  → { subject, subjectEdit: { edited, automatic } }
    409 with { problems } when the draft fails verification (or sits on a
    real list, 6/7/8/9, and this isn't production), 400 for a bad body or
    an email whose subject can't be edited, 403 when not posted from the
    admin page itself.
*/

import { NextRequest } from 'next/server'
import { canSendNewsletter } from '@/lib/admin/auth'
import { isSameOriginRequest } from '@/lib/admin/origin'
import {
  DraftProblemError,
  editDraftSubject,
  FieldError,
  isNewsletterConfigured,
} from '@/lib/admin/newsletter'
import { MAX_SUBJECT } from '@/lib/admin/newsletter-subject'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** What a body may carry before the subject's own rules read it. */
const MAX_BODY_LENGTH = 1000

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
  const { campaign, subject, message } = (body ?? {}) as Record<string, unknown>
  const campaignId = String(campaign ?? '')
  const valid =
    /^\d+$/.test(campaignId) &&
    (subject === null ||
      (typeof subject === 'string' && subject.length <= MAX_BODY_LENGTH)) &&
    (message === undefined ||
      (typeof message === 'string' && /^\d+$/.test(message)))
  if (!valid) {
    return json(
      {
        error: `body must be { campaign: id, subject: text (1–${MAX_SUBJECT} characters) or null, message?: id }`,
      },
      400
    )
  }
  try {
    return json(
      await editDraftSubject(
        campaignId,
        subject as string | null,
        message as string | undefined
      )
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
    console.error(`[newsletter] subject edit ${campaignId} failed: ${detail}`)
    return json(
      { error: 'Saving the subject failed; details are in the server log.' },
      502
    )
  }
}
