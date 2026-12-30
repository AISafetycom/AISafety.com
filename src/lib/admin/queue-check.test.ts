import { describe, expect, it } from 'vitest'
import {
  canTickCheck,
  checkTicked,
  keptTick,
  modeFor,
  tickToKeep,
  type Checkable,
} from './queue-check'
import type { ForBryce } from './queue-suggest'

// "Bryce checks when asked" (the 'choose' grant): on which items a press
// decides, and on which it is a suggestion for Bryce.

const add: Checkable = { type: 'Add', forBryce: null }
const suggested: Checkable = {
  type: 'Change',
  forBryce: { kind: 'suggest', by: 'Rob', at: 'T', did: 'accept' } as ForBryce,
}
const back = (was: 'accept' | null) =>
  ({ kind: 'back', by: 'Rob', at: 'T', suggested: was }) as ForBryce
const rule: Checkable = { type: 'Rule', ruleMark: { own: false } }
const ownRule: Checkable = { type: 'Rule', ruleMark: { own: true } }

describe('someone who decides, with a check when they ask', () => {
  it('decides an item with their own press, unless it is ticked', () => {
    expect(modeFor(add, 'choose')).toBe('edit')
    expect(modeFor(add, 'choose', false)).toBe('edit')
    expect(modeFor(add, 'choose', true)).toBe('suggest')
  })

  it('leaves an item with a suggestion waiting to Bryce, ticked or not', () => {
    for (const ticked of [null, false, true]) {
      expect(modeFor(suggested, 'choose', ticked)).toBe('suggest')
    }
    expect(canTickCheck(suggested, 'choose')).toBe(false)
  })

  it('suggests on every rule, one their own chat drafted too', () => {
    for (const r of [rule, ownRule, { type: 'Rule' }]) {
      expect(modeFor(r, 'choose', false)).toBe('suggest')
      // Nothing to tick where ticking changes nothing.
      expect(canTickCheck(r, 'choose')).toBe(false)
    }
  })

  it('turns down their own rule while Bryce’s page doesn’t list it yet', () => {
    for (const mode of ['choose', 'suggest'] as const) {
      expect(modeFor({ ...ownRule, ruleHeld: true }, mode)).toBe('edit')
      expect(modeFor({ ...ownRule, ruleTesting: 'hidden' }, mode)).toBe('edit')
      expect(modeFor({ ...ownRule, ruleTesting: 'shown' }, mode)).toBe(
        'suggest'
      )
      expect(modeFor({ ...rule, ruleTesting: 'hidden' }, mode)).toBe('suggest')
    }
  })

  it('starts ticked on a suggestion Bryce sent back, until they untick it', () => {
    const item = { ...add, forBryce: back('accept') }
    expect(checkTicked(item, null)).toBe(true)
    expect(modeFor(item, 'choose')).toBe('suggest')
    expect(modeFor(item, 'choose', false)).toBe('edit')
    // Through a question about the send-back too: it still stands.
    const asked = {
      ...add,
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
    const item = { ...add, forBryce: back(null) }
    expect(checkTicked(item, null)).toBe(false)
    expect(modeFor(item, 'choose')).toBe('edit')
  })
})

describe('everyone else', () => {
  it('is as before, whatever is ticked', () => {
    for (const ticked of [null, false, true]) {
      expect(modeFor(add, 'edit', ticked)).toBe('edit')
      expect(modeFor(suggested, 'edit', ticked)).toBe('edit')
      expect(modeFor(add, 'view', ticked)).toBe('view')
      expect(modeFor(add, 'suggest', ticked)).toBe('suggest')
      expect(modeFor(ownRule, 'suggest', ticked)).toBe('suggest')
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
