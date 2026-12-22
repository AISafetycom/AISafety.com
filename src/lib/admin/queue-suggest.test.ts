import { describe, expect, it } from 'vitest'
import {
  backLabel,
  decidedChanges,
  decidedNote,
  editsApart,
  editsPrint,
  effectiveEdits,
  exchangeBefore,
  firstName,
  forBryceOf,
  fromAsked,
  fromRank,
  fromLabel,
  handedNote,
  hashOf,
  isWaiting,
  makePrint,
  openSuggestion,
  parsePrint,
  overrode,
  partWords,
  plainConfirm,
  printDiff,
  publicSeed,
  rejectSeed,
  replyPrint,
  rowNote,
  stableJson,
  staleDrafts,
  standingBack,
  suggestionAt,
  suggestTone,
  suggestWord,
  textChange,
  unseenParts,
  withAfter,
  withLabel,
  type Decided,
  type ForBryce,
} from './queue-suggest'

const AT = '2026-11-30T03:00:00.000Z'
const print = makePrint({
  verdict: 'Publish',
  changes: null,
  table: 'tblXbN9swwldwq8f7',
  record: 'rec00000000000001',
  edits: { Name: 'A' },
  reply: 'Thanks!',
})

describe('forBryceOf', () => {
  it('reads a suggestion and a question, from text or an object', () => {
    const s = forBryceOf(
      JSON.stringify({
        kind: 'suggest',
        by: 'Rob Grayson',
        at: AT,
        did: 'reject',
        reason: '  Not about AI safety ',
        rejectReply: 'Sorry',
        keep: ['Logo', 'Logo'],
        publicChoice: 'nope',
        edited: ['Name'],
        print,
      })
    )
    expect(s).toEqual({
      kind: 'suggest',
      by: 'Rob Grayson',
      at: AT,
      did: 'reject',
      reason: 'Not about AI safety',
      rejectReply: 'Sorry',
      keep: ['Logo'],
      publicChoice: null,
      edited: ['Name'],
      print,
      asked: null,
    })
    expect(
      forBryceOf({ kind: 'ask', by: 'Rob', at: AT, question: 'In scope?' })
    ).toEqual({
      kind: 'ask',
      by: 'Rob',
      at: AT,
      question: 'In scope?',
      answer: null,
      answeredBy: null,
      answeredAt: null,
    })
  })

  it('is nothing for an empty field or anything it cannot trust', () => {
    expect(forBryceOf('')).toBeNull()
    expect(forBryceOf(null)).toBeNull()
    expect(forBryceOf('not json')).toBeNull()
    expect(forBryceOf({ kind: 'suggest', at: AT, did: 'accept' })).toBeNull()
    expect(
      forBryceOf({ kind: 'suggest', at: AT, did: 'publish', print })
    ).toBeNull()
    expect(forBryceOf({ kind: 'ask', at: AT, question: '  ' })).toBeNull()
    expect(forBryceOf({ kind: 'ask', at: 'soon', question: 'Q' })).toBeNull()
    expect(forBryceOf({ kind: 'other', at: AT })).toBeNull()
  })

  it('waits until someone acts: any suggestion, a question until answered', () => {
    const s = forBryceOf({ kind: 'suggest', at: AT, did: 'later', print })
    const q = forBryceOf({ kind: 'ask', at: AT, question: 'Q' })
    const a = forBryceOf({
      kind: 'ask',
      at: AT,
      question: 'Q',
      answer: 'Yes',
      answeredBy: 'Bryce',
      answeredAt: AT,
    })
    expect(isWaiting(s)).toBe(true)
    expect(isWaiting(q)).toBe(true)
    expect(isWaiting(a)).toBe(false)
    expect(isWaiting(null)).toBe(false)
    expect(openSuggestion(s)).toBe(s)
    expect(openSuggestion(q)).toBeNull()
  })
})

