import { describe, expect, it } from 'vitest'
import {
  afterReply,
  heldIds,
  holdsDecisions,
  panelReplying,
  QUIET_MS,
  repliesEnded,
  waitStep,
  withPanelWord,
} from './queue-chat-replying'

const idle = { loaded: true, busy: false, pending: false, queued: 0 }

describe('whether a chat panel has a reply under way', () => {
  it('has none when its thread is read and nothing is being written', () => {
    expect(panelReplying(idle)).toBe(false)
  })
  it('has one while a message is sent or its reply streamed', () => {
    expect(panelReplying({ ...idle, busy: true })).toBe(true)
  })
  it('has one while the server still answers an earlier message', () => {
    // After a reload, or a message the server holds for its turn.
    expect(panelReplying({ ...idle, pending: true })).toBe(true)
  })
  it('has one while messages typed here wait their turn', () => {
    expect(panelReplying({ ...idle, queued: 2 })).toBe(true)
  })
  it('cannot tell before its thread is read, unless it is sending itself', () => {
    expect(panelReplying({ ...idle, loaded: false })).toBeNull()
    expect(panelReplying({ ...idle, loaded: false, pending: true })).toBeNull()
    expect(panelReplying({ ...idle, loaded: false, busy: true })).toBe(true)
    expect(panelReplying({ ...idle, loaded: false, queued: 1 })).toBe(true)
  })
})

describe('the items the page holds decisions on', () => {
  it('keeps each panel’s last word, yes or no', () => {
    const one = withPanelWord({}, 'recA', true)
    expect(one).toEqual({ recA: true })
    const two = withPanelWord(one, 'recB', true)
    expect(two).toEqual({ recA: true, recB: true })
    expect(withPanelWord(two, 'recA', false)).toEqual({
      recA: false,
      recB: true,
    })
  })
  it('forgets the word of a panel that closed with nothing under way', () => {
    const said = withPanelWord({ recB: true }, 'recA', false)
    expect(withPanelWord(said, 'recA', null)).toEqual({ recB: true })
  })
  it('keeps the same words when a panel repeats itself', () => {
    const one = withPanelWord({}, 'recA', true)
    expect(withPanelWord(one, 'recA', true)).toBe(one)
    expect(withPanelWord(one, 'recB', null)).toBe(one)
  })
  it('goes by the item’s own panel when it has spoken', () => {
    const rows = { recA: { answering: true }, recB: {} }
    // The reply just ended in the panel; the Mac's word is seconds old.
    expect(holdsDecisions('recA', { recA: false }, rows)).toBe(false)
    expect(holdsDecisions('recB', { recB: true }, rows)).toBe(true)
  })
  it('goes by the Mac for an item no panel has spoken on', () => {
    const rows = { recB: { answering: true }, recC: { last: 'x' } }
    expect(holdsDecisions('recB', {}, rows)).toBe(true)
    // Answered, not answering: free.
    expect(holdsDecisions('recC', {}, rows)).toBe(false)
    expect(holdsDecisions('recD', { recA: true }, rows)).toBe(false)
  })
  it('lists every held item once', () => {
    expect(
      [
        ...heldIds(
          { recA: true, recD: false },
          {
            recA: { answering: true },
            recB: { answering: true },
            recC: {},
            recD: { answering: true },
          }
        ),
      ].sort()
    ).toEqual(['recA', 'recB'])
  })
})

