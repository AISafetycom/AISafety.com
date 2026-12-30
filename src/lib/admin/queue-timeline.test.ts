import { describe, expect, it } from 'vitest'
import { historyOf, lineHeading, type HistoryEntry } from './queue-history'
import { forBryceOf } from './queue-suggest'
import {
  cardWords,
  hasWords,
  saysMore,
  timeline,
  type TimelineRow,
} from './queue-timeline'

const ROB = 'Rob Grayson'
const BRYCE = 'Bryce'
const PICTURE = `https://abc123.public.blob.vercel-storage.com/queue/notes/${'a'.repeat(32)}.png`

const row = (
  id: string,
  history: HistoryEntry[],
  more: Partial<TimelineRow> = {}
): TimelineRow => ({
  id,
  type: 'Add',
  source: 'Email',
  status: 'Pending',
  decidedAt: null,
  declined: false,
  reviewAgainOn: null,
  // Read as the page reads it.
  history: historyOf(JSON.stringify(history)),
  written: [],
  proposed: [],
  ...more,
})

const asked: HistoryEntry = {
  at: '2026-12-29T02:23:58.871Z',
  by: ROB,
  did: 'ask',
  note: 'Should I reply, or would you prefer to?',
}
const rejected: HistoryEntry = {
  at: '2026-12-29T13:17:22.515Z',
  by: BRYCE,
  did: 'reject',
  suggested: { by: ROB, did: 'ask' },
}
const decided = {
  status: 'Rejected',
  decidedAt: rejected.at,
  rejectReason: 'Duplicates our own /events page',
}

describe('timeline', () => {
  it('shows a question decided with no word back as just that', () => {
    const notes = timeline([row('recA', [asked, rejected], decided)])
    expect(notes.map(n => [n.did, n.by, n.note])).toEqual([
      ['ask', ROB, asked.note],
      ['reject', BRYCE, 'Duplicates our own /events page'],
    ])
  })

  it('has the answer that went ahead of the decision, oldest first', () => {
    const answer: HistoryEntry = {
      at: '2026-12-29T13:17:20.000Z',
      by: BRYCE,
      did: 'answer',
      suggested: { by: ROB, did: 'ask' },
      note: 'You reply. Say it goes in our sweep.',
      pictures: [PICTURE],
    }
    const notes = timeline([row('recA', [asked, answer, rejected], decided)])
    expect(notes.map(n => n.did)).toEqual(['ask', 'answer', 'reject'])
    expect(notes[1].note).toBe('You reply. Say it goes in our sweep.')
    expect(notes[1].pictures).toEqual([PICTURE])
  })

  it('has what was done between, in the order it happened', () => {
    const lines = timeline([
      row('recA', [
        { at: '2026-12-25T00:00:00Z', by: BRYCE, did: 'note', note: 'Hold on' },
        { at: '2026-12-26T00:00:00Z', by: ROB, did: 'fable', fields: ['Logo'] },
        { at: '2026-12-26T00:01:00Z', by: ROB, did: 'flag' },
        { at: '2026-12-26T00:05:00Z', by: ROB, did: 'flag' },
        { at: '2026-12-27T00:00:00Z', by: BRYCE, did: 'accept' },
      ]),
    ])
    // Fable changing its verdict twice in one chat is one line.
    expect(lines.map(l => [l.did, hasWords(l)])).toEqual([
      ['note', true],
      ['fable', false],
      ['flag', false],
      ['accept', false],
    ])
  })

  it('puts the items about one listing in one timeline, each once', () => {
    const other = row('recB', [
      { at: '2026-12-29T03:00:00Z', by: BRYCE, did: 'note', note: 'Seen' },
    ])
    const notes = timeline([
      row('recA', [asked, rejected], decided),
      other,
      other,
    ])
    expect(notes.map(n => [n.row, n.did])).toEqual([
      ['recA', 'ask'],
      ['recB', 'note'],
      ['recA', 'reject'],
    ])
  })

  it('says when the words of an old question were not kept', () => {
    const old: HistoryEntry = {
      at: '2026-12-15T01:19:30Z',
      by: ROB,
      did: 'ask',
    }
    const [note] = timeline([row('recA', [old])])
    expect(note.lost).toBe(true)
  })

  it('reads them from the card while it still has them', () => {
    const at = '2026-12-15T01:19:30.000Z'
    const answeredAt = '2026-12-15T06:16:34.000Z'
    const notes = timeline([
      row(
        'recA',
        [
          { at, by: ROB, did: 'ask' },
          {
            at: answeredAt,
            by: BRYCE,
            did: 'answer',
            suggested: { by: ROB, did: 'ask' },
          },
        ],
        {
          forBryce: forBryceOf({
            kind: 'ask',
            by: ROB,
            at,
            question: 'Which logo?',
            answer: 'The one in their header',
            answeredBy: BRYCE,
            answeredAt,
          }),
        }
      ),
    ])
    expect(notes.map(n => n.note)).toEqual([
      'Which logo?',
      'The one in their header',
    ])
    expect(notes.some(n => n.lost)).toBe(false)
  })

  it('a question of screenshots alone is not a lost one', () => {
    const [note] = timeline([
      row('recA', [
        {
          at: asked.at,
          by: ROB,
          did: 'ask',
          pictures: [PICTURE],
        },
      ]),
    ])
    expect(note.lost).toBeUndefined()
  })

  it('does not repeat a reason the suggestion already gave', () => {
    const why = 'Same email already has its own open item'
    const notes = timeline([
      row(
        'recA',
        [
          {
            at: '2026-12-29T02:50:15Z',
            by: ROB,
            did: 'suggest',
            suggested: { by: ROB, did: 'reject' },
            note: why,
          },
          rejected,
        ],
        { ...decided, rejectReason: why }
      ),
    ])
    expect(notes.at(-1)?.did).toBe('reject')
    expect(notes.at(-1)?.note).toBeUndefined()
  })
})