describe('screenshots on a record', () => {
  const pic = (c: string) =>
    `https://abc123.public.blob.vercel-storage.com/queue/notes/${c.repeat(32)}.png`
  const ELSEWHERE = 'https://example.com/a.png'

  it('a question keeps its own, and its answer’s once answered', () => {
    expect(
      forBryceOf({
        kind: 'ask',
        by: 'Rob',
        at: AT,
        question: 'Q',
        pictures: [pic('a'), ELSEWHERE],
        answerPictures: [pic('b')],
      })
    ).toMatchObject({ pictures: [pic('a')] })
    // No answer, so no answer's pictures.
    expect(
      forBryceOf({
        kind: 'ask',
        at: AT,
        question: 'Q',
        answerPictures: [pic('b')],
      })
    ).not.toHaveProperty('answerPictures')
    expect(
      forBryceOf({
        kind: 'ask',
        at: AT,
        question: 'Q',
        answer: 'A',
        answeredBy: 'Bryce',
        answeredAt: AT,
        answerPictures: [pic('b')],
      })
    ).toMatchObject({ answer: 'A', answerPictures: [pic('b')] })
  })

  it('a note handed on keeps its own, and nothing else is', () => {
    const fb = forBryceOf({
      kind: 'back',
      by: 'Rob',
      at: AT,
      sentBy: 'Bryce',
      note: 'See this',
      suggested: null,
      pictures: [ELSEWHERE, pic('c')],
    })
    expect(fb).toMatchObject({ kind: 'back', pictures: [pic('c')] })
    expect(
      forBryceOf({
        kind: 'back',
        by: 'Rob',
        at: AT,
        sentBy: 'Bryce',
        note: 'See this',
        suggested: null,
        pictures: [ELSEWHERE],
      })
    ).not.toHaveProperty('pictures')
  })
})

describe('the fingerprint', () => {
  it('reads a value the same whatever order its keys were written in', () => {
    expect(stableJson({ b: 1, a: [2, { d: 3, c: 4 }] })).toBe(
      '{"a":[2,{"c":4,"d":3}],"b":1}'
    )
    expect(hashOf({ b: 1, a: 2 })).toBe(hashOf({ a: 2, b: 1 }))
    expect(hashOf('x')).toMatch(/^[0-9a-f]{8}$/)
  })

  it('treats an empty Edits or Reply draft as none', () => {
    expect(editsPrint({})).toBe(editsPrint(null))
    expect(editsPrint(undefined)).toBe(editsPrint(null))
    expect(replyPrint('  ')).toBe(replyPrint(null))
    expect(replyPrint(' Thanks! ')).toBe(replyPrint('Thanks!'))
  })

  it('names the parts that moved, in the page’s words', () => {
    const moved = makePrint({
      verdict: 'Unsure',
      changes: null,
      table: 'tblXbN9swwldwq8f7',
      record: 'rec00000000000001',
      edits: { Name: 'B' },
      reply: 'Thanks!',
    })
    expect(printDiff(print, print)).toEqual([])
    expect(printDiff(print, moved)).toEqual(['verdict', 'edits'])
    expect(partWords(['verdict', 'edits'])).toBe('its verdict and the edits')
    expect(partWords(['changes', 'target', 'reply'])).toBe(
      'the proposed changes, the listing it is about, and the reply draft'
    )
  })

  // 11 Dec 2026, The Midas Project: Rob suggested Apply on a logo fix, the
  // Mac renewed the logo's Airtable link 18 minutes later, and Bryce's
  // Apply was refused with "The proposed changes changed after Rob
  // suggested Apply". Every logo fix Rob suggested went the same way.
  describe('a picture copied from a record', () => {
    const link = (sig: string) =>
      `https://v5.airtableusercontent.com/v3/u/60/60/1796968800000/${sig}/the-midas-project.webp`
    const logo = (over: Record<string, unknown> = {}) => ({
      table: 'tblvzbGL9q9dOO9Nc',
      record: 'recb9jVMZ0NrOFOWb',
      field: 'Logo (for cards)',
      from: '1 (1).svg',
      to: [{ url: link('aaa'), filename: 'the-midas-project.webp' }],
      copy_from: {
        table: 'tblonlKwIFJ7Aa8QN',
        record: 'reciZ0UFTeY5acgI4',
        filename: 'the-midas-project.webp',
        field: 'Logo (for cards)',
      },
      ...over,
    })
    const printOf = (changes: unknown) =>
      makePrint({ ...base, changes }).changes
    const base = {
      verdict: 'Fix',
      table: 'tblvzbGL9q9dOO9Nc',
      record: 'recb9jVMZ0NrOFOWb',
      edits: null,
      reply: null,
    }

    it('is the same picture when only its link was renewed', () => {
      const renewed = logo({
        to: [{ url: link('bbb'), filename: 'the-midas-project.webp' }],
      })
      expect(printOf([renewed])).toBe(printOf([logo()]))
    })

    it('is a new picture when it comes from another record or file', () => {
      const other = logo({
        copy_from: { ...logo().copy_from, record: 'recOTHER000000001' },
      })
      expect(printOf([other])).not.toBe(printOf([logo()]))
      const file = logo({
        copy_from: { ...logo().copy_from, filename: 'another.webp' },
      })
      expect(printOf([file])).not.toBe(printOf([logo()]))
    })

    it('keeps the link of a picture that names no record, and every other change', () => {
      const fromSite = logo({ copy_from: undefined })
      const moved = {
        ...fromSite,
        to: [{ url: link('bbb'), filename: 'the-midas-project.webp' }],
      }
      expect(printOf([moved])).not.toBe(printOf([fromSite]))
      const name = { field: 'Name', from: 'Midas', to: 'The Midas Project' }
      // A list with no copied picture hashes as it did before 11 Dec 2026,
      // so suggestions made before then still match.
      expect(printOf([name])).toBe(hashOf([name]))
      expect(printOf(null)).toBe(hashOf(null))
    })
  })
})

