import { describe, expect, it } from 'vitest'
import {
  exchangeIn,
  historyOf,
  keptNote,
  lastSaid,
  lineHeading,
  lineText,
  namesItself,
  replacedIn,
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
/** The same as the page says them, whoever did it first. */
const headings = (h: HistoryEntry[], over: Partial<HistoryRow> = {}) =>
  rowLines(row(h, over)).map(l => {
    const { who, what } = lineHeading(l)
    return who ? `${who} ${what}` : what
  })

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

  it('leaves what was suggested to the line before the decision', () => {
    const decided = { status: 'Applied', decidedAt: LATER }
    const confirm: HistoryEntry = {
      at: LATER,
      by: 'Bryce',
      did: 'accept',
      suggested: { by: 'Rob Grayson', did: 'accept' },
    }
    const suggest: HistoryEntry = {
      at: AT,
      by: 'Rob Grayson',
      did: 'suggest',
      suggested: { by: 'Rob Grayson', did: 'accept' },
    }
    expect(headings([suggest, confirm], decided)).toEqual([
      'Rob suggested Publish',
      'Bryce published it',
    ])
    expect(namesItself(confirm)).toBe(false)
    expect(
      headings([suggest, { ...confirm, did: 'reject' }], {
        status: 'Rejected',
        decidedAt: LATER,
      })
    ).toEqual(['Rob suggested Publish', 'Bryce rejected it'])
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
    ).toEqual(['Rob asked Bryce a question', "Answered Rob's question"])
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

describe('what was said before what is on the item now', () => {
  const ROB = 'Rob Grayson'
  const BRYCE = 'Bryce'
  const at = (n: number) => `2026-12-22T0${n}:00:00.000Z`
  const ask = (n: number, note: string): HistoryEntry => ({
    at: at(n),
    by: ROB,
    did: 'ask',
    note,
  })
  const answer = (n: number, note: string): HistoryEntry => ({
    at: at(n),
    by: BRYCE,
    did: 'answer',
    suggested: { by: ROB, did: 'ask' },
    note,
  })
  const suggest = (n: number): HistoryEntry => ({
    at: at(n),
    by: ROB,
    did: 'suggest',
    suggested: { by: ROB, did: 'accept' },
  })
  const back = (n: number, note: string): HistoryEntry => ({
    at: at(n),
    by: BRYCE,
    did: 'back',
    suggested: { by: ROB, did: 'accept' },
    note,
  })
  const by = (n: number, did: HistoryEntry['did']): HistoryEntry => ({
    at: at(n),
    by: BRYCE,
    did,
  })

  it('finds the answer Rob had read before he suggested', () => {
    const h = [
      ask(1, 'Do we list chapters?'),
      answer(2, 'Yes, add them all'),
      { at: at(3), by: ROB, did: 'fable', fields: ['Logo'] } as HistoryEntry,
      suggest(4),
    ]
    expect(exchangeIn(h, ROB, at(4))).toEqual({
      back: null,
      turns: [
        {
          question: 'Do we list chapters?',
          answer: 'Yes, add them all',
          by: BRYCE,
        },
      ],
    })
    // Nobody else's.
    expect(exchangeIn(h, 'Sam Lee', at(4))).toEqual({ back: null, turns: [] })
    expect(exchangeIn(h, null)).toEqual({ back: null, turns: [] })
  })

  it('finds the send-back, or the note for him, of a suggestion taken back', () => {
    const h = [suggest(1), back(2, 'Fix the logo'), suggest(3)]
    expect(exchangeIn(h, ROB, at(4)).back).toMatchObject({
      note: 'Fix the logo',
      sentBy: BRYCE,
      suggested: 'accept',
    })
    const handed: HistoryEntry = {
      at: at(1),
      by: BRYCE,
      did: 'note',
      to: ROB,
      note: 'Ask them first',
    }
    expect(exchangeIn([handed], ROB).back).toMatchObject({
      note: 'Ask them first',
      suggested: null,
    })
  })

  it('leaves out what is on the item now, and a question taken back', () => {
    const h = [
      ask(1, 'First?'),
      { ...by(2, 'withdraw'), by: ROB, suggested: { by: ROB, did: 'ask' } },
      ask(3, 'Second?'),
      answer(4, 'Yes'),
    ] as HistoryEntry[]
    expect(exchangeIn(h, ROB, at(3)).turns).toEqual([])
    expect(exchangeIn(h, ROB).turns.map(t => t.question)).toEqual(['Second?'])
  })

  it('starts again at a decision, unless it was undone or only put off', () => {
    const said = [ask(1, 'In scope?'), answer(2, 'Yes')]
    const turns = (h: HistoryEntry[]) => exchangeIn(h, ROB).turns.length
    expect(turns([...said, by(3, 'reject'), by(4, 'reopen')])).toBe(0)
    expect(turns([...said, by(3, 'accept'), by(4, 'undo')])).toBe(1)
    expect(turns([...said, by(3, 'later')])).toBe(1)
    // The undone one does not hide the one before it.
    expect(
      turns([
        ...said,
        by(3, 'reject'),
        by(4, 'reopen'),
        by(5, 'accept'),
        by(6, 'undo'),
      ])
    ).toBe(0)
  })

  it('lastSaid is the latest of them, whoever it was to', () => {
    expect(lastSaid([])).toBeNull()
    expect(lastSaid([suggest(1)])).toBeNull()
    const h = [suggest(1), back(2, 'Fix the logo')]
    expect(lastSaid(h)).toMatchObject({
      to: ROB,
      at: at(2),
      back: { note: 'Fix the logo' },
      turn: null,
    })
    const then = [...h, ask(3, 'Which one?'), answer(4, 'The bubble')]
    expect(lastSaid(then)).toMatchObject({
      to: ROB,
      at: at(4),
      back: null,
      turn: { question: 'Which one?', answer: 'The bubble' },
    })
    // An answer whose question was not kept (before 22 Dec 2026) is passed
    // over, not shown empty or with another question.
    const bare = { ...ask(1, ''), note: undefined }
    expect(lastSaid([bare, answer(2, 'Yes')])).toBeNull()
    expect(
      lastSaid([...h, { ...bare, at: at(3) }, answer(4, 'Yes')])
    ).toMatchObject({ at: at(2), back: { note: 'Fix the logo' } })
    // A note kept on the item went to nobody: that is keptNote's.
    expect(
      lastSaid([{ at: at(1), by: BRYCE, did: 'note', note: 'Mine' }])
    ).toBeNull()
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

describe('what the decider changed', () => {
  const name = { field: 'Name', from: 'AI Forum', to: 'AI Safety Forum' }
  const decision = {
    at: AT,
    by: 'Bryce',
    did: 'accept' as const,
    suggested: { by: 'Rob Grayson', did: 'accept' as const },
  }

  it('is kept on the decision, and on an edit after it', () => {
    const [e] = historyOf(withEntry([], { ...decision, changes: [name] }))
    expect(e.changes).toEqual([name])
    const fix = { at: AT, by: 'Bryce', did: 'fix' as const, changes: [name] }
    expect(historyOf(withEntry([], fix))[0].changes).toEqual([name])
  })

  it('is left off a decision that settled nobody’s, and a line of another kind', () => {
    for (const e of [
      { ...decision, suggested: null, changes: [name] },
      { ...decision, did: 'answer' as const, changes: [name] },
      { ...decision, changes: [] },
    ]) {
      expect(historyOf(withEntry([], e))[0]).not.toHaveProperty('changes')
    }
  })

  it('keeps the field’s name where there is no room for its values', () => {
    const long = (i: number) => ({
      field: `Field ${i}`,
      from: 'a'.repeat(1900),
      to: 'b'.repeat(1900),
    })
    const [e] = historyOf(
      withEntry([], { ...decision, changes: [1, 2, 3, 4, 5, 6, 7].map(long) })
    )
    expect(e.changes?.slice(0, 5)).toEqual([1, 2, 3, 4, 5].map(long))
    expect(e.changes?.slice(5)).toEqual([
      { field: 'Field 6', from: null, to: null },
      { field: 'Field 7', from: null, to: null },
    ])
  })
})

describe('a history at its limits', () => {
  const at = (i: number) => new Date(Date.parse(AT) + i * 1000).toISOString()

  it('lets a decider’s changes go before any note, after the bare lines', () => {
    let raw = withEntry([], {
      at: at(0),
      by: 'Bryce',
      did: 'note',
      to: 'Rob Grayson',
      note: 'Keep me',
    })
    raw = withEntry(historyOf(raw), {
      at: at(1),
      by: 'Bryce',
      did: 'accept',
      suggested: { by: 'Rob Grayson', did: 'accept' },
      changes: [{ field: 'Name', from: 'A', to: 'B' }],
    })
    const undo = (i: number) =>
      withEntry(historyOf(raw), { at: at(i), by: 'Bryce', did: 'undo' })
    for (let i = 2; i <= 150; i++) raw = undo(i)
    expect(historyOf(raw)[1].changes).toHaveLength(1)
    for (let i = 151; i <= 250; i++) {
      raw = withEntry(historyOf(raw), {
        at: at(i),
        by: 'Bryce',
        did: 'note',
        note: 'Another',
      })
    }
    expect(historyOf(raw).some(e => e.changes)).toBe(false)
  })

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

  it('keeps what a decision took off the item only while there is room', () => {
    const had = { kind: 'suggest', by: 'Rob Grayson', reason: 'y'.repeat(9000) }
    const accept = (raw: string, i: number) =>
      withEntry(historyOf(raw), { at: at(i), by: 'Bryce', did: 'accept', had })
    expect(replacedIn(historyOf(accept('', 1)))).toEqual(had)
    // A later line that decides nothing leaves it there.
    const fixed = withEntry(historyOf(accept('', 1)), {
      at: at(2),
      by: 'Bryce',
      did: 'fix',
      fields: ['Name'],
    })
    expect(replacedIn(historyOf(fixed))).toEqual(had)
    // An Undo spends it.
    const undone = withEntry(historyOf(fixed), {
      at: at(3),
      by: 'Bryce',
      did: 'undo',
    })
    expect(replacedIn(historyOf(undone))).toBeNull()
    expect(undone).not.toContain('"had"')
    // No room: every note stays and the copy is left out.
    let raw = ''
    for (let i = 0; i < 17; i++) {
      raw = withEntry(historyOf(raw), {
        at: at(i),
        by: 'Bryce',
        did: 'note',
        note: `${i} ${'x'.repeat(4900)}`,
      })
    }
    const full = accept(raw, 20)
    expect(historyOf(full)).toHaveLength(18)
    expect(replacedIn(historyOf(full))).toBeNull()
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
