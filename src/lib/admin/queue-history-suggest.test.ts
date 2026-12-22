import { describe, expect, it } from 'vitest'
import {
  historyOf,
  keptNote,
  lineText,
  namesItself,
  noteLabel,
  rowLines,
  withEntry,
  type HistoryEntry,
  type HistoryRow,
} from './queue-history'

// The History lines "Bryce checks first" adds (queue-suggest.ts): a
// suggestion, taking one back or dismissing it, a question and its answer,
// and a decision that keeps the suggester's name beside the decider's.

const AT = '2026-11-30T03:00:00.000Z'
const LATER = '2026-11-30T05:00:00.000Z'

function row(history: HistoryEntry[], over: Partial<HistoryRow> = {}) {
  return {
    id: 'rec00000000000001',
    type: 'Add' as const,
    source: 'Comb',
    status: 'Pending',
    decidedAt: null,
    declined: false,
    reviewAgainOn: null,
    history,
    written: [],
    proposed: [],
    ...over,
  }
}

const text = (h: HistoryEntry[], over: Partial<HistoryRow> = {}) =>
  rowLines(row(h, over)).map(lineText)

describe('history lines for suggestions and questions', () => {
  it('keeps the new kinds, with who suggested what', () => {
    const stored = withEntry([], {
      at: AT,
      by: 'Rob Grayson',
      did: 'suggest',
      suggested: { by: 'Rob Grayson', did: 'accept' },
    })
    expect(historyOf(stored)).toEqual([
      {
        at: AT,
        by: 'Rob Grayson',
        did: 'suggest',
        suggested: { by: 'Rob Grayson', did: 'accept' },
      },
    ])
    // Something it does not know is left off, not guessed at.
    expect(
      historyOf([
        { at: AT, by: 'x', did: 'accept', suggested: { did: 'publish' } },
      ])
    ).toEqual([{ at: AT, by: 'x', did: 'accept' }])
  })

  it('reads "Rob suggested Publish", naming the author in the words', () => {
    const h: HistoryEntry[] = [
      {
        at: AT,
        by: 'Rob Grayson',
        did: 'suggest',
        suggested: { by: 'Rob Grayson', did: 'accept' },
      },
    ]
    expect(text(h)).toEqual(['Rob suggested Publish'])
    expect(namesItself(h[0])).toBe(true)
    expect(
      text(
        [
          {
            at: AT,
            by: 'Rob Grayson',
            did: 'suggest',
            suggested: { by: 'Rob Grayson', did: 'later' },
          },
        ],
        { type: 'Change' }
      )
    ).toEqual(['Rob suggested Review again in a week'])
  })

  it('keeps both names on a decision that confirmed or overrode one', () => {
    const decided = { status: 'Applied', decidedAt: LATER }
    const confirm: HistoryEntry = {
      at: LATER,
      by: 'Bryce',
      did: 'accept',
      suggested: { by: 'Rob Grayson', did: 'accept' },
    }
    expect(text([confirm], decided)).toEqual(['Published · suggested by Rob'])
    expect(namesItself(confirm)).toBe(false)
    expect(
      text([{ ...confirm, did: 'reject' }], {
        status: 'Rejected',
        decidedAt: LATER,
      })
    ).toEqual(['Rejected · Rob suggested Publish'])
    expect(
      text(
        [{ ...confirm, suggested: { by: 'Rob Grayson', did: 'ask' } }],
        decided
      )
    ).toEqual(['Published · Rob had asked'])
  })

  it('tells taking a suggestion back from dismissing someone else’s', () => {
    const s = { by: 'Rob Grayson', did: 'reject' as const }
    expect(
      text([{ at: AT, by: 'Rob Grayson', did: 'withdraw', suggested: s }])
    ).toEqual(['Took back the suggestion (Reject)'])
    expect(
      text([{ at: AT, by: 'Bryce', did: 'withdraw', suggested: s }])
    ).toEqual(["Dismissed Rob's suggestion (Reject)"])
    expect(
      text([
        {
          at: AT,
          by: 'Rob Grayson',
          did: 'withdraw',
          suggested: { by: 'Rob Grayson', did: 'ask' },
        },
      ])
    ).toEqual(['Took back the question'])
  })

  it('reads a question and its answer', () => {
    expect(
      text([
        { at: AT, by: 'Rob Grayson', did: 'ask' },
        {
          at: LATER,
          by: 'Bryce',
          did: 'answer',
          suggested: { by: 'Rob Grayson', did: 'ask' },
        },
      ])
    ).toEqual(['Rob asked a question', "Answered Rob's question"])
  })

  it('reads a suggestion sent back, with the note kept', () => {
    const raw = withEntry([], {
      at: LATER,
      by: 'Bryce',
      did: 'back',
      suggested: { by: 'Rob Grayson', did: 'accept' },
      note: ' Use the green text logo ',
    })
    const [entry] = historyOf(raw)
    expect(entry).toMatchObject({
      did: 'back',
      suggested: { by: 'Rob Grayson', did: 'accept' },
      note: 'Use the green text logo',
    })
    expect(text([entry], { type: 'Change' })).toEqual([
      "Sent Rob's suggestion (Apply) back",
    ])
    // The sender is named after it, as on a decision.
    expect(namesItself(entry)).toBe(false)
  })
  it('reads a note for Rob, with who it is for and the note kept', () => {
    const raw = withEntry([], {
      at: LATER,
      by: 'Bryce',
      did: 'note',
      to: 'Rob Grayson',
      note: ' Ask them about their x-risk work ',
    })
    const [entry] = historyOf(raw)
    expect(entry).toMatchObject({
      did: 'note',
      by: 'Bryce',
      to: 'Rob Grayson',
      note: 'Ask them about their x-risk work',
    })
    expect(text([entry])).toEqual(['Sent it to Rob with a note'])
    expect(namesItself(entry)).toBe(false)
  })

  it('reads a note kept on the item, which went to nobody', () => {
    const raw = withEntry([], {
      at: LATER,
      by: 'Bryce',
      did: 'note',
      note: ' I’ll do this one since I’ve been in contact with them ',
    })
    const [entry] = historyOf(raw)
    expect(entry).toEqual({
      at: LATER,
      by: 'Bryce',
      did: 'note',
      note: 'I’ll do this one since I’ve been in contact with them',
    })
    expect(text([entry])).toEqual(['Left a note'])
    expect(namesItself(entry)).toBe(false)
  })
})