describe('words for the page', () => {
  it('names the call as the buttons do', () => {
    expect(suggestWord('accept', 'Add')).toBe('Publish')
    expect(suggestWord('accept', 'Change')).toBe('Apply')
    expect(suggestWord('later', 'Add')).toBe('Review again in a week')
  })

  it('colours the call: go, no, or later', () => {
    expect(suggestTone('accept')).toBe('go')
    expect(suggestTone('reject')).toBe('no')
    expect(suggestTone('delete')).toBe('no')
    expect(suggestTone('later')).toBe('later')
  })

  it('labels the From section with first names', () => {
    expect(firstName('Rob Grayson')).toBe('Rob')
    expect(firstName('rob@aisafety.com')).toBe('rob')
    expect(firstName(null)).toBe('Someone')
    expect(fromLabel(['Rob Grayson', 'Rob Grayson'])).toBe('From Rob')
    expect(fromLabel(['Rob Grayson', 'Sam Lee'])).toBe('From Rob and Sam')
    expect(fromLabel(['Rob', 'Sam', 'Ana'])).toBe('From Rob, Sam, and Ana')
    expect(fromLabel([])).toBe('From the team')
    expect(withLabel(['Rob Grayson'])).toBe('With Rob')
    expect(withLabel([])).toBe('With the team')
  })

  it('says on a row who suggested or asked what', () => {
    const s = forBryceOf({
      kind: 'suggest',
      by: 'Rob Grayson',
      at: AT,
      did: 'accept',
      print,
    })!
    const a = forBryceOf({
      kind: 'ask',
      by: 'Rob Grayson',
      at: AT,
      question: 'Q',
      answer: 'A',
      answeredBy: 'Bryce',
      answeredAt: AT,
    })!
    expect(rowNote(s, 'Add')).toBe('Rob suggests Publish')
    expect(rowNote(a, 'Add')).toBe('Bryce answered')
  })

  it('fills in a suggested Reject’s reason and decline text', () => {
    const reject = (reason: string) =>
      forBryceOf({
        kind: 'suggest',
        by: 'Rob',
        at: AT,
        did: 'reject',
        reason,
        rejectReply: 'Sorry, not this time.',
        print,
      })
    const chips = ['Not about AI safety', 'Already listed']
    expect(rejectSeed(reject('Already listed'), chips)).toEqual({
      chip: 'Already listed',
      other: '',
      decline: 'Sorry, not this time.',
    })
    expect(rejectSeed(reject('Too small for now'), chips)).toEqual({
      chip: null,
      other: 'Too small for now',
      decline: 'Sorry, not this time.',
    })
    expect(
      rejectSeed(
        forBryceOf({ kind: 'suggest', at: AT, did: 'accept', print }),
        chips
      )
    ).toBeNull()
  })
})