describe('the timeline as it reads', () => {
  const read = (history: HistoryEntry[], more: Partial<TimelineRow> = {}) =>
    timeline([row('recA', history, more)]).map(n => {
      const { who, what } = lineHeading(n)
      return `${who} ${what}${n.note ? `: ${n.note}` : ''}`
    })
  it('goes from the question to the decision', () => {
    expect(
      read(
        [
          asked,
          {
            at: '2026-12-29T09:00:00Z',
            by: BRYCE,
            did: 'answer',
            suggested: { by: ROB, did: 'ask' },
            note: 'You reply',
          },
          rejected,
        ],
        decided
      )
    ).toEqual([
      `Rob asked Bryce a question: ${asked.note}`,
      "Bryce answered Rob's question: You reply",
      'Bryce rejected it: Duplicates our own /events page',
    ])
  })
})

describe('saysMore', () => {
  const more = (r: TimelineRow, others: TimelineRow[] = [], waits = true) =>
    saysMore(timeline([r, ...others]), cardWords(r, waits))
  const question = forBryceOf({
    kind: 'ask',
    by: ROB,
    at: asked.at,
    question: asked.note,
  })

  it('is false while the card says all of it', () => {
    expect(more(row('recA', [asked], { forBryce: question }))).toBe(false)
  })

  it('is true for a note on another item about the listing', () => {
    const other = row('recB', [
      { at: '2026-12-20T03:00:00Z', by: BRYCE, did: 'note', note: 'Seen' },
    ])
    expect(more(row('recA', [asked], { forBryce: question }), [other])).toBe(
      true
    )
  })

  it('counts a note kept on the item as shown only while it waits', () => {
    const kept = row('recA', [
      { at: '2026-12-25T00:00:00Z', by: BRYCE, did: 'note', note: 'Hold on' },
    ])
    expect(more(kept)).toBe(false)
    expect(more(kept, [], false)).toBe(true)
  })

  it('is false when nobody wrote anything', () => {
    const quiet: HistoryEntry[] = [
      { at: '2026-12-01T00:00:00Z', by: BRYCE, did: 'fix', fields: ['Name'] },
      { at: '2026-12-03T00:00:00Z', by: BRYCE, did: 'accept' },
    ]
    expect(more(row('recA', quiet), [], false)).toBe(false)
  })

  it('is true once the item is decided and the card has gone', () => {
    expect(more(row('recA', [asked, rejected], decided), [], false)).toBe(true)
  })
})