describe('screenshots on a note’s line', () => {
  const PIC = `https://abc123.public.blob.vercel-storage.com/queue/notes/${'a'.repeat(32)}.png`

  it('are kept with it, and only the store’s own', () => {
    const raw = withEntry([], {
      at: LATER,
      by: 'Bryce',
      did: 'note',
      note: 'See this',
      pictures: [PIC],
    })
    expect(historyOf(raw)[0]).toEqual({
      at: LATER,
      by: 'Bryce',
      did: 'note',
      note: 'See this',
      pictures: [PIC],
    })
    // A hand edit's link from somewhere else is no screenshot of a note.
    const edited = JSON.stringify([
      {
        at: LATER,
        by: 'Bryce',
        did: 'note',
        note: 'See this',
        pictures: ['https://example.com/x.png', PIC],
      },
    ])
    expect(historyOf(edited)[0].pictures).toEqual([PIC])
  })

  it('are kept with a question and an answer too', () => {
    const asked = withEntry([], {
      at: AT,
      by: 'Rob Grayson',
      did: 'ask',
      note: 'This logo?',
      pictures: [PIC],
    })
    const both = withEntry(historyOf(asked), {
      at: LATER,
      by: 'Bryce',
      did: 'answer',
      suggested: { by: 'Rob Grayson', did: 'ask' },
      note: 'Yes',
      pictures: [PIC],
    })
    expect(historyOf(both).map(e => [e.note, e.pictures])).toEqual([
      ['This logo?', [PIC]],
      ['Yes', [PIC]],
    ])
  })

  it('are not kept on a line of another kind', () => {
    const raw = JSON.stringify([
      { at: LATER, by: 'Bryce', did: 'accept', pictures: [PIC] },
    ])
    expect(historyOf(raw)[0]).not.toHaveProperty('pictures')
  })
})