describe('a suggestion sent back', () => {
  const back = {
    kind: 'back',
    by: 'Rob Grayson',
    at: AT,
    sentBy: 'Bryce',
    note: '  Use the green text logo ',
    suggested: 'accept',
    reason: 'Matches their site',
  }

  it('is read with its note, and is Rob’s again, not waiting', () => {
    const fb = forBryceOf(JSON.stringify(back))
    expect(fb).toEqual({ ...back, note: 'Use the green text logo' })
    expect(isWaiting(fb)).toBe(false)
    expect(openSuggestion(fb)).toBeNull()
    expect(fromRank(fb)).toBe(5)
    expect(rowNote(fb!, 'Change')).toBe('Bryce sent it back')
  })

  it('needs a note and a call it was made on', () => {
    expect(forBryceOf({ ...back, note: '  ' })).toBeNull()
    expect(forBryceOf({ ...back, suggested: 'publish' })).toBeNull()
  })

  it('a new suggestion keeps the note it answers', () => {
    const s = forBryceOf({
      kind: 'suggest',
      by: 'Rob Grayson',
      at: AT,
      did: 'accept',
      print,
      sentBack: { note: 'Use the green text logo', by: 'Bryce' },
    })
    expect(s).toMatchObject({
      sentBack: { note: 'Use the green text logo', by: 'Bryce' },
    })
    const none = forBryceOf({
      kind: 'suggest',
      at: AT,
      did: 'accept',
      print,
      sentBack: { note: ' ' },
    })
    expect(none).toMatchObject({ sentBack: null })
  })

  describe('a note handed to Rob with no suggestion (Note for Rob)', () => {
    const note = {
      ...back,
      note: ' Ask them first ',
      suggested: null,
      reason: null,
    }

    it('is read with no call, as Rob’s, not waiting', () => {
      const fb = forBryceOf(JSON.stringify(note))
      expect(fb).toEqual({ ...note, note: 'Ask them first' })
      expect(handedNote(fb)).toBe(true)
      expect(isWaiting(fb)).toBe(false)
      expect(standingBack(fb)).toEqual(fb)
      expect(fromRank(fb)).toBe(5)
      expect(rowNote(fb!, 'Add')).toBe('Note from Bryce')
      // An older record with no `suggested` at all reads the same way.
      const bare: Record<string, unknown> = { ...note }
      delete bare.suggested
      expect(handedNote(forBryceOf(bare))).toBe(true)
    })

    it('one from Fable keeps what its button asks the chat', () => {
      const ask = 'The rule “Keep the square” is in now. Please carry on.'
      const fb = forBryceOf({ ...note, sentBy: 'Fable', ask: ` ${ask} ` })
      expect(fb).toMatchObject({ kind: 'back', sentBy: 'Fable', ask })
      expect(handedNote(fb)).toBe(true)
      expect(rowNote(fb!, 'Change')).toBe('Note from Fable')
      // Asked about since: the note stays with the question, whole.
      const q = forBryceOf({
        kind: 'ask',
        by: 'Rob Grayson',
        at: AT,
        question: 'Which one?',
        ...exchangeBefore(fb, 'Rob Grayson'),
      })
      expect(standingBack(q)).toEqual(fb)
      for (const bad of [undefined, null, '', ' ', 7, {}]) {
        expect(forBryceOf({ ...note, ask: bad })).not.toHaveProperty('ask')
      }
    })

    it('names the section after whoever sent what is in it', () => {
      const bryces = forBryceOf(note)
      const fables = forBryceOf({ ...note, sentBy: 'Fable' })
      expect(backLabel([bryces])).toBe('From Bryce')
      expect(backLabel([fables])).toBe('From Fable')
      expect(backLabel([fables, bryces])).toBe('From Bryce and Fable')
      expect(backLabel([])).toBe('From Bryce')
    })

    it('a send-back is not one', () => {
      expect(handedNote(forBryceOf(back))).toBe(false)
      expect(handedNote(null)).toBe(false)
    })

    it('a suggestion that answers it keeps that it was a note', () => {
      const s = forBryceOf({
        kind: 'suggest',
        by: 'Rob Grayson',
        at: AT,
        did: 'accept',
        print,
        sentBack: { note: 'Ask them first', by: 'Bryce', handed: true },
      })
      expect(s).toMatchObject({
        sentBack: { note: 'Ask them first', by: 'Bryce', handed: true },
      })
    })
  })

  describe('and asked about', () => {
    const fb = forBryceOf(back)
    const ROB = 'Rob Grayson'

    it('a question from its author keeps the send-back', () => {
      expect(exchangeBefore(fb, ROB)).toEqual({ back: fb })
      // Someone else's question continues nothing of Rob's.
      expect(exchangeBefore(fb, 'Sam')).toEqual({})
      expect(exchangeBefore(null, ROB)).toEqual({})
    })

    it('is read back on the question, and still stands', () => {
      const q = forBryceOf({
        kind: 'ask',
        by: ROB,
        at: AT,
        question: 'The icon or the lockup?',
        back,
        earlier: [
          { question: ' First? ', answer: 'Yes', by: 'Bryce' },
          { question: 'No answer' },
          'not a turn',
        ],
      })
      expect(q).toMatchObject({
        kind: 'ask',
        answer: null,
        back: {
          kind: 'back',
          note: 'Use the green text logo',
          sentBy: 'Bryce',
        },
        earlier: [{ question: 'First?', answer: 'Yes', by: 'Bryce' }],
      })
      expect(isWaiting(q)).toBe(true)
      expect(standingBack(q)).toMatchObject({ note: 'Use the green text logo' })
      expect(rowNote(q!, 'Change')).toBe('Rob asked')
    })

    it('a `back` that is no send-back reads as none', () => {
      const q = forBryceOf({
        kind: 'ask',
        by: ROB,
        at: AT,
        question: 'Why?',
        back: { kind: 'back', at: AT, note: ' ' },
      })
      expect(q).toMatchObject({ back: null })
      expect(standingBack(q)).toBeNull()
    })

    it('a follow-up keeps the answered question, newest six at most', () => {
      const answered = forBryceOf({
        kind: 'ask',
        by: ROB,
        at: AT,
        question: 'Q7',
        answer: 'A7',
        answeredBy: 'Bryce',
        answeredAt: AT,
        back,
        earlier: [1, 2, 3, 4, 5, 6].map(n => ({
          question: `Q${n}`,
          answer: `A${n}`,
          by: 'Bryce',
        })),
      })
      const kept = exchangeBefore(answered, ROB)
      expect(kept.back).toMatchObject({ note: 'Use the green text logo' })
      expect(kept.earlier?.map(t => t.question)).toEqual([
        'Q2',
        'Q3',
        'Q4',
        'Q5',
        'Q6',
        'Q7',
      ])
      expect(kept.earlier?.[5]).toEqual({
        question: 'Q7',
        answer: 'A7',
        by: 'Bryce',
      })
    })

    it('a plain question has nothing before it', () => {
      const q = forBryceOf({ kind: 'ask', by: ROB, at: AT, question: 'Why?' })
      expect(q).not.toHaveProperty('back')
      expect(q).not.toHaveProperty('earlier')
      expect(exchangeBefore(q, ROB)).toEqual({})
      expect(standingBack(q)).toBeNull()
    })
  })
})

