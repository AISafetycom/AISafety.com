// A rule is suggested only once its test is over and it goes against none of
// the owner's past decisions (Bryce, 24 Dec 2026, on a rule that had popped
// up as it was written and read "Goes against you 1" while the Mac was
// rewriting it: "If a rule ever goes against me, then it's a bad rule and
// shouldn't be suggested. It should be changed such that it doesn't go
// against me, or just not suggested at all").
//
// And never one without a test (Bryce, 31 Dec 2026, on a pop-up that read
// "Not tested on past decisions.": "I only want to see a rule once it's been
// tested on past decisions"). Until then a lesson for the Queue's chat, the
// public policy's wording and a rule whose test kept failing got past.
//
// The Mac tests every rule on his past decisions, looks up what the test
// couldn't tell, and rewrites or drops one that goes against him
// (~/Queue/replay.py, whose `passed` is the same test as this one). Until
// that is done the page leaves the rule out, for everyone but the teammate
// whose own chat proposed it, and a teammate can't apply it.

/** hidden = not out yet, so not on the page · shown = somebody has it on
 *  their screen (it popped up, or a chat has just rewritten it), so it stays
 *  there while its new wording is tested. */
export type RuleTesting = 'hidden' | 'shown'

/** What the card says where the test's result will be. */
export const RULE_TESTING_NOTE = 'Being tested on past decisions…'
/** The same place on a rule decided before every rule had a test. */
export const RULE_UNTESTED_NOTE = 'Not tested on past decisions.'
/** What the bar says to its proposer while Apply waits. */
export const RULE_TESTING_WAIT = 'Waits for its test on past decisions.'
/** What the site answers an Apply that came too early. */
export const RULE_TESTING_REFUSAL =
  'This rule is still being tested on past decisions. It can be applied once its test is over.'

function isRecord(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === 'object' && !Array.isArray(v)
}

function filled(v: unknown): boolean {
  return typeof v === 'string' && v.trim() !== ''
}

/** How the test came out, or null while it isn't over: not run, run on no
 *  decision at all, or with a "can't tell" still to be looked up (one still
 *  there after that is shown). */
function testResult(replay: unknown): 'passed' | 'against' | null {
  if (!isRecord(replay) || !Number(replay.checked)) return null
  const outcomes = (Array.isArray(replay.results) ? replay.results : []).map(
    r => (isRecord(r) ? r.outcome : null)
  )
  if (outcomes.includes('unclear') && !isRecord(replay.lookup)) return null
  return outcomes.includes('breaks') ? 'against' : 'passed'
}

/** Where an open rule is with its test, or null when it is out: tested, and
 *  never against him. `waits`: a teammate's suggestion or question on it
 *  waits for Bryce, so once tested he sees it whatever the test says. */
export function ruleTestingOf(
  row: { type: string | null; status: string | null },
  proposal: unknown,
  waits = false
): RuleTesting | null {
  if (row.type !== 'Rule' || !isRecord(proposal)) return null
  if (row.status !== 'Pending' && row.status !== 'Revising') return null
  // Words a person typed on the card are never rewritten or dropped, so
  // their test stands as it is.
  const typed = isRecord(proposal.hand_edit)
  const result = testResult(proposal.replay)
  if (result === 'passed' || (result && (typed || waits))) return null
  const popped = isRecord(proposal.instant) && filled(proposal.instant.ready)
  // `revised` with no count of the test's own rewrites: a chat's.
  const byChat = filled(proposal.revised) && !proposal.revisions
  return popped || byChat || typed || proposal.on_screen === true
    ? 'shown'
    : 'hidden'
}
