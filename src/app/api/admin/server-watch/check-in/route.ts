/*
  POST /api/admin/server-watch/check-in — "I'm running", from the Fable
  server's job watch (~/Server/job_watch.py), every 10 minutes.

       { at, sig }  → { ok: true, watched, alarm, unsent }

  `at` is the server's time (ISO) and `sig` its Ed25519 signature over
  signedText(at), in base64. The route keeps one thing: when this arrived.
  It answers with `watched`, when the site last looked at the check-ins (so
  the server notices if this alarm itself has stopped), `alarm`, the
  reference of the emails sent about a silence this check-in ends, so the
  server can label them "Already fixed", and `unsent`, true while an email
  about a silence won't go out, which the server then reports itself.

  No admin session: the signature is the only way in, and it opens nothing
  else. The rules are in src/lib/admin/server-watch.ts. Without a key in the
  code every call answers 503. On a laptop, SERVER_WATCH_PUBLIC_KEY takes a
  test key; the live site ignores it.
*/

import { NextRequest, NextResponse } from 'next/server'
import {
  checkCheckIn,
  isUntold,
  SERVER_PUBLIC_KEY,
  silenceRef,
} from '@/lib/admin/server-watch'
import { isLiveSite, serverWatchStore } from '@/lib/admin/server-watch-store'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const MAX_LENGTH = 500

export async function POST(req: NextRequest) {
  const key =
    (!isLiveSite() && process.env.SERVER_WATCH_PUBLIC_KEY) || SERVER_PUBLIC_KEY
  if (!key)
    return NextResponse.json(
      { error: 'The server watch is not set up on this site.' },
      { status: 503 }
    )
  const raw = await req.text()
  if (raw.length > MAX_LENGTH)
    return NextResponse.json({ error: 'Too long.' }, { status: 413 })
  let body: unknown
  try {
    body = JSON.parse(raw)
  } catch {
    return NextResponse.json({ error: 'Not JSON.' }, { status: 400 })
  }
  const now = new Date()
  const checked = checkCheckIn(body, key, now)
  if (!checked.ok)
    return NextResponse.json({ error: checked.why }, { status: 401 })
  try {
    const store = serverWatchStore()
    // Read before this check-in is written: the watch forgets the silence
    // once it sees the new time.
    const [silence, watched] = await Promise.all([store.silence(), store.ran()])
    await store.setSeen(now.toISOString())
    return NextResponse.json({
      ok: true,
      watched,
      alarm: silence?.told ? silenceRef(silence.seen) : null,
      unsent: isUntold(silence),
    })
  } catch (err) {
    // The server counts this as a check-in that failed and tries again.
    console.error(
      `[server-watch] check-in not kept: ${err instanceof Error ? err.message : String(err)}`
    )
    return NextResponse.json(
      { error: 'The check-in could not be kept.' },
      { status: 500 }
    )
  }
}