describe('the order inside a page in From Rob', () => {
  it('puts Publish first, then questions, then the rest, Reject near last', () => {
    const suggest = (did: string) =>
      forBryceOf({ kind: 'suggest', by: 'Rob', at: AT, did, print })!
    const ask = forBryceOf({
      kind: 'ask',
      by: 'Rob',
      at: AT,
      question: 'Is this x-risk?',
    })!
    const order = [
      suggest('reject'),
      ask,
      suggest('delete'),
      null,
      suggest('later'),
      suggest('accept'),
    ]
      .sort((a, b) => fromRank(a) - fromRank(b))
      .map(fb => (!fb ? 'none' : fb.kind === 'suggest' ? fb.did : 'ask'))
    expect(order).toEqual([
      'accept',
      'ask',
      'later',
      'reject',
      'delete',
      'none',
    ])
  })
})

describe('the questions that head From Rob', () => {
  it('is a question still waiting for an answer, and nothing else', () => {
    const ask = forBryceOf({
      kind: 'ask',
      by: 'Rob',
      at: AT,
      question: 'Is this x-risk?',
    })
    const answered = forBryceOf({
      kind: 'ask',
      by: 'Rob',
      at: AT,
      question: 'Is this x-risk?',
      answer: 'Yes',
      answeredBy: 'Bryce',
    })
    const suggest = forBryceOf({
      kind: 'suggest',
      by: 'Rob',
      at: AT,
      did: 'accept',
      print,
    })
    expect(fromAsked(ask)).toBe(true)
    expect(answered?.kind).toBe('ask')
    expect(fromAsked(answered)).toBe(false)
    expect(fromAsked(suggest)).toBe(false)
    expect(fromAsked(null)).toBe(false)
  })
})

