/*
  The chatbot key check – the rules, with nothing that talks to the network.

  Every 10 minutes a cron (/api/admin/chatbot/key-check) sends Anthropic the
  smallest request the chatbot's key can make, on the chatbot's model. When
  Anthropic refuses it, the chatbot is refusing visitors too, so the owner is
  emailed. This file decides what a refusal means and when it is worth an
  email:

  - two refused checks in a row, so one blip never emails anyone;
  - once per outage, and once more only if the cause changes to one the
    owner hasn't been told about (a rate limit that turns into a spending
    limit needs a different fix);
  - never for trouble on Anthropic's own side (an outage, an overload, no
    answer at all): there is nothing for the owner to do, and a refusal the
    owner can fix is still counted when the two alternate.

  The check proves the key and the account behind it are accepted. It doesn't
  run the chatbot's prompt or tools, so it can't see a bug in those.
*/

/** A refused check, reduced to the parts the rules read. */
export interface KeyCheckFailure {
  /** HTTP status; null when no response arrived (network trouble, a
   *  timeout) or the check never reached Anthropic. */
  status: number | null
  /** Anthropic's `error.type`, such as "invalid_request_error". */
  type: string | null
  /** Anthropic's `error.details.error_code`, on the errors that carry one. */
  code: string | null
  /** What came back, in words, for the email. The rules never read it:
   *  Anthropic's messages are written for people and can change. */
  message: string
}

export type KeyCheckResult = { ok: true } | ({ ok: false } & KeyCheckFailure)

/** What a refusal means for the owner. */
export type KeyProblem =
  /** A 400 for a request that is known to be valid: what Anthropic answers
   *  once the account reaches a spending limit set in the Console (its docs
   *  say so), and the likeliest answer to an empty credit balance. */
  | 'limit'
  /** A 402: billing or payment details. */
  | 'billing'
  /** A 429 marked `enforced_spend_limit_reached`: the monthly cap Anthropic
   *  sets for the account's usage tier. */
  | 'tier-cap'
  /** Any other 429: more per minute than the account is allowed. */
  | 'rate-limit'
  /** A 401 or 403: the key is gone, expired or not allowed. */
  | 'key'
  /** A 404: the chatbot's model isn't available to the account. */
  | 'model'
  /** Anthropic's own trouble: a 5xx, an overload, a timeout, no answer. */
  | 'anthropic'
  /** A refusal none of the above explains. */
  | 'other'

/** Refused checks in a row before the owner is emailed. */
export const ALERT_AFTER = 2

export function classify(f: KeyCheckFailure): KeyProblem {
  if (f.code === 'enforced_spend_limit_reached') return 'tier-cap'
  switch (f.type) {
    case 'authentication_error':
    case 'permission_error':
      return 'key'
    case 'billing_error':
      return 'billing'
    case 'not_found_error':
      return 'model'
    case 'rate_limit_error':
      return 'rate-limit'
    case 'overloaded_error':
    case 'api_error':
    case 'timeout_error':
      return 'anthropic'
  }
  // No type Anthropic documents for these (or none at all): go by status.
  if (f.status === null || f.status >= 500 || f.status === 408)
    return 'anthropic'
  if (f.status === 401 || f.status === 403) return 'key'
  if (f.status === 402) return 'billing'
  if (f.status === 404) return 'model'
  if (f.status === 429) return 'rate-limit'
  if (f.status === 400) return 'limit'
  return 'other'
}

/** The problems the owner can do something about. */
export type OwnerProblem = Exclude<KeyProblem, 'anthropic'>

export function ownerCanFix(problem: KeyProblem): problem is OwnerProblem {
  return problem !== 'anthropic'
}

/** What the SDK's error carries, as plain fields, so this file needs no
 *  import from it. `error` is the JSON body of Anthropic's response:
 *  `{ type: 'error', error: { type, message, details? }, request_id }`. */
export interface ApiErrorLike {
  status?: number | null
  type?: string | null
  error?: unknown
  message: string
}

function field(of: unknown, key: string): unknown {
  return of && typeof of === 'object'
    ? (of as Record<string, unknown>)[key]
    : undefined
}

export function describeFailure(err: ApiErrorLike): KeyCheckFailure {
  const inner = field(err.error, 'error')
  const said = field(inner, 'message')
  const code = field(field(inner, 'details'), 'error_code')
  const type = err.type ?? field(inner, 'type')
  return {
    status: typeof err.status === 'number' ? err.status : null,
    type: typeof type === 'string' ? type : null,
    code: typeof code === 'string' ? code : null,
    // The SDK's own message is the status followed by the whole body as
    // JSON; Anthropic's sentence reads better in an email.
    message: typeof said === 'string' && said ? said : err.message,
  }
}

/** What is remembered between checks while they are being refused; nothing
 *  is kept while they pass. */
export interface KeyCheckState {
  /** When this unbroken run of refused checks began (ISO). */
  since: string
  /** Refused checks in the run that the owner could fix. */
  fails: number
  /** The latest of them. */
  problem: OwnerProblem
  message: string
  /** The problems the owner has been emailed about in this run. */
  told: OwnerProblem[]
}

const OWNER_PROBLEMS: readonly OwnerProblem[] = [
  'limit',
  'billing',
  'tier-cap',
  'rate-limit',
  'key',
  'model',
  'other',
]

function isOwnerProblem(v: unknown): v is OwnerProblem {
  return OWNER_PROBLEMS.includes(v as OwnerProblem)
}

/** The stored state, or null when the value isn't one (the caller logs
 *  that; a state that can't be read starts the count again). */
export function parseState(v: unknown): KeyCheckState | null {
  const since = field(v, 'since')
  const fails = field(v, 'fails')
  const problem = field(v, 'problem')
  const message = field(v, 'message')
  const told = field(v, 'told')
  if (
    typeof since !== 'string' ||
    Number.isNaN(Date.parse(since)) ||
    typeof fails !== 'number' ||
    !Number.isInteger(fails) ||
    fails < 1 ||
    !isOwnerProblem(problem) ||
    typeof message !== 'string' ||
    !Array.isArray(told) ||
    !told.every(isOwnerProblem)
  )
    return null
  return { since, fails, problem, message, told }
}

export interface KeyCheckStep {
  /** What to remember for the next check; null once a check passes. */
  state: KeyCheckState | null
  /** Email the owner about `state.problem` now. The caller records the
   *  email with `markTold` only once it has really gone out, so a send that
   *  fails is tried again at the next check. */
  alert: boolean
}

export function step(
  prev: KeyCheckState | null,
  result: KeyCheckResult,
  now: Date
): KeyCheckStep {
  if (result.ok) return { state: null, alert: false }
  const problem = classify(result)
  // Anthropic's own trouble neither counts toward an email nor ends the
  // run: a spending limit met during an overload still alerts.
  if (!ownerCanFix(problem)) return { state: prev, alert: false }
  const state: KeyCheckState = {
    since: prev?.since ?? now.toISOString(),
    fails: (prev?.fails ?? 0) + 1,
    problem,
    message: result.message,
    told: prev?.told ?? [],
  }
  return {
    state,
    alert: state.fails >= ALERT_AFTER && !state.told.includes(problem),
  }
}

export function markTold(state: KeyCheckState): KeyCheckState {
  return state.told.includes(state.problem)
    ? state
    : { ...state, told: [...state.told, state.problem] }
}
