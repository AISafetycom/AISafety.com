import { describe, expect, it } from 'vitest'
import {
  ALERT_AFTER,
  classify,
  describeFailure,
  markTold,
  ownerCanFix,
  parseState,
  step,
  type KeyCheckFailure,
  type KeyCheckResult,
  type KeyCheckState,
} from './key-check'

function failure(over: Partial<KeyCheckFailure> = {}): KeyCheckFailure {
  return { status: 400, type: null, code: null, message: 'refused', ...over }
}

type Refused = Extract<KeyCheckResult, { ok: false }>

function refused(over: Partial<KeyCheckFailure> = {}): Refused {
  return { ok: false, ...failure(over) }
}

// The answers Anthropic's docs give for each situation (API errors and Rate
// limits pages, December 2026).
const SPEND_LIMIT = refused({
  status: 400,
  type: 'invalid_request_error',
  message:
    'You have reached your specified API usage limits. You will regain access on 2027-01-01 at 00:00 UTC.',
})
const TIER_CAP = refused({
  status: 429,
  type: 'rate_limit_error',
  code: 'enforced_spend_limit_reached',
})
const RATE_LIMIT = refused({ status: 429, type: 'rate_limit_error' })
const OVERLOADED = refused({ status: 529, type: 'overloaded_error' })
const NO_ANSWER = refused({ status: null, message: 'Connection error.' })

const T0 = new Date('2026-12-08T10:00:00.000Z')
const T1 = new Date('2026-12-08T10:10:00.000Z')
const T2 = new Date('2026-12-08T10:20:00.000Z')

/** Run checks one after another, recording each email as sent. */
function run(results: KeyCheckResult[], sent = true) {
  let state: KeyCheckState | null = null
  const alerts: (string | null)[] = []
  results.forEach((result, i) => {
    const out = step(state, result, new Date(T0.getTime() + i * 600_000))
    alerts.push(out.alert && out.state ? out.state.problem : null)
    state = out.alert && out.state && sent ? markTold(out.state) : out.state
  })
  return { alerts, state: state as KeyCheckState | null }
}

describe('classify', () => {
  it('reads a spending limit, the tier cap, and a rate limit apart', () => {
    expect(classify(SPEND_LIMIT)).toBe('limit')
    expect(classify(TIER_CAP)).toBe('tier-cap')
    expect(classify(RATE_LIMIT)).toBe('rate-limit')
    // A ramp limit is still a rate limit.
    expect(
      classify(
        failure({
          status: 429,
          type: 'rate_limit_error',
          code: 'ramp_limit_exceeded',
        })
      )
    ).toBe('rate-limit')
  })

  it('reads a dead or disallowed key, billing, and a missing model', () => {
    expect(
      classify(failure({ status: 401, type: 'authentication_error' }))
    ).toBe('key')
    expect(classify(failure({ status: 403, type: 'permission_error' }))).toBe(
      'key'
    )
    expect(classify(failure({ status: 402, type: 'billing_error' }))).toBe(
      'billing'
    )
    expect(classify(failure({ status: 404, type: 'not_found_error' }))).toBe(
      'model'
    )
  })

  it("puts Anthropic's own trouble in one group", () => {
    expect(classify(OVERLOADED)).toBe('anthropic')
    expect(classify(failure({ status: 500, type: 'api_error' }))).toBe(
      'anthropic'
    )
    expect(classify(failure({ status: 504, type: 'timeout_error' }))).toBe(
      'anthropic'
    )
    expect(classify(NO_ANSWER)).toBe('anthropic')
  })

  it('goes by the status when the body named no type', () => {
    expect(classify(failure({ status: 401 }))).toBe('key')
    expect(classify(failure({ status: 403 }))).toBe('key')
    expect(classify(failure({ status: 402 }))).toBe('billing')
    expect(classify(failure({ status: 404 }))).toBe('model')
    expect(classify(failure({ status: 429 }))).toBe('rate-limit')
    expect(classify(failure({ status: 400 }))).toBe('limit')
    expect(classify(failure({ status: 502 }))).toBe('anthropic')
    expect(classify(failure({ status: 413 }))).toBe('other')
  })

  it('never reads the message', () => {
    expect(
      classify(
        failure({
          status: 529,
          type: 'overloaded_error',
          message: 'You have reached your specified API usage limits',
        })
      )
    ).toBe('anthropic')
  })

  it('counts everything but Anthropic’s own trouble as the owner’s to fix', () => {
    expect(ownerCanFix('anthropic')).toBe(false)
    for (const p of [
      'limit',
      'billing',
      'tier-cap',
      'rate-limit',
      'key',
      'model',
      'other',
    ] as const)
      expect(ownerCanFix(p)).toBe(true)
  })
})

describe('describeFailure', () => {
  it('pulls Anthropic’s sentence, type and code out of the response body', () => {
    expect(
      describeFailure({
        status: 429,
        type: 'rate_limit_error',
        message: '429 {"type":"error","error":{}}',
        error: {
          type: 'error',
          error: {
            type: 'rate_limit_error',
            message: 'You have reached your API usage limits.',
            details: { error_code: 'enforced_spend_limit_reached' },
          },
          request_id: 'req_1',
        },
      })
    ).toEqual({
      status: 429,
      type: 'rate_limit_error',
      code: 'enforced_spend_limit_reached',
      message: 'You have reached your API usage limits.',
    })
  })

  it('takes the type from the body when the SDK set none', () => {
    expect(
      describeFailure({
        status: 400,
        type: null,
        message: '400 …',
        error: { error: { type: 'invalid_request_error', message: 'No.' } },
      })
    ).toEqual({
      status: 400,
      type: 'invalid_request_error',
      code: null,
      message: 'No.',
    })
  })

  it('copes with no response at all and with a body that is not JSON', () => {
    expect(describeFailure({ message: 'Connection error.' })).toEqual({
      status: null,
      type: null,
      code: null,
      message: 'Connection error.',
    })
    expect(
      describeFailure({
        status: 502,
        message: '502 Bad Gateway',
        error: '<html>',
      })
    ).toEqual({
      status: 502,
      type: null,
      code: null,
      message: '502 Bad Gateway',
    })
  })
})

