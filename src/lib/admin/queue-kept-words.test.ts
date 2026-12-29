import { describe, expect, it } from 'vitest'
import {
  KEPT_DAYS,
  boxKey,
  decisionNoteKey,
  parseKept,
  withKept,
} from './queue-kept-words'

const NOW = Date.parse('2026-12-22T12:00:00Z')
const DAY = 86_400_000

describe('parseKept', () => {
  it('reads back what was kept', () => {
    const kept = withKept({}, boxKey('recA'), 'half an answer', NOW)
    expect(parseKept(JSON.stringify(kept))).toEqual({
      'recA:box': { text: 'half an answer', at: NOW },
    })
  })

  it('is empty when there is nothing, or nothing readable', () => {
    expect(parseKept(null)).toEqual({})
    expect(parseKept('not json')).toEqual({})
    expect(parseKept('[1]')).toEqual({})
    expect(parseKept('"words"')).toEqual({})
  })

  it('leaves out only the entries that are garbled', () => {
    const raw = JSON.stringify({
      a: { text: 'kept', at: NOW },
      b: { text: 5, at: NOW },
      c: null,
      d: { text: 'no time' },
    })
    expect(Object.keys(parseKept(raw))).toEqual(['a'])
  })
})

describe('withKept', () => {
  it('keeps each item’s words apart', () => {
    let all = withKept({}, boxKey('recA'), 'for A', NOW)
    all = withKept(all, boxKey('recB'), 'for B', NOW)
    all = withKept(all, decisionNoteKey('recA'), 'with the decision', NOW)
    expect(all['recA:box'].text).toBe('for A')
    expect(all['recB:box'].text).toBe('for B')
    expect(all['recA:note'].text).toBe('with the decision')
  })

  it('keeps the words exactly as typed, spaces and lines too', () => {
    expect(withKept({}, 'k', 'one \n\ntwo ', NOW).k.text).toBe('one \n\ntwo ')
  })

  it('drops an emptied box', () => {
    const all = withKept({}, 'k', 'words', NOW)
    expect(withKept(all, 'k', '', NOW)).toEqual({})
    expect(withKept(all, 'k', ' \n', NOW)).toEqual({})
  })

  it('drops words nobody touched for a month, and no sooner', () => {
    const all = {
      old: { text: 'old', at: NOW - (KEPT_DAYS + 1) * DAY },
      recent: { text: 'recent', at: NOW - (KEPT_DAYS - 1) * DAY },
    }
    expect(Object.keys(withKept(all, 'k', 'new', NOW)).sort()).toEqual([
      'k',
      'recent',
    ])
  })

  it('does not change what it was given', () => {
    const all = withKept({}, 'k', 'words', NOW)
    withKept(all, 'k', 'other', NOW)
    expect(all.k.text).toBe('words')
  })
})
