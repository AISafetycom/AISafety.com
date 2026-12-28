/*
  GET /api/admin/server-watch — a Vercel cron every 10 minutes (vercel.json)
  that emails the owner when the Fable server has stopped checking in. The
  rules are in src/lib/admin/server-watch.ts; the check-ins arrive at
  ./check-in.

  Like every admin cron route, it refuses every request unless CRON_SECRET
  is set and matches (`cronAuthorized`); to try it on a laptop, set
  CRON_SECRET in .env.local and send the same Bearer header. Outside
  production a run is a dry run: it answers with the email it would send,
  emails nobody, and keeps its count in memory.
*/

import { NextRequest, NextResponse } from 'next/server'
import { cronAuthorized } from '@/lib/admin/auth'
import { sendAdminMail, serverSilentMail } from '@/lib/admin/mail'
import { silenceRef, step } from '@/lib/admin/server-watch'
import {
  isLiveSite,
  serverWatchStore,
  type ServerWatchStore,
} from '@/lib/admin/server-watch-store'
import { ROOT_ADMINS } from '@/lib/admin/users'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function GET(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET
  if (!cronAuthorized(req.headers.get('authorization'), cronSecret)) {
    if (!cronSecret)
      console.error('[server-watch] CRON_SECRET is not set; not running')
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const dry = !isLiveSite()
  let store: ServerWatchStore | null = null
  let locked = false
  try {
    store = serverWatchStore()
    locked = await store.lock()
    if (!locked)
      return NextResponse.json({ skipped: 'another run is in progress' })

    const now = new Date()
    const [seen, prev] = await Promise.all([store.seen(), store.silence()])
    const { state, alert } = step(prev, seen, now)

    if (state)
      console.warn(
        `[server-watch] the server is silent since ${state.seen} (check ${state.checks})`
      )
    else if (prev)
      console.log(
        `[server-watch] the server is back, silent since ${prev.seen}`
      )

    let next = state
    let emailed = false
    let wouldEmail: { subject: string; text: string } | undefined
    if (alert && state) {
      const mail = serverSilentMail({
        seen: state.seen,
        now: now.toISOString(),
        again: state.told !== null,
        ref: silenceRef(state.seen),
      })
      if (dry) {
        wouldEmail = { subject: mail.subject, text: mail.text }
        next = { ...state, told: now.toISOString() }
      } else {
        // "digest" mail can only ever reach the owner's own address; the
        // mail script enforces it.
        const sent = await Promise.all(
          ROOT_ADMINS.map(owner => sendAdminMail('digest', owner.email, mail))
        )
        emailed = sent.some(Boolean)
        if (emailed) next = { ...state, told: now.toISOString() }
        else
          console.error(
            `[server-watch] "${mail.subject}" did not go out; the next run tries again`
          )
      }
    }
    if (next || prev) await store.setSilence(next)
    // Last, so a run that failed on the way doesn't count as one.
    await store.setRan(now.toISOString())

    return NextResponse.json({
      ok: !state,
      dry,
      seen,
      checks: next?.checks ?? 0,
      emailed,
      ...(wouldEmail ? { wouldEmail } : {}),
    })
  } catch (err) {
    // Upstash couldn't be read or written. Nobody is emailed about the
    // server on a guess; a watch that keeps failing here is noticed by the
    // server, which reads when it last ran.
    const message = err instanceof Error ? err.message : String(err)
    console.error(`[server-watch] run failed: ${message}`)
    return NextResponse.json(
      { error: 'The check run failed; details are in the server log.' },
      { status: 500 }
    )
  } finally {
    if (store && locked) {
      try {
        await store.unlock()
      } catch (err) {
        // The lock expires by itself well before the next run.
        console.warn('[server-watch] could not release the lock:', err)
      }
    }
  }
}