describe('step', () => {
  it('keeps nothing while checks pass', () => {
    expect(step(null, { ok: true }, T0)).toEqual({ state: null, alert: false })
  })

  it('stays quiet on one refused check and emails on the second in a row', () => {
    expect(ALERT_AFTER).toBe(2)
    const first = step(null, SPEND_LIMIT, T0)
    expect(first.alert).toBe(false)
    expect(first.state).toEqual({
      since: T0.toISOString(),
      fails: 1,
      problem: 'limit',
      message:
        'You have reached your specified API usage limits. You will regain access on 2027-01-01 at 00:00 UTC.',
      told: [],
    })
    const second = step(first.state, SPEND_LIMIT, T1)
    expect(second.alert).toBe(true)
    expect(second.state).toMatchObject({
      since: T0.toISOString(),
      fails: 2,
      problem: 'limit',
    })
  })

  it('forgets a refused check as soon as one passes', () => {
    const { alerts, state } = run([SPEND_LIMIT, { ok: true }, SPEND_LIMIT])
    expect(alerts).toEqual([null, null, null])
    expect(state).toMatchObject({ fails: 1 })
  })

  it('emails once per outage, however long it lasts', () => {
    const { alerts } = run([
      SPEND_LIMIT,
      SPEND_LIMIT,
      SPEND_LIMIT,
      SPEND_LIMIT,
      SPEND_LIMIT,
    ])
    expect(alerts).toEqual([null, 'limit', null, null, null])
  })

  it('emails again for the next outage after a check has passed', () => {
    const { alerts } = run([
      SPEND_LIMIT,
      SPEND_LIMIT,
      { ok: true },
      SPEND_LIMIT,
      SPEND_LIMIT,
    ])
    expect(alerts).toEqual([null, 'limit', null, null, 'limit'])
  })

  it('asks again at the next check while the email has not gone out', () => {
    const { alerts } = run([SPEND_LIMIT, SPEND_LIMIT, SPEND_LIMIT], false)
    expect(alerts).toEqual([null, 'limit', 'limit'])
  })

  it('emails once more when the cause changes to one not yet reported', () => {
    const { alerts, state } = run([
      RATE_LIMIT,
      RATE_LIMIT,
      SPEND_LIMIT,
      RATE_LIMIT,
      SPEND_LIMIT,
    ])
    expect(alerts).toEqual([null, 'rate-limit', 'limit', null, null])
    expect(state?.told).toEqual(['rate-limit', 'limit'])
    expect(state?.since).toBe(T0.toISOString())
  })

  it('never emails about Anthropic’s own trouble', () => {
    const { alerts, state } = run([
      OVERLOADED,
      NO_ANSWER,
      OVERLOADED,
      OVERLOADED,
    ])
    expect(alerts).toEqual([null, null, null, null])
    expect(state).toBeNull()
  })

  it('still counts a spending limit met during an overload', () => {
    const { alerts, state } = run([SPEND_LIMIT, OVERLOADED, SPEND_LIMIT])
    expect(alerts).toEqual([null, null, 'limit'])
    // The overload neither counted nor reset the run.
    expect(state).toMatchObject({ since: T0.toISOString(), fails: 2 })
    expect(step(state, OVERLOADED, T2)).toEqual({ state, alert: false })
  })
})

describe('markTold', () => {
  it('records the problem once', () => {
    const s: KeyCheckState = {
      since: T0.toISOString(),
      fails: 2,
      problem: 'key',
      message: 'invalid x-api-key',
      told: [],
    }
    const once = markTold(s)
    expect(once.told).toEqual(['key'])
    expect(markTold(once)).toBe(once)
    expect(s.told).toEqual([])
  })
})

describe('parseState', () => {
  const good: KeyCheckState = {
    since: T0.toISOString(),
    fails: 3,
    problem: 'tier-cap',
    message: 'cap',
    told: ['tier-cap'],
  }

  it('accepts what the check writes', () => {
    expect(parseState(good)).toEqual(good)
    expect(parseState(JSON.parse(JSON.stringify(good)))).toEqual(good)
  })

  it('turns down anything else', () => {
    expect(parseState(null)).toBeNull()
    expect(parseState('2026-12-08')).toBeNull()
    expect(parseState({ ...good, since: 'yesterday' })).toBeNull()
    expect(parseState({ ...good, fails: 0 })).toBeNull()
    expect(parseState({ ...good, fails: '3' })).toBeNull()
    expect(parseState({ ...good, problem: 'anthropic' })).toBeNull()
    expect(parseState({ ...good, problem: 'weather' })).toBeNull()
    expect(parseState({ ...good, told: ['weather'] })).toBeNull()
    expect(parseState({ ...good, told: 'tier-cap' })).toBeNull()
    expect(parseState({ ...good, message: undefined })).toBeNull()
  })
})
