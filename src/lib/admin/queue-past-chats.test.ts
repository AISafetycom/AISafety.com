import { describe, expect, it } from 'vitest'
import {
  askedMark,
  pastChatJoins,
  pastChatsToRead,
  PAST_CHAT_DAYS,
} from './queue-past-chats'

const NOW = Date.parse('2026-12-01T12:00:00Z')
const DAY = 24 * 60 * 60 * 1000
const at = (msAgo: number) => new Date(NOW - msAgo).toISOString()

describe('pastChatJoins', () => {
  it('joins when Fable replied after the decision', () => {
    expect(pastChatJoins(at(3 * DAY), { last: at(DAY) }, NOW)).toBe(true)
  })

  it('stays out for a chat from before the decision', () => {
    expect(pastChatJoins(at(DAY), { last: at(3 * DAY) }, NOW)).toBe(false)
  })

  it('joins while Fable is answering on a decision', () => {
    expect(pastChatJoins(at(30 * DAY), { answering: true }, NOW)).toBe(true)
    expect(
      pastChatJoins(at(30 * DAY), { last: at(40 * DAY), answering: true }, NOW)
    ).toBe(true)
  })

  it('leaves a week after the newest reply', () => {
    const decided = at(20 * DAY)
    expect(
      pastChatJoins(decided, { last: at(PAST_CHAT_DAYS * DAY - 1000) }, NOW)
    ).toBe(true)
    expect(
      pastChatJoins(decided, { last: at(PAST_CHAT_DAYS * DAY + 1000) }, NOW)
    ).toBe(false)
  })

  it('never joins without a chat or a decision time', () => {
    expect(pastChatJoins(at(DAY), undefined, NOW)).toBe(false)
    expect(pastChatJoins(null, { last: at(1000) }, NOW)).toBe(false)
    expect(pastChatJoins(at(DAY), {}, NOW)).toBe(false)
  })
})

describe('pastChatsToRead', () => {
  const rows = {
    recNewNewNewNew0001: { last: at(DAY) },
    recOldOldOldOld0002: { last: at(30 * DAY) },
    recHeldHeldHeld0003: { last: at(DAY) },
    recLiveLiveLive0004: { answering: true },
    recNewerNewerNe0005: { last: at(1000) },
  }
  const held = new Set(['recHeldHeldHeld0003'])

  it('reads the recent chats the page does not hold, newest first', () => {
    expect(pastChatsToRead(rows, held, {}, NOW, 50)).toEqual([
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
    expect(pastChatsToRead(rows, held, asked, NOW, 50)).toEqual([
      'recNewerNewerNe0005',
    ])
  })

  it('reads no more than the most it is given', () => {
    expect(pastChatsToRead(rows, held, {}, NOW, 1)).toEqual([
      'recNewerNewerNe0005',
    ])
  })
})
