import { NextRequest, NextResponse } from 'next/server'
import { cleanAttachments, type Attachment } from '@/lib/assistant/attachments'
import {
  checkProjectMatchRateLimit,
  getClientIp,
} from '@/lib/assistant/rate-limit'
import { getFunders } from '@/lib/data/funding'
import { getGrantFinder } from '@/lib/data/past-grants'
import type { FindGrants } from '@/lib/past-grants'
import { PROJECT_LIMIT, type ProjectMatchResponse } from '@/lib/project-match'
import { askProjectMatch } from '@/lib/project-match-claude'

// "Describe your project" on /funding: takes the description, the text of an
// attached document, or both, and answers with the funders that fit. It goes to
// Anthropic and nowhere else: it is never stored, logged, or put in an analytics event (the page says so, and
// so does /privacy).

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

/** Without the past grants the funders can still be put in order, so trouble
 *  at AISafety.fund costs the cards' "Similar grant" lines and no more. */
async function grantFinderOrNone(): Promise<FindGrants> {
  try {
    return await getGrantFinder()
  } catch (err) {
    console.warn(
      `[project-match] no past grants from AISafety.fund: ${err instanceof Error ? err.message : String(err)}`
    )
    return () => []
  }
}

export async function POST(req: NextRequest) {
  let body: { project?: unknown; document?: unknown } | null
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'invalid JSON' }, { status: 400 })
  }
  const project = body?.project
  let document: Attachment | undefined
  try {
    document = cleanAttachments([body?.document])[0]
  } catch {
    return NextResponse.json({ error: 'document too long' }, { status: 400 })
  }
  if (
    typeof project !== 'string' ||
    project.length > PROJECT_LIMIT ||
    !(project.trim() || document)
  ) {
    return NextResponse.json({ error: 'invalid project' }, { status: 400 })
  }

  const limit = await checkProjectMatchRateLimit(getClientIp(req.headers))
  if (!limit.ok) {
    return NextResponse.json(
      { error: 'rate_limited' },
      {
        status: 429,
        headers: { 'Retry-After': String(limit.retryAfterSeconds) },
      }
    )
  }

  try {
    const [funders, find] = await Promise.all([
      getFunders(),
      grantFinderOrNone(),
    ])
    const matches = await askProjectMatch(
      project.trim(),
      document,
      funders,
      find,
      req.signal
    )
    return NextResponse.json({ matches } satisfies ProjectMatchResponse)
  } catch (err) {
    // The visitor cleared the box or left the page: nobody is waiting.
    if (req.signal.aborted) return new NextResponse(null, { status: 499 })
    console.error(
      `[project-match] failed: ${err instanceof Error ? err.message : String(err)}`
    )
    return NextResponse.json({ error: 'failed' }, { status: 502 })
  }
}