describe('the note kept on the item (Keep here)', () => {
  const kept = (note: string, at = AT): HistoryEntry => ({
    at,
    by: 'Bryce',
    did: 'note',
    note,
  })
  const handed = (note: string, at = AT): HistoryEntry => ({
    ...kept(note, at),
    to: 'Rob Grayson',
  })
  const accepted: HistoryEntry = { at: LATER, by: 'Bryce', did: 'accept' }

  it('is the latest note, when it went to nobody', () => {
    expect(keptNote([])).toBeNull()
    expect(keptNote([kept('First'), kept('Second', LATER)])?.note).toBe(
      'Second'
    )
    // Lines of other kinds after it leave it standing.
    expect(keptNote([kept('Mine'), accepted])?.note).toBe('Mine')
  })

  it('is gone once a later note handed the item on', () => {
    expect(keptNote([kept('Mine'), handed('For Rob', LATER)])).toBeNull()
    expect(keptNote([handed('For Rob'), kept('Mine', LATER)])?.note).toBe(
      'Mine'
    )
  })
})

describe('the decider’s note to whoever suggested it', () => {
  it('is kept on a decision that settled a suggestion', () => {
    const raw = withEntry([], {
      at: '2026-12-09T10:00:00.000Z',
      by: 'Bryce',
      did: 'accept',
      suggested: { by: 'Rob Grayson', did: 'accept' },
      note: '  Commas between a name and a year, please. ',
    })
    expect(historyOf(raw)[0].note).toBe(
      'Commas between a name and a year, please.'
    )
  })

  it('is left off an entry that settled nobody’s', () => {
    const raw = withEntry([], {
      at: '2026-12-09T10:00:00.000Z',
      by: 'Bryce',
      did: 'accept',
      note: 'To nobody',
    })
    expect(historyOf(raw)[0].note).toBeUndefined()
  })
})

describe('what goes before the words on a line', () => {
  const rob = 'Rob Grayson'
  const line = (e: Partial<HistoryEntry>): HistoryEntry => ({
    at: AT,
    by: 'Bryce',
    did: 'note',
    note: 'x',
    ...e,
  })

  it('says who a note was for, and "Why" on a suggestion', () => {
    expect(noteLabel(line({ to: rob }))).toBe('Note to Rob: ')
    expect(noteLabel(line({}))).toBe('Note: ')
    expect(
      noteLabel(line({ did: 'accept', suggested: { by: rob, did: 'accept' } }))
    ).toBe('Note to Rob: ')
    expect(
      noteLabel(
        line({ by: rob, did: 'suggest', suggested: { by: rob, did: 'accept' } })
      )
    ).toBe('Why: ')
    expect(noteLabel(line({ by: rob, did: 'ask' }))).toBe('')
    expect(
      noteLabel(line({ did: 'answer', suggested: { by: rob, did: 'ask' } }))
    ).toBe('')
  })
})

describe('a history at its limits', () => {
  const at = (i: number) => new Date(Date.parse(AT) + i * 1000).toISOString()

  it('lets lines with nothing written go before any note', () => {
    let raw = withEntry([], {
      at: at(0),
      by: 'Bryce',
      did: 'note',
      to: 'Rob Grayson',
      note: 'Keep me',
    })
    for (let i = 1; i <= 150; i++) {
      raw = withEntry(historyOf(raw), {
        at: at(i),
        by: 'Bryce',
        did: i % 2 ? 'accept' : 'undo',
      })
    }
    const kept = historyOf(raw)
    expect(kept).toHaveLength(100)
    expect(kept[0].note).toBe('Keep me')
    expect(kept[99].at).toBe(at(150))
  })

  it('stays inside what Airtable takes, the newest always kept', () => {
    let raw = ''
    for (let i = 0; i < 40; i++) {
      raw = withEntry(historyOf(raw), {
        at: at(i),
        by: 'Bryce',
        did: 'note',
        note: `${i} ${'x'.repeat(4900)}`,
      })
      expect(raw.length).toBeLessThan(95_000)
    }
    const kept = historyOf(raw)
    expect(kept.length).toBeGreaterThan(15)
    expect(kept[kept.length - 1].note).toMatch(/^39 /)
  })
})