describe('a decision after the item changed', () => {
  const made = print
  const now = { ...print, reply: replyPrint('Listed this week') }

  it('may go when nothing changed since the suggestion', () => {
    expect(unseenParts(made, made, null)).toEqual([])
  })

  it('is stopped once by a change, then goes when the page has read it', () => {
    expect(unseenParts(made, now, null)).toEqual(['reply'])
    expect(unseenParts(made, now, now)).toEqual([])
  })

  it('is stopped again by a change after the page read it', () => {
    const later = { ...now, verdict: hashOf('Reject') }
    expect(unseenParts(made, later, now)).toEqual(['verdict'])
  })

  it('takes a part as seen when it is as the suggestion left it', () => {
    // The page read the new reply draft; the edits are as suggested,
    // whatever the page last read of them.
    const seen = { ...now, edits: editsPrint({ Name: 'B' }) }
    expect(unseenParts(made, now, seen)).toEqual([])
  })

  it('reads back only a whole fingerprint', () => {
    expect(parsePrint(print)).toEqual(print)
    expect(parsePrint({ ...print, reply: 3 })).toBeNull()
    expect(parsePrint({ verdict: 'x' })).toBeNull()
    expect(parsePrint('nope')).toBeNull()
    expect(parsePrint(null)).toBeNull()
  })
})

describe('the page’s drafts', () => {
  const suggestion = (at: string, extra: Record<string, unknown> = {}) =>
    forBryceOf({
      kind: 'suggest',
      by: 'Rob Grayson',
      at,
      did: 'accept',
      print,
      ...extra,
    }) as ForBryce
  const LATER = '2026-11-30T05:00:00.000Z'

  it('notes the time of the suggestion waiting on the row', () => {
    expect(suggestionAt(suggestion(AT))).toBe(AT)
    expect(
      suggestionAt(forBryceOf({ kind: 'ask', at: AT, question: 'Why?' }))
    ).toBeNull()
    expect(suggestionAt(null)).toBeNull()
  })

  it('are made again when a suggestion arrived, changed or went', () => {
    const items = [
      { id: 'a', forBryce: suggestion(AT) },
      { id: 'b', forBryce: suggestion(LATER) },
      { id: 'c', forBryce: null },
      { id: 'd', forBryce: suggestion(AT) },
    ]
    expect(
      staleDrafts(
        {
          // Made before the suggestion arrived.
          a: { seed: null, busy: false },
          // Made on an earlier suggestion.
          b: { seed: AT, busy: false },
          // Made on a suggestion that has gone since.
          c: { seed: AT, busy: false },
          // Made on this one: stays.
          d: { seed: AT, busy: false },
        },
        items
      )
    ).toEqual(['a', 'b', 'c'])
  })

  it('but not while a decision is on its way, or off the list', () => {
    expect(
      staleDrafts(
        { a: { seed: null, busy: true }, z: { seed: null, busy: false } },
        [{ id: 'a', forBryce: suggestion(AT) }]
      )
    ).toEqual([])
  })

  it('start a confirmed Apply from the choice made for the public wording', () => {
    expect(publicSeed(suggestion(AT, { publicChoice: 'internal' }))).toBe(true)
    expect(publicSeed(suggestion(AT, { publicChoice: 'apply' }))).toBe(false)
    expect(publicSeed(suggestion(AT))).toBeNull()
    expect(
      publicSeed(
        suggestion(AT, {
          did: 'reject',
          publicChoice: 'internal',
          reason: 'No',
        })
      )
    ).toBeNull()
  })
})

