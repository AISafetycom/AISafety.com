import { describe, expect, it } from 'vitest'
import {
  alwaysChecked,
  canTickCheck,
  checkedRefusal,
  checkTicked,
  keptTick,
  modeFor,
  ruleRefuses,
  ruleViewNote,
  tickToKeep,
  type Checkable,
} from './queue-check'
import type { ForBryce } from './queue-suggest'

// "Bryce checks when asked" (the 'choose' grant): on which items a press
// decides, and on which it is a suggestion for Bryce.

const add: Checkable = { type: 'Add', forBryce: null }
const change: Checkable = { type: 'Change', forBryce: null }
const suggested: Checkable = {
  type: 'Change',
  forBryce: { kind: 'suggest', by: 'Rob', at: 'T', did: 'accept' } as ForBryce,
}
const back = (was: 'accept' | null) =>
  ({ kind: 'back', by: 'Rob', at: 'T', suggested: was }) as ForBryce
const rule: Checkable = { type: 'Rule', forBryce: null }

describe('someone who decides, with a check when they ask', () => {
  it('decides a change with their own press, unless it is ticked', () => {
    expect(canTickCheck(change, 'choose')).toBe(true)
    expect(modeFor(change, 'choose')).toBe('edit')
    expect(modeFor(change, 'choose', false)).toBe('edit')
    expect(modeFor(change, 'choose', true)).toBe('suggest')
  })

  it('only suggests on an addition, with nothing to tick', () => {
    // A tick left from when additions had the box counts for nothing.
    for (const ticked of [null, false, true]) {
      expect(modeFor(add, 'choose', ticked)).toBe('suggest')
    }
    expect(canTickCheck(add, 'choose')).toBe(false)
    const sentBack = { ...add, forBryce: back('accept') }
    expect(modeFor(sentBack, 'choose', false)).toBe('suggest')
    expect(canTickCheck(sentBack, 'choose')).toBe(false)
  })

  it('says which items are always checked, and why nothing was decided', () => {
    expect(alwaysChecked(add, 'choose')).toBe(true)
    expect(alwaysChecked(change, 'choose')).toBe(false)
    for (const item of [add, change]) {
      expect(alwaysChecked(item, 'suggest')).toBe(true)
      for (const mode of ['edit', 'view', null] as const) {
        expect(alwaysChecked(item, mode)).toBe(false)
      }
    }
    expect(checkedRefusal('choose')).toContain('checks every addition first')
    expect(checkedRefusal('suggest')).toContain('checks your decisions first')
  })

  it('leaves an item with a suggestion waiting to Bryce, ticked or not', () => {
    for (const ticked of [null, false, true]) {
      expect(modeFor(suggested, 'choose', ticked)).toBe('suggest')
    }
    expect(canTickCheck(suggested, 'choose')).toBe(false)
  })

  it('starts ticked on a suggestion Bryce sent back, until they untick it', () => {
    const item = { ...change, forBryce: back('accept') }
    expect(checkTicked(item, null)).toBe(true)
    expect(modeFor(item, 'choose')).toBe('suggest')
    expect(modeFor(item, 'choose', false)).toBe('edit')
    // Through a question about the send-back too: it still stands.
    const asked = {
      ...change,
      forBryce: {
        kind: 'ask',
        by: 'Rob',
        answer: 'Yes',
        back: back('accept'),
      } as ForBryce,
    }
    expect(modeFor(asked, 'choose')).toBe('suggest')
  })

  it('starts unticked on one Bryce only left a note on', () => {
    const item = { ...change, forBryce: back(null) }
    expect(checkTicked(item, null)).toBe(false)
    expect(modeFor(item, 'choose')).toBe('edit')
  })
})

describe('a rule, to a teammate', () => {
  it('is view-only on either grant, whatever is ticked', () => {
    for (const mode of ['choose', 'suggest'] as const) {
      for (const ticked of [null, false, true]) {
        expect(modeFor(rule, mode, ticked)).toBe('view')
      }
      expect(canTickCheck(rule, mode)).toBe(false)
    }
  })

  it('is still theirs to take back when they had suggested on it', () => {
    const was = { ...suggested, type: 'Rule' }
    expect(modeFor(was, 'choose')).toBe('suggest')
    expect(ruleRefuses(was, 'choose', 'withdraw')).toBe(false)
    expect(ruleRefuses(was, 'choose', 'accept')).toBe(true)
  })

  it('takes a note, and nothing else', () => {
    for (const mode of ['choose', 'suggest'] as const) {
      expect(ruleRefuses(rule, mode, 'ask')).toBe(false)
      for (const action of ['accept', 'reject', 'suggest', 'wording', 'undo']) {
        expect(ruleRefuses(rule, mode, action)).toBe(true)
        expect(ruleRefuses(add, mode, action)).toBe(false)
      }
    }
    expect(ruleRefuses(rule, 'edit', 'accept')).toBe(false)
  })

  it('says when Bryce gets one his page doesn’t list yet', () => {
    expect(ruleViewNote({ ruleHeld: true })).toContain('once its item')
    expect(ruleViewNote({ ruleTesting: 'hidden' })).toContain('once it is')
    expect(ruleViewNote({ ruleTesting: 'shown' })).toBe(
      'Only Bryce changes rules.'
    )
  })
})

describe('everyone else', () => {
  it('is as before, whatever is ticked', () => {
    for (const ticked of [null, false, true]) {
      expect(modeFor(add, 'edit', ticked)).toBe('edit')
      expect(modeFor(suggested, 'edit', ticked)).toBe('edit')
      expect(modeFor(add, 'view', ticked)).toBe('view')
      expect(modeFor(add, 'suggest', ticked)).toBe('suggest')
      expect(modeFor(rule, 'edit', ticked)).toBe('edit')
    }
    for (const mode of ['edit', 'view', 'suggest'] as const) {
      expect(canTickCheck(add, mode)).toBe(false)
      expect(modeFor(null, mode)).toBe(mode)
    }
  })
})

describe('the tick kept past a reload', () => {
  it('comes back as it was left, and as untouched when it was not', () => {
    for (const ticked of [null, false, true]) {
      expect(keptTick(tickToKeep(ticked))).toBe(ticked)
    }
    expect(keptTick('something else')).toBeNull()
  })
})
