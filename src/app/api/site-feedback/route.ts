import { NextRequest, after } from 'next/server'
import { airtableFields, ownerMail, parseSubmission } from '@/lib/site-feedback'
import {
  createRow,
  emailTeam,
  hourlyLimit,
  writesEnabled,
} from '@/lib/site-form'

// The site's own correction, feedback and contact form (FeedbackPopover)
// posts here. A submission becomes a row in the same Airtable table the
// Airtable forms filled (Site corrections, Site feedback or Contact), so the
// Queue picks corrections up as before, and an email to the team.

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const FORM = 'site-feedback'

// A person sends one or two; a script sending more fills the table.
const withinLimit = hourlyLimit(FORM, 5)

export async function POST(req: NextRequest) {
  let body: unknown
  try {
    body = await req.json()
  } catch {
    return new Response('invalid JSON', { status: 400 })
  }

  // Honeypot filled in → almost certainly a bot. Pretend success so it
  // doesn't learn to adapt; nothing is stored or emailed.
  if (
    body &&
    typeof body === 'object' &&
    typeof (body as Record<string, unknown>).website === 'string' &&
    ((body as Record<string, unknown>).website as string).trim()
  ) {
    return new Response(null, { status: 204 })
  }

  const parsed = parseSubmission(body)
  if (!parsed.ok) {
    return new Response(parsed.error, { status: 400 })
  }
  const submission = parsed.submission

  if (!(await withinLimit(req.headers))) {
    return new Response('rate limited', { status: 429 })
  }

  const { table, fields } = airtableFields(submission)

  if (!writesEnabled()) {
    console.log(`[${FORM}] not the live site; would save to ${table}:`, fields)
    return new Response(null, { status: 204 })
  }

  // Await the write: the visitor needs to know it was saved before the form
  // says thanks.
  const saved = await createRow(FORM, table, fields)
  if (!saved.ok) return saved.response

  // The email isn't something the visitor waits for.
  after(() =>
    emailTeam(FORM, ownerMail(submission, saved.recordUrl), saved.recordUrl)
  )

  return new Response(null, { status: 204 })
}
