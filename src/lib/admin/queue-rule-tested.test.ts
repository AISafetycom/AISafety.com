import { describe, expect, it } from 'vitest'
import { RULE_CHAT_BY } from './queue-rule-edits'
import { seesRule, withoutHeldRules } from './queue-rule-held'
import { ruleTestingOf } from './queue-rule-tested'

const open = { type: 'Rule', status: 'Pending' }
const edits = [
  { file: '~/Comb/description-rules.md', find: 'a', replace: 'a\nb' },
]
const test = (...outcomes: string[]) => ({
  checked: 50,
  results: outcomes.map((outcome, i) => ({ row: `rec${i}`, outcome })),
})
const rule = (over: Record<string, unknown> = {}) => ({ edits, ...over })
const waiting = { from: 'recA', ready: null }
const popped = { from: 'recA', ready: '2026-12-24T06:25:11Z' }

describe('ruleTestingOf', () => {
  it('keeps a new rule off the page until its test is in', () => {
    expect(ruleTestingOf(open, rule({ instant: waiting }))).toBe('hidden')
    expect(ruleTestingOf(open, rule())).toBe('hidden')
  })

  it('never shows one whose test goes against him', () => {
    const replay = test('breaks', 'fixes', 'fixes', 'keeps')
    expect(ruleTestingOf(open, rule({ instant: waiting, replay }))).toBe(
      'hidden'
    )
    // Rewritten by its test: the new wording has yet to be tested.
    const again = rule({ revised: '2026-12-24T06:21:51Z', revisions: 1 })
    expect(ruleTestingOf(open, again)).toBe('hidden')
  })

  it('waits for what the test couldn’t tell to be looked up', () => {
    const replay = test('fixes', 'unclear')
    expect(ruleTestingOf(open, rule({ replay }))).toBe('hidden')
    const lookup = { at: '2026-12-24T06:25:06Z', settled: 0 }
    expect(
      ruleTestingOf(open, rule({ replay: { ...replay, lookup } }))
    ).toBeNull()
  })

  it('lets it out once it passes', () => {
    for (const out of [
      rule({ replay: test('fixes', 'keeps') }),
      rule({ replay: test() }),
      rule({ hand_edit: { at: 'x', by: 'Bryce' }, replay: test('breaks') }),
    ]) {
      expect(ruleTestingOf(open, out)).toBeNull()
    }
  })

  // Bryce, 31 Dec 2026: "I only want to see a rule once it's been tested on
  // past decisions".
  it('shows no kind of rule without a test', () => {
    const lesson = {
      edits: [{ file: '~/Queue/chat-lessons.md', find: 'a', replace: 'b' }],
    }
    for (const untested of [
      lesson,
      rule({ public_policy: true }),
      rule({ untested: { at: 'x', why: 'its test failed 3 times' } }),
      rule({ replay: { checked: 0, results: [] } }),
    ]) {
      expect(ruleTestingOf(open, untested)).toBe('hidden')
      // Nor with a teammate's question on it.
      expect(ruleTestingOf(open, untested, true)).toBe('hidden')
    }
    expect(ruleTestingOf(open, { ...lesson, replay: test('keeps') })).toBeNull()
    // Words just typed on a card stay on that screen while they are tested.
    const typed = rule({ hand_edit: { at: 'x', by: 'Bryce' } })
    expect(ruleTestingOf(open, typed)).toBe('shown')
  })

  it('keeps one that is on somebody’s screen there while it is tested', () => {
    const replay = test('breaks')
    expect(ruleTestingOf(open, rule({ instant: popped, replay }))).toBe('shown')
    const byChat = { revised: '2026-12-24T07:00:00Z' }
    expect(ruleTestingOf(open, rule(byChat))).toBe('shown')
    const narrowed = { ...byChat, revisions: 1, on_screen: true }
    expect(ruleTestingOf(open, rule(narrowed))).toBe('shown')
  })

  it('leaves alone what is decided, not a rule, or waiting for Bryce', () => {
    const replay = test('breaks')
    expect(
      ruleTestingOf({ type: 'Rule', status: 'Applied' }, rule({ replay }))
    ).toBeNull()
    expect(ruleTestingOf({ type: 'Add', status: 'Pending' }, {})).toBeNull()
    expect(ruleTestingOf(open, rule({ replay }), true)).toBeNull()
    expect(ruleTestingOf(open, null)).toBeNull()
  })
})

describe('who sees a rule still being tested', () => {
  const ROB = 'rob@aisafety.com'
  const hidden = { type: 'Rule', ruleTesting: 'hidden' as const }
  const robs = { ...hidden, [RULE_CHAT_BY]: ROB }
  const shown = { type: 'Rule', ruleTesting: 'shown' as const }

  it('nobody but the teammate whose chat proposed it', () => {
    expect(seesRule(hidden, 'bryce@aisafety.com')).toBe(false)
    expect(seesRule(robs, 'bryce@aisafety.com')).toBe(false)
    expect(seesRule(robs, ROB)).toBe(true)
    expect(withoutHeldRules([hidden, shown], ROB)).toEqual([shown])
  })
})
