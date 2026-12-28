import { generateKeyPairSync, sign } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import {
  checkCheckIn,
  parseSilence,
  signedText,
  silenceRef,
  step,
  type Silence,
} from './server-watch'

const pair = generateKeyPairSync('ed25519')
const PUBLIC = pair.publicKey
  .export({ format: 'der', type: 'spki' })
  .toString('base64')
const NOW = new Date('2026-12-28T10:00:00Z')
const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000)

function signed(time: string, words = signedText(time)) {
  return {
    at: time,
    sig: sign(null, Buffer.from(words), pair.privateKey).toString('base64'),
  }
}

describe('checkCheckIn', () => {
  it('takes what the server signed just now', () => {
    expect(checkCheckIn(signed('2026-12-28T10:00:03Z'), PUBLIC, NOW)).toEqual({
      ok: true,
    })
    expect(checkCheckIn(signed('2026-12-28T09:51:00Z'), PUBLIC, NOW).ok).toBe(
      true
    )
  })

  it('refuses an old one, another key, other words, and anything else', () => {
    const other = generateKeyPairSync('ed25519')
      .publicKey.export({ format: 'der', type: 'spki' })
      .toString('base64')
    const good = signed('2026-12-28T10:00:00Z')
    for (const [body, key] of [
      [signed('2026-12-28T09:49:00Z'), PUBLIC],
      [signed('2026-12-28T10:11:00Z'), PUBLIC],
      [good, other],
      [{ ...good, at: '2026-12-28T10:00:01Z' }, PUBLIC],
      [signed('2026-12-28T10:00:00Z', 'something else'), PUBLIC],
      [{ ...good, sig: '' }, PUBLIC],
      [{ at: 'soon', sig: good.sig }, PUBLIC],
      [{ at: good.at }, PUBLIC],
      [null, PUBLIC],
      ['x', PUBLIC],
    ] as const)
      expect(checkCheckIn(body, key, NOW).ok).toBe(false)
  })
})

/** Checks every 10 minutes from `from` to `to`; the minutes it emailed. */
function run(
  seen: (minute: number) => string | null,
  from: number,
  to: number,
  mailWorks: (minute: number) => boolean = () => true
) {
  let state: Silence | null = null
  const emails: number[] = []
  for (let m = from; m <= to; m += 10) {
    const s = step(state, seen(m), at(m))
    state = s.state
    if (s.alert && state && mailWorks(m)) {
      emails.push(m)
      state = { ...state, told: at(m).toISOString() }
    }
  }
  return emails
}

describe('step', () => {
  const last = at(0).toISOString()

  it('emails about an hour after the last check-in, then once a day', () => {
    expect(run(() => last, 5, 60 * 24 * 2 + 120)).toEqual([55, 1495, 2935])
  })

  it('tries again when the email did not go out', () => {
    expect(
      run(
        () => last,
        5,
        200,
        m => m > 80
      )
    ).toEqual([85])
  })

  it('never emails before the first check-in', () => {
    expect(run(() => null, 0, 10_000)).toEqual([])
  })

  it('says nothing while check-ins are late but come', () => {
    // Every 43 minutes: a job watch pass that runs a half-hour fix session.
    expect(
      run(m => at(Math.floor(m / 43) * 43).toISOString(), 0, 5000)
    ).toEqual([])
  })

  it('says nothing after an outage of the site itself', () => {
    // Nothing was kept (and no check ran) from 0 to 300; the next check-in
    // comes 11 minutes after the site is back.
    expect(
      run(m => (m < 311 ? last : at(m - (m % 10)).toISOString()), 300, 600)
    ).toEqual([])
  })

  it('counts a new silence from the start after a check-in', () => {
    const seen = (m: number) => (m < 100 ? last : at(100).toISOString())
    expect(run(seen, 5, 300)).toEqual([55, 155])
  })
})

describe('parseSilence', () => {
  it('takes only what the watch writes', () => {
    const good = { seen: at(0).toISOString(), checks: 2, told: null }
    expect(parseSilence(good)).toEqual(good)
    for (const bad of [
      null,
      'x',
      {},
      { ...good, checks: 0 },
      { ...good, seen: 'x' },
      { ...good, told: 1 },
    ])
      expect(parseSilence(bad)).toBeNull()
  })
})

it('gives every email about one silence the same reference', () => {
  expect(silenceRef('2026-12-28T10:00:03.123Z')).toBe(
    'server-silent-20261228100003'
  )
})
