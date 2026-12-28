/*
  The server watch – the rules, with nothing that talks to the network.

  The Fable server runs the site's bots (Comb, Broom, the newsletters'
  builder and more). Its own job watch emails the owner when a job there
  stops, but a server that is down can't email anyone, and the owner's Mac,
  which watches it too, is often asleep. So the server checks in here every
  10 minutes, and when it goes silent the site emails the owner:

  - after 35 minutes of silence, seen on three checks in a row (they run 10
    minutes apart), so about an hour in all. Three, because after an outage
    of the site itself the first checks can run before the server's next
    check-in;
  - once per silence, then once a day for as long as it lasts. When no email
    would go out during a silence, one says so after it;
  - never before the server has checked in for the first time.

  A check-in is signed with a private key that never leaves the server. The
  site holds only the public half, which is no secret and can do nothing but
  recognize the signature, so there is nothing here to leak or to set on
  Vercel. The key can say one thing: "I'm running".
*/

import { createPublicKey, verify } from 'node:crypto'

/** The public half of the server's check-in key (Ed25519, SPKI DER in
 *  base64). `python3 ~/Server/job_watch.py --make-site-key` on the server
 *  makes a pair and prints this half. Empty: the watch isn't set up. */
export const SERVER_PUBLIC_KEY = ''

/** How far the server's clock may be from the site's. */
export const MAX_CLOCK_GAP_MS = 10 * 60 * 1000
/** Silence shorter than this is nothing: three check-ins can be missed. */
export const SILENT_AFTER_MS = 35 * 60 * 1000
/** Checks in a row that find it silent before the owner is emailed. */
export const ALERT_AFTER = 3
export const REMIND_AFTER_MS = 24 * 60 * 60 * 1000

/** The exact words the server signs. */
export function signedText(at: string): string {
  return `fable-server check-in v1 ${at}`
}

export type CheckIn = { ok: true } | { ok: false; why: string }

/** Is this body a check-in the server signed just now? */
export function checkCheckIn(
  body: unknown,
  publicKey: string,
  now: Date
): CheckIn {
  const { at, sig } = (body && typeof body === 'object' ? body : {}) as {
    at?: unknown
    sig?: unknown
  }
  if (typeof at !== 'string' || typeof sig !== 'string')
    return { ok: false, why: 'at and sig are needed' }
  const sent = Date.parse(at)
  if (Number.isNaN(sent)) return { ok: false, why: 'at is not a time' }
  const key = createPublicKey({
    key: Buffer.from(publicKey, 'base64'),
    format: 'der',
    type: 'spki',
  })
  if (
    !verify(null, Buffer.from(signedText(at)), key, Buffer.from(sig, 'base64'))
  )
    return { ok: false, why: 'the signature is not the server’s' }
  if (Math.abs(now.getTime() - sent) > MAX_CLOCK_GAP_MS)
    return {
      ok: false,
      why: 'the time is more than 10 minutes off the site’s clock',
    }
  return { ok: true }
}

/** What is remembered while the server is silent; nothing while it isn't. */
export interface Silence {
  /** The last check-in (ISO, by the site's clock). */
  seen: string
  /** Checks in a row that found it silent since then. */
  checks: number
  /** When the owner was last emailed about this silence (ISO). */
  told: string | null
}

function isTime(v: unknown): v is string {
  return typeof v === 'string' && !Number.isNaN(Date.parse(v))
}

/** The stored silence, or null when the value isn't one (the caller logs
 *  that, and the count starts again). */
export function parseSilence(v: unknown): Silence | null {
  const { seen, checks, told } = (v && typeof v === 'object' ? v : {}) as {
    seen?: unknown
    checks?: unknown
    told?: unknown
  }
  if (
    !isTime(seen) ||
    typeof checks !== 'number' ||
    !Number.isInteger(checks) ||
    checks < 1 ||
    !(told === null || isTime(told))
  )
    return null
  return { seen, checks, told }
}

/** True for a silence that was worth an email when none went out. */
export function isUntold(s: Silence | null): s is Silence {
  return s !== null && s.checks >= ALERT_AFTER && s.told === null
}

export interface WatchStep {
  /** What to remember for the next check; null when the server isn't silent
   *  and there is nothing left to tell. */
  state: Silence | null
  /** The server is checking in: an email now is about a silence that is over. */
  over: boolean
  /** Email the owner now. The caller sets `told` only once the email has
   *  really gone out, so one that fails is tried again at the next check. */
  alert: boolean
}

export function step(
  prev: Silence | null,
  seen: string | null,
  now: Date
): WatchStep {
  // Never checked in: the watch isn't set up yet.
  if (!seen) return { state: null, over: true, alert: false }
  if (now.getTime() - Date.parse(seen) < SILENT_AFTER_MS)
    return isUntold(prev)
      ? { state: prev, over: true, alert: true }
      : { state: null, over: true, alert: false }
  // A check-in since the last count means this is a new silence.
  const same = prev?.seen === seen ? prev : null
  const state: Silence = {
    seen,
    checks: (same?.checks ?? 0) + 1,
    told: same?.told ?? null,
  }
  return {
    state,
    over: false,
    alert:
      state.checks >= ALERT_AFTER &&
      (!state.told ||
        now.getTime() - Date.parse(state.told) >= REMIND_AFTER_MS),
  }
}

/** The word in every email about one silence. When the server is back it
 *  finds the emails by it and labels them "Already fixed" in Gmail. */
export function silenceRef(seen: string): string {
  return `server-silent-${new Date(seen).toISOString().replace(/\D/g, '').slice(0, 14)}`
}
