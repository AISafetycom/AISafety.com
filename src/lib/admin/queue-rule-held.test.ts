import { describe, expect, it } from 'vitest'
import { RULE_CHAT_BY } from './queue-rule-edits'
import {
  heldRuleOf,
  neededRuleOf,
  seesRule,
  withoutHeldRules,
} from './queue-rule-held'

const RULE = 'recRULE0000000001'
const ITEM = 'recITEM000000000A'
const ROB = 'rob@aisafety.com'

const row = (over: Partial<{ type: string; status: string }> = {}) => ({
  id: RULE,
  type: 'Rule',
  status: 'Pending',
  ...over,
})

const fromChat = (over: Record<string, unknown> = {}) => ({
  kind: 'rule',
  bryce_applies: { why: 'chat', rows: [ITEM], chat: ROB, name: 'Rob' },
  ...over,
})

describe('heldRuleOf', () => {
  it('holds an open rule a teammate’s chat proposed on an item', () => {
    expect(heldRuleOf(row(), fromChat())).toBe(true)
    expect(heldRuleOf(row({ status: 'Revising' }), fromChat())).toBe(true)
  })

  it('lets it out once the Mac has written `instant`', () => {
    const instant = { from: ITEM, ready: null, held: { how: 'quiet' } }
    expect(heldRuleOf(row(), fromChat({ instant }))).toBe(false)
  })

  it('holds nothing decided, and only rules', () => {
    expect(heldRuleOf(row({ status: 'Accepted' }), fromChat())).toBe(false)
    expect(heldRuleOf(row({ status: 'Closed' }), fromChat())).toBe(false)
    expect(heldRuleOf(row({ type: 'Add' }), fromChat())).toBe(false)
  })

  it('holds a rule only when the mark names a teammate’s chat', () => {
    const fromDecision = { bryce_applies: { why: 'rob', rows: [ITEM] } }
    expect(heldRuleOf(row(), fromDecision)).toBe(false)
    expect(heldRuleOf(row(), {})).toBe(false)
    expect(heldRuleOf(row(), null)).toBe(false)
    const owners = new Set([ROB])
    expect(heldRuleOf(row(), fromChat(), owners)).toBe(false)
  })

  it('holds a rule the chat only rewrote never (its mark names itself)', () => {
    const rewrote = fromChat({
      bryce_applies: { why: 'chat', rows: [RULE], chat: ROB },
    })
    expect(heldRuleOf(row(), rewrote)).toBe(false)
    const both = fromChat({
      bryce_applies: { why: 'chat', rows: [RULE, ITEM], chat: ROB },
    })
    expect(heldRuleOf(row(), both)).toBe(true)
    const junk = fromChat({
      bryce_applies: { why: 'chat', rows: ['nope', 7], chat: ROB },
    })
    expect(heldRuleOf(row(), junk)).toBe(false)
  })
})

describe('a rule its item waits on', () => {
  const needed = (over: Record<string, unknown> = {}) =>
    fromChat({
      instant: {
        from: ITEM,
        listing: 'ChinaTalk',
        ready: null,
        held: { how: 'needed', why: 'Its logo can’t be made right yet.' },
        ...over,
      },
    })

  it('is not held, and says what waits on it', () => {
    expect(heldRuleOf(row(), needed())).toBe(false)
    expect(neededRuleOf(needed())).toEqual({
      why: 'Its logo can’t be made right yet.',
      listing: 'ChinaTalk',
    })
    expect(neededRuleOf(needed({ listing: ' ', held: { how: 'needed' } }))) //
      .toEqual({ why: null, listing: null })
  })

  it('no other rule reads as one', () => {
    expect(neededRuleOf(fromChat())).toBeNull()
    expect(neededRuleOf(needed({ held: { how: 'quiet' } }))).toBeNull()
    expect(neededRuleOf(needed({ held: 'needed' }))).toBeNull()
    expect(neededRuleOf(null)).toBeNull()
  })

  it('a question its proposer asks on a held rule lets it out', () => {
    expect(heldRuleOf(row(), fromChat(), new Set(), false)).toBe(true)
    expect(heldRuleOf(row(), fromChat(), new Set(), true)).toBe(false)
  })
})

describe('who sees a held rule', () => {
  const held = { id: RULE, type: 'Rule', ruleHeld: true, [RULE_CHAT_BY]: ROB }
  const open = { id: 'recOPEN0000000001', type: 'Rule' }

  it('only the teammate whose chat proposed it', () => {
    expect(seesRule(held, ROB)).toBe(true)
    expect(seesRule(held, 'ROB@aisafety.com ')).toBe(true)
    expect(seesRule(held, 'bryce@aisafety.com')).toBe(false)
    expect(seesRule(held, null)).toBe(false)
  })

  it('everyone sees everything else', () => {
    expect(seesRule(open, 'bryce@aisafety.com')).toBe(true)
    expect(seesRule({ ...held, ruleHeld: false }, 'x@y.z')).toBe(true)
  })

  it('leaves held rules out of anyone else’s list', () => {
    expect(withoutHeldRules([held, open], 'bryce@aisafety.com')).toEqual([open])
    expect(withoutHeldRules([held, open], ROB)).toEqual([held, open])
  })
})