describe('when a reply has ended', () => {
  it('names the items held before and free now', () => {
    expect(
      repliesEnded(new Set(['recA', 'recB']), new Set(['recB', 'recC']))
    ).toEqual(['recA'])
  })
  it('names none while they are all still held, or none were', () => {
    expect(repliesEnded(new Set(['recA']), new Set(['recA']))).toEqual([])
    expect(repliesEnded(new Set(), new Set(['recA']))).toEqual([])
  })
  it('does not end for an item its panel leaves while the Mac still says answering', () => {
    // He moved on after the panel said the reply was done, and a message
    // he had queued is now being answered in the background.
    const before = heldIds({ recA: true }, { recA: { answering: true } })
    const now = heldIds(withPanelWord({ recA: true }, 'recA', null), {
      recA: { answering: true },
    })
    expect(repliesEnded(before, now)).toEqual([])
  })
  it('ends the moment the panel says so, whatever the Mac last said', () => {
    const rows = { recA: { answering: true } }
    const before = heldIds({ recA: true }, rows)
    const now = heldIds({ recA: false }, rows)
    expect(repliesEnded(before, now)).toEqual(['recA'])
  })
})

describe('a decision pressed while a reply was under way', () => {
  const seen = { verdict: 'Publish', reasons: 'Fits /events', shown: 'abc' }
  it('goes through when the reply left the item as he saw it', () => {
    expect(afterReply(seen, { ...seen })).toBe('decide')
  })
  it('does not when the reply changed the verdict or the reasons', () => {
    expect(afterReply(seen, { ...seen, verdict: 'Unsure' })).toBe('changed')
    expect(
      afterReply(seen, { ...seen, reasons: 'Fits /events\nAnd more' })
    ).toBe('changed')
  })
  it('does not when the reply changed what it is made on', () => {
    // An addition's record, a change's changes, a rule's edits.
    expect(afterReply(seen, { ...seen, shown: 'def' })).toBe('changed')
  })
  it('does not when the item could not be read again', () => {
    expect(afterReply(seen, null)).toBe('unread')
    // Read, but with nothing to compare the fingerprint to.
    expect(afterReply(seen, { ...seen, shown: null })).toBe('unread')
  })
  it('compares only the fingerprints it had', () => {
    const none = { ...seen, shown: null }
    expect(afterReply(none, { ...seen, shown: 'new' })).toBe('decide')
    expect(afterReply(none, { ...none })).toBe('decide')
  })
  it('reads a missing verdict as no verdict', () => {
    const blank = { ...seen, verdict: null }
    expect(afterReply(blank, { ...seen, verdict: '' })).toBe('decide')
  })
})

describe('when a waiting decision goes', () => {
  const quiet = (at: number) => () => ({ underWay: false, at })
  it('goes on a second quiet answer far enough after the first', () => {
    const first = waitStep({}, ['recA'], quiet(1000))
    expect(first).toEqual({ marks: { recA: 1000 }, due: [] })
    // The same answer looked at again: nothing new.
    expect(waitStep(first.marks, ['recA'], quiet(1000)).due).toEqual([])
    const early = waitStep(first.marks, ['recA'], quiet(1000 + QUIET_MS - 1))
    expect(early.due).toEqual([])
    const late = waitStep(early.marks, ['recA'], quiet(1000 + QUIET_MS))
    expect(late).toEqual({ marks: {}, due: ['recA'] })
  })
  it('starts again when a reply is under way meanwhile', () => {
    // A message that waited its turn starts as the reply before it ends.
    const one = waitStep({}, ['recA'], quiet(0))
    const busy = waitStep(one.marks, ['recA'], () => ({
      underWay: true,
      at: 2000,
    }))
    expect(busy.marks).toEqual({})
    const again = waitStep(busy.marks, ['recA'], quiet(QUIET_MS + 1))
    expect(again).toEqual({ marks: { recA: QUIET_MS + 1 }, due: [] })
  })
  it('waits while the chat has not answered, or could not', () => {
    expect(waitStep({}, ['recA'], () => undefined)).toEqual({
      marks: {},
      due: [],
    })
    const failed = waitStep({ recA: 0 }, ['recA'], () => ({
      underWay: null,
      at: QUIET_MS * 10,
    }))
    expect(failed).toEqual({ marks: {}, due: [] })
  })
  it('keeps marks only for the items still waiting', () => {
    const one = waitStep({ recA: 0, recB: 0 }, ['recB'], quiet(1))
    expect(one.marks).toEqual({ recB: 0 })
  })
})