describe('a decision back to whoever suggested it', () => {
  const d = (over: Partial<Decided> = {}): Decided => ({
    kind: 'decided',
    by: 'Rob Grayson',
    at: AT,
    decidedBy: 'Bryce',
    did: 'accept',
    suggested: 'accept',
    question: null,
    answer: null,
    note: null,
    reason: null,
    changes: [],
    ...over,
  })

  it('reads back as written, and is settled, not waiting', () => {
    const fb = forBryceOf(
      JSON.stringify({
        ...d({ note: 'Good find' }),
        changes: [
          { field: 'Name', from: 'A', to: 'B' },
          { field: 'Logo', from: null, to: null, picture: true, after: true },
          { from: 'no field' },
        ],
      })
    )
    expect(fb).toEqual(
      d({
        note: 'Good find',
        changes: [
          { field: 'Name', from: 'A', to: 'B' },
          { field: 'Logo', from: null, to: null, picture: true, after: true },
        ],
      })
    )
    expect(isWaiting(fb)).toBe(false)
    expect(openSuggestion(fb)).toBeNull()
    expect(fromRank(fb)).toBe(5)
    // An unknown call is no decided record.
    expect(forBryceOf(JSON.stringify({ ...d(), did: 'publish' }))).toBeNull()
  })

  it('tells a plain confirm from one with something to learn', () => {
    expect(plainConfirm(d())).toBe(true)
    expect(plainConfirm(d({ did: 'reject' }))).toBe(false)
    expect(plainConfirm(d({ note: 'Nice' }))).toBe(false)
    expect(
      plainConfirm(d({ changes: [{ field: 'Name', from: 'A', to: 'B' }] }))
    ).toBe(false)
    expect(plainConfirm(d({ suggested: 'ask', question: 'In scope?' }))).toBe(
      false
    )
    expect(overrode(d({ did: 'reject' }))).toBe(true)
    expect(overrode(d({ suggested: 'ask', did: 'reject' }))).toBe(false)
  })

  it('says on a row what happened', () => {
    expect(decidedNote(d(), 'Add')).toBe('Bryce published')
    expect(decidedNote(d({ did: 'reject' }), 'Add')).toBe(
      'Bryce rejected instead'
    )
    expect(
      decidedNote(
        d({ changes: [{ field: 'Name', from: 'A', to: 'B' }], note: 'x' }),
        'Change'
      )
    ).toBe('Bryce applied, with changes · note')
    expect(rowNote(d({ did: 'later' }), 'Add')).toBe(
      'Bryce set aside for a week instead'
    )
  })

  it('compares the fields each side set, a left-out field included', () => {
    const theirs = effectiveEdits({
      Name: 'A',
      Tags: ['x', 'y'],
      Deadline: '2027-01-01',
      '(left out)': ['Location'],
      '(before)': { Name: 'old' },
    })
    expect(theirs).toEqual({
      Name: 'A',
      Tags: ['x', 'y'],
      Deadline: '2027-01-01',
      Location: expect.any(Object),
    })
    const decided = effectiveEdits({
      Name: 'A ',
      Tags: ['x', 'y', 'z'],
      Free: true,
    })
    expect(editsApart(theirs, decided)).toEqual([
      'Tags',
      'Deadline',
      'Location',
      'Free',
    ])
    expect(
      decidedChanges(theirs, decided, {
        Deadline: '2027-01-01',
        Location: 'Paris',
        Free: false,
      })
    ).toEqual([
      { field: 'Tags', from: 'x, y', to: 'x, y, z' },
      { field: 'Location', from: 'Left as the listing has it', to: 'Paris' },
      { field: 'Free', from: 'Not ticked', to: 'Ticked' },
    ])
  })

  it('says a picture changed without its links', () => {
    const pic = [{ url: 'https://example.org/a.png', filename: 'a.png' }]
    const other = [{ url: 'https://example.org/b.png', filename: 'b.png' }]
    expect(decidedChanges({ Logo: pic }, { Logo: other }, {})).toEqual([
      { field: 'Logo', from: null, to: null, picture: true },
    ])
    expect(decidedChanges({ Logo: pic }, { Logo: pic }, {})).toEqual([])
  })

  it('compares texts with their ends trimmed, and empty as empty', () => {
    expect(textChange('Reply draft', 'Thanks ', 'Thanks')).toBeNull()
    expect(textChange('Reply draft', null, '')).toBeNull()
    expect(textChange('Reject reason', 'Too small', null)).toEqual({
      field: 'Reject reason',
      from: 'Too small',
      to: null,
    })
  })

  it('adds a fix after the decision, keeping their value', () => {
    const before = d({ changes: [{ field: 'Name', from: 'A', to: 'B' }] })
    expect(
      withAfter(before, [
        { field: 'Name', from: 'B', to: 'C' },
        { field: 'Host', from: 'X', to: 'Y' },
      ]).changes
    ).toEqual([
      { field: 'Name', from: 'A', to: 'C', after: true },
      { field: 'Host', from: 'X', to: 'Y', after: true },
    ])
    // Back to theirs: off the list.
    expect(
      withAfter(before, [{ field: 'Name', from: 'B', to: 'A' }]).changes
    ).toEqual([])
  })
})
