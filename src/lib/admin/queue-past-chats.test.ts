import { describe, expect, it } from 'vitest'
import {
  HELD_KEEP_DAYS,
  askedMark,
  heldKept,
  pastChatJoins,
  pastChatsToRead,
} from './queue-past-chats'

const NOW = Date.parse('2026-12-01T12:00:00Z')
const DAY = 24 * 60 * 60 * 1000
const at = (msAgo: number) => new Date(NOW - msAgo).toISOString()

describe('pastChatJoins', () => {
  it('joins while a reply after the decision is unread', () => {
    expect(pastChatJoins(at(3 * DAY), { last: at(DAY) }, undefined)).toBe(true)
    expect(pastChatJoins(at(3 * DAY), { last: at(DAY) }, at(2 * DAY))).toBe(
      true
    )
  })

  it('leaves once the reply is read', () => {
    expect(pastChatJoins(at(3 * DAY), { last: at(DAY) }, at(DAY))).toBe(false)
  })

  it('stays however old the unread reply is', () => {
    expect(
      pastChatJoins(at(60 * DAY), { last: at(30 * DAY) }, at(40 * DAY))
    ).toBe(true)
  })

  it('stays out for a chat from before the decision', () => {
    expect(pastChatJoins(at(DAY), { last: at(3 * DAY) }, undefined)).toBe(false)
  })

  it('joins while Fable is answering on a decision, read or not', () => {
    expect(pastChatJoins(at(30 * DAY), { answering: true }, undefined)).toBe(
      true
    )
    expect(
      pastChatJoins(
        at(30 * DAY),
        { last: at(40 * DAY), answering: true },
        at(40 * DAY)
      )
    ).toBe(true)
  })

  it('counts a decision held for the reply from when it was pressed', () => {
    // Pressed 10 minutes ago while Fable was replying; the reply ended 4
    // minutes ago and the decision went through after it, 3 minutes ago,
    // having waited 7 minutes.
    const MIN = 60 * 1000
    const row = { last: at(4 * MIN) }
    expect(pastChatJoins(at(3 * MIN), row, undefined)).toBe(false)
    expect(pastChatJoins(at(3 * MIN), row, undefined, 7 * MIN)).toBe(true)
    // Read: it goes, as any other.
    expect(pastChatJoins(at(3 * MIN), row, at(4 * MIN), 7 * MIN)).toBe(false)
  })

  it('keeps a chat from before the press out', () => {
    expect(
      pastChatJoins(at(DAY), { last: at(3 * DAY) }, undefined, 60 * 1000)
    ).toBe(false)
  })

  it('ignores a wait that is not a length of time', () => {
    const row = { last: at(2 * DAY) }
    expect(pastChatJoins(at(DAY), row, undefined, -2 * DAY)).toBe(false)
    expect(pastChatJoins(at(DAY), row, undefined, NaN)).toBe(false)
  })

  it('never joins without a chat or a decision time', () => {
    expect(pastChatJoins(at(DAY), undefined, undefined)).toBe(false)
    expect(pastChatJoins(null, { last: at(1000) }, undefined)).toBe(false)
    expect(pastChatJoins(at(DAY), {}, undefined)).toBe(false)
  })
})

describe('pastChatsToRead', () => {
  const rows = {
    recNewNewNewNew0001: { last: at(DAY) },
    recReadReadRead0002: { last: at(2 * DAY) },
    recHeldHeldHeld0003: { last: at(DAY) },
    recLiveLiveLive0004: { answering: true },
    recNewerNewerNe0005: { last: at(1000) },
  }
  const held = new Set(['recHeldHeldHeld0003'])
  const seen = { recReadReadRead0002: at(2 * DAY) }

  it('reads the unread chats the page does not hold, newest first', () => {
    expect(pastChatsToRead(rows, held, seen, {}, 50)).toEqual([
      'recNewerNewerNe0005',
      'recNewNewNewNew0001',
      'recLiveLiveLive0004',
    ])
  })

  it('reads one again only once a newer reply comes', () => {
    const asked = {
      recNewNewNewNew0001: askedMark(rows.recNewNewNewNew0001),
      recNewerNewerNe0005: at(DAY),
      recLiveLiveLive0004: askedMark(rows.recLiveLiveLive0004),
    }
    expect(pastChatsToRead(rows, held, seen, asked, 50)).toEqual([
      'recNewerNewerNe0005',
    ])
  })

  it('reads no more than the most it is given', () => {
    expect(pastChatsToRead(rows, held, seen, {}, 1)).toEqual([
      'recNewerNewerNe0005',
    ])
  })
})

describe('heldKept', () => {
  it('keeps the recent marks that are well formed', () => {
    expect(
      heldKept(
        {
          recRecentRecent0001: { ms: 5000, at: NOW - DAY },
          recOldOldOldOld0002: {
            ms: 5000,
            at: NOW - (HELD_KEEP_DAYS + 1) * DAY,
          },
          recBadBadBadBad0003: { ms: -1, at: NOW },
          recStrStrStrStr0004: { ms: 5000, at: at(DAY) },
          recNullNullNull0005: null,
          recNumNumNumNum0006: 12,
        },
        NOW
      )
    ).toEqual({ recRecentRecent0001: { ms: 5000, at: NOW - DAY } })
  })

  it('starts empty from nothing saved or a wrong shape', () => {
    expect(heldKept(null, NOW)).toEqual({})
    expect(heldKept(['recX'], NOW)).toEqual({})
    expect(heldKept('x', NOW)).toEqual({})
  })
})
