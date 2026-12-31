import { beforeEach, describe, expect, it, vi } from 'vitest'

// "Bryce checks first" end to end against a stand-in for Airtable: one
// Queue row and its listing held in memory, every request recorded. A
// suggestion, taking it back, confirming it (with both names kept), the
// check that stops a confirm once the item has changed, and a question
// with its answer. No request ever leaves the test.

const mocks = vi.hoisted(() => ({
  listAll: vi.fn(),
  airtableRequest: vi.fn(),
}))
vi.mock('@vercel/blob', () => ({ put: vi.fn(), list: vi.fn() }))
vi.mock('./airtable', () => ({
  airtableRequest: mocks.airtableRequest,
  listAll: mocks.listAll,
  isRecordId: (id: string) => /^rec[A-Za-z0-9]{14}$/.test(id),
}))
vi.mock('next/cache', () => ({
  revalidateTag: vi.fn(),
  revalidatePath: vi.fn(),
  unstable_cache: (fn: unknown) => fn,
}))
vi.mock('./session', () => ({ sealToken: vi.fn() }))
vi.mock('@/lib/assistant/catalog', () => ({ getCatalog: vi.fn() }))

import {
  acceptItem,
  answerItem,
  askItem,
  deleteItem,
  fixItem,
  getQueueItem,
  laterItem,
  LIST_FORMULA,
  listQueue,
  keepNote,
  noteForItem,
  notePicture,
  rejectItem,
  requireSuggestionSeen,
  saveEdits,
  sendBackItem,
  suggestItem,
  undoItem,
  withdrawItem,
  type QueueItem,
  type SuggestInput,
} from './queue'
import { historyOf } from './queue-history'
import { reviewAgainAt } from './queue-later'
import {
  decidedNote,
  handedNote,
  isWaiting,
  plainConfirm,
  rowNote,
  standingBack,
  weeksSeed,
  type Decided,
} from './queue-suggest'
import { timeline } from './queue-timeline'

const QUEUE = 'tblonlKwIFJ7Aa8QN'
const EVENTS = 'tblXbN9swwldwq8f7'
const MAP = 'tblvzbGL9q9dOO9Nc'
const ID = 'recQUEUEROW000001'
const RECORD = 'recLISTING0000001'
const F = {
  title: 'fldeRsOE3DM3R2vbX',
  type: 'fldBc9YIDhjmu58f3',
  source: 'flddKkVy62MAZ8M0J',
  status: 'fldTXGYOoXcUApaI2',
  page: 'fldAMyLjM8CnXSRPX',
  targetTable: 'fld45SUjstUZROuXl',
  targetRecord: 'fldszXtLdUijgFG4l',
  proposal: 'fldgl9Ny2jnu8T0Da',
  verdict: 'fld835yJytaSRAuvB',
  replyDraft: 'fld8lCAVyjDEVZ8VV',
  rejectReason: 'fldYa0cnc5rQxAfAa',
  rejectReply: 'fldUQqwJn7btv6EBP',
  edits: 'fldzCgKQbopgcbrwq',
  decidedAt: 'fldtt7z4lYvAR5t94',
  reviewAgainOn: 'fldm9eFBj0iWuN23P',
  error: 'fldrJcvFN3FCcyQPn',
  history: 'fldjRsqYJAwR6CXpA',
  forBryce: 'fldWFnmC0u06GNC6B',
}
const ROB = 'Rob Grayson'
const BRYCE = 'Bryce'

let row: Record<string, unknown>
let listing: Record<string, unknown>
let writes: { method: string; path: string; fields?: Record<string, unknown> }[]

beforeEach(() => {
  process.env.AIRTABLE_TOKEN = 'test-token'
  process.env.AIRTABLE_BASE_ID = 'appTest'
  // The table's columns, for the needed-field check.
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json({
        tables: [
          {
            id: EVENTS,
            primaryFieldId: 'fldName',
            fields: [
              { id: 'fldName', name: 'Name', type: 'singleLineText' },
              { id: 'fldLogo', name: 'Logo', type: 'multipleAttachments' },
              { id: 'fldHost', name: 'Host name', type: 'singleLineText' },
            ],
          },
        ],
      })
    )
  )
  row = {
    [F.title]: 'AI Safety Forum',
    [F.type]: 'Add',
    [F.source]: 'Form',
    [F.status]: 'Pending',
    [F.page]: '/events',
    [F.targetTable]: EVENTS,
    [F.targetRecord]: RECORD,
    [F.verdict]: 'Publish',
    [F.replyDraft]: 'Thanks, it is listed now.',
    [F.edits]: JSON.stringify({ Name: 'AI Safety Forum' }),
    [F.proposal]: JSON.stringify({
      fields: { Name: 'AI Safety Forum' },
      reply: { to: 'host@example.org', name: 'Host' },
    }),
  }
  listing = {
    Name: 'AI Safety Forum',
    'Host name': 'Forum team',
    Logo: [{ url: 'https://example.org/logo.png' }],
  }
  writes = []
  mocks.listAll.mockReset()
  mocks.listAll.mockResolvedValue([])
  mocks.airtableRequest.mockReset()
  mocks.airtableRequest.mockImplementation(
    async (path: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET'
      const body = init?.body
        ? (JSON.parse(String(init.body)) as { fields: Record<string, unknown> })
        : null
      if (method !== 'GET') writes.push({ method, path, fields: body?.fields })
      if (path.startsWith(`${QUEUE}/${ID}`)) {
        for (const [k, v] of Object.entries(body?.fields ?? {})) {
          if (v === null) delete row[k]
          else row[k] = v
        }
        return Response.json({
          id: ID,
          createdTime: '2026-11-29T00:00:00.000Z',
          fields: row,
        })
      }
      if (path.startsWith(`${EVENTS}/${RECORD}`)) {
        Object.assign(listing, body?.fields ?? {})
        return Response.json({ id: RECORD, fields: listing })
      }
      return new Response('not here', { status: 404 })
    }
  )
})

const current = async (): Promise<QueueItem> => {
  const i = await getQueueItem(ID)
  if (!i) throw new Error('row gone')
  return i
}
const history = () =>
  JSON.parse(String(row[F.history] ?? '[]')) as {
    did: string
    by: string | null
    suggested?: { by: string | null; did: string }
    note?: string
  }[]
/** The decided record on the row, for Rob. */
const decided = async (): Promise<Decided> => {
  const fb = (await current()).forBryce
  if (fb?.kind !== 'decided') throw new Error(`no decided record: ${fb?.kind}`)
  return fb
}
const last = () => history()[history().length - 1]

function suggestion(over: Partial<SuggestInput> = {}): SuggestInput {
  return {
    did: 'accept',
    edits: { Name: 'AI Safety Forum 2027' },
    replyDraft: 'Thanks, it is on /events now.',
    keep: [],
    publicWording: null,
    reason: 'In scope and every field checks out',
    rejectReply: null,
    ...over,
  }
}

describe('a suggestion', () => {
  it('leaves the row Pending and writes nothing but the row’s own fields', async () => {
    await suggestItem(await current(), suggestion(), ROB)
    // One write, to the Queue row: no Publish?, no status, no decision.
    expect(writes.map(w => `${w.method} ${w.path.split('?')[0]}`)).toEqual([
      `PATCH ${QUEUE}/${ID}`,
    ])
    expect(Object.keys(writes[0].fields ?? {}).sort()).toEqual(
      [F.edits, F.replyDraft, F.forBryce, F.history].sort()
    )
    expect(listing['Publish?']).toBeUndefined()
    const now = await current()
    expect(now.status).toBe('Pending')
    expect(now.decidedAt).toBeNull()
    expect(now.edits).toEqual({ Name: 'AI Safety Forum 2027' })
    expect(now.replyDraft).toBe('Thanks, it is on /events now.')
    expect(now.forBryce).toMatchObject({
      kind: 'suggest',
      by: ROB,
      did: 'accept',
      reason: 'In scope and every field checks out',
      edited: ['Name'],
    })
    expect(last()).toMatchObject({
      did: 'suggest',
      by: ROB,
      suggested: { by: ROB, did: 'accept' },
    })
  })

  it('runs the decision’s own checks at once and writes nothing on a refusal', async () => {
    delete listing['Host name']
    await expect(
      suggestItem(await current(), suggestion(), ROB)
    ).rejects.toMatchObject({
      status: 422,
      message: expect.stringContaining('Host name'),
    })
    expect(writes).toEqual([])
    // Delete is refused on a live listing, as Delete itself is.
    listing['Host name'] = 'Forum team'
    listing['Publish?'] = true
    await expect(
      suggestItem(await current(), suggestion({ did: 'delete' }), ROB)
    ).rejects.toMatchObject({ status: 409 })
    expect(writes).toEqual([])
  })

  it('refuses a second one while the first waits, and a decided item', async () => {
    await suggestItem(await current(), suggestion(), ROB)
    await expect(
      suggestItem(await current(), suggestion({ did: 'reject' }), ROB)
    ).rejects.toMatchObject({ status: 409 })
    row[F.status] = 'Applied'
    delete row[F.forBryce]
    await expect(
      suggestItem(await current(), suggestion(), ROB)
    ).rejects.toMatchObject({ status: 409 })
  })

  it('can be taken back by its author until someone acts', async () => {
    await suggestItem(await current(), suggestion({ did: 'later' }), ROB)
    // Another teammate whose decisions are checked first can't take it back.
    await expect(
      withdrawItem(await current(), 'Sam Lee', false)
    ).rejects.toMatchObject({ status: 403 })
    await withdrawItem(await current(), ROB, false)
    const now = await current()
    expect(now.forBryce).toBeNull()
    expect(now.status).toBe('Pending')
    expect(now.reviewAgainOn).toBeNull()
    expect(last()).toMatchObject({
      did: 'withdraw',
      by: ROB,
      suggested: { by: ROB, did: 'later' },
    })
    // Nothing left to take back.
    await expect(
      withdrawItem(await current(), ROB, false)
    ).rejects.toMatchObject({ status: 409 })
  })

  it('can be dismissed by someone with full edit, on a row a bot closed', async () => {
    await suggestItem(await current(), suggestion(), ROB)
    row[F.status] = 'Closed'
    row[F.error] = 'Published outside the queue'
    await withdrawItem(await current(), BRYCE, true)
    expect((await current()).forBryce).toBeNull()
    expect(last()).toMatchObject({
      did: 'withdraw',
      by: BRYCE,
      suggested: { by: ROB, did: 'accept' },
    })
  })

  it('locks the item for its author: edits wait until it is taken back', async () => {
    await suggestItem(await current(), suggestion(), ROB)
    await expect(
      saveEdits(await current(), { Name: 'Changed' }, undefined, ['Name'], {
        by: ROB,
        checkFirst: true,
      })
    ).rejects.toMatchObject({ status: 409 })
  })

  it('locks it for anyone else who can only suggest, a new name included', async () => {
    await suggestItem(await current(), suggestion(), ROB)
    const before = row[F.edits]
    await expect(
      saveEdits(await current(), { Name: 'Changed' }, undefined, ['Name'], {
        by: 'Robert Grayson',
        checkFirst: true,
      })
    ).rejects.toMatchObject({
      status: 409,
      message: expect.stringContaining(
        'Rob suggested Publish on this, and it waits for Bryce'
      ),
    })
    expect(row[F.edits]).toBe(before)
  })
})

describe('confirming a suggestion', () => {
  it('Publish: goes live, leaves Rob the decision in the same write, keeps both names', async () => {
    await suggestItem(await current(), suggestion(), ROB)
    const item = await current()
    const s = item.forBryce
    if (s?.kind !== 'suggest') throw new Error('no suggestion')
    requireSuggestionSeen(item, s.at)
    writes = []
    await acceptItem(item, item.edits ?? {}, item.replyDraft, [], null, BRYCE)
    expect(listing['Publish?']).toBe(true)
    const rowWrites = writes.filter(w => w.path.startsWith(QUEUE))
    const final = rowWrites[rowWrites.length - 1].fields ?? {}
    expect(final[F.status]).toBe('Applied')
    expect(JSON.parse(String(final[F.forBryce]))).toMatchObject({
      kind: 'decided',
    })
    expect(F.history in final).toBe(true)
    const d = await decided()
    expect(d).toMatchObject({
      by: ROB,
      decidedBy: BRYCE,
      did: 'accept',
      suggested: 'accept',
      note: null,
      changes: [],
    })
    expect(plainConfirm(d)).toBe(true)
    expect(last()).toMatchObject({
      did: 'accept',
      by: BRYCE,
      suggested: { by: ROB, did: 'accept' },
    })
    expect(last().note).toBeUndefined()
  })

  it('Reject: as suggested, with the decider’s and the suggester’s names', async () => {
    await suggestItem(
      await current(),
      suggestion({
        did: 'reject',
        reason: 'Not about AI safety',
        rejectReply: 'Thanks, but it is outside what the site lists.',
      }),
      ROB
    )
    const item = await current()
    requireSuggestionSeen(item, item.forBryce?.at ?? null)
    expect(item.forBryce).toMatchObject({
      reason: 'Not about AI safety',
      rejectReply: 'Thanks, but it is outside what the site lists.',
    })
    await rejectItem(
      item,
      'Not about AI safety',
      'Thanks, but it is outside what the site lists.',
      BRYCE
    )
    const now = await current()
    expect(now.status).toBe('Rejected')
    expect(now.rejectReason).toBe('Not about AI safety')
    expect(await decided()).toMatchObject({
      did: 'reject',
      suggested: 'reject',
      reason: 'Not about AI safety',
      changes: [],
    })
    expect(last()).toMatchObject({
      did: 'reject',
      by: BRYCE,
      suggested: { by: ROB, did: 'reject' },
    })
  })

  it('a saved reply is in Rob’s Gmail only while it is this decision’s', async () => {
    const decided = '2026-12-20T10:00:00.000Z'
    const saved = (since: string) =>
      JSON.stringify({
        reply: {
          to: 'host@example.org',
          saved: { since, draft: 'r-1', mailbox: 'rob' },
        },
      })
    row[F.status] = 'Applied'
    row[F.decidedAt] = decided
    row[F.proposal] = saved(decided)
    expect((await current()).replyBox).toBe('rob')
    row[F.proposal] = saved('2026-12-19T10:00:00.000Z')
    expect((await current()).replyBox).toBe('bryce')
    // The answer to a question about it is kept as the outcome instead.
    row[F.proposal] = JSON.stringify({
      reply: {
        to: 'host@example.org',
        outcome: { since: decided, draft: 'r-2', mailbox: 'rob' },
      },
    })
    expect((await current()).replyBox).toBe('rob')
  })

  it('keeps whether the spot on the map was the suggested one', async () => {
    row[F.page] = '/map'
    row[F.targetTable] = MAP
    row[F.edits] = null
    const at = { x: 12, y: 8 }
    const send = async (over: Record<string, unknown>) => {
      delete row[F.forBryce]
      await suggestItem(await current(), suggestion(over), ROB)
      return ((await current()).forBryce as { spot?: string }).spot
    }
    expect(await send({ edits: at, spotFilled: true })).toBe('suggested')
    // Kept through a send-back, it is still the site's; moved since, theirs.
    expect(await send({ edits: at, spotFilled: false })).toBe('suggested')
    const moved = { x: 20, y: 8 }
    expect(await send({ edits: moved, spotFilled: false })).toBe('picked')
    // A page loaded before it said so can't tell.
    expect(await send({ edits: { x: 30, y: 8 } })).toBeUndefined()
  })

  it('never says a spot from before that was kept was picked', async () => {
    row[F.page] = '/map'
    row[F.targetTable] = MAP
    row[F.edits] = JSON.stringify({ x: 12, y: 8 })
    row[F.history] = JSON.stringify([
      {
        at: '2026-12-20T10:00:00.000Z',
        by: ROB,
        did: 'suggest',
        suggested: { by: ROB, did: 'accept' },
      },
    ])
    await suggestItem(
      await current(),
      suggestion({ edits: { x: 12, y: 8 }, spotFilled: false }),
      ROB
    )
    expect((await current()).forBryce).not.toHaveProperty('spot')
  })

  it('a picture changed by hand goes on the item’s History, live or not', async () => {
    await notePicture(ID, 'Logo', 'new', ROB)
    expect(last()).toMatchObject({ by: ROB, did: 'fix', fields: ['Logo'] })
    await notePicture(ID, 'Logo', 'undone', ROB)
    expect(last()).toMatchObject({ fields: ['the undone change to Logo'] })
    row[F.status] = 'Applied'
    await notePicture(ID, 'Logo', 'removed', ROB)
    expect(last()).toMatchObject({ fields: ['the removal of Logo'] })
    row[F.status] = 'Closed'
    writes.length = 0
    await notePicture(ID, 'Logo', 'new', ROB)
    expect(writes).toEqual([])
  })

  it('Reject: the note goes beside the reason, never in its place', async () => {
    await suggestItem(
      await current(),
      suggestion({
        did: 'reject',
        reason: 'Not about AI safety',
        note: '  Could you check the logo?  ',
      }),
      ROB
    )
    expect((await current()).forBryce).toMatchObject({
      reason: 'Not about AI safety',
      note: 'Could you check the logo?',
    })
    expect(last().note).toBe('Not about AI safety · Could you check the logo?')
  })

  it('Reject: a note goes even with no reason, and no other call has one', async () => {
    await suggestItem(
      await current(),
      suggestion({ did: 'reject', reason: '', note: 'Borderline' }),
      ROB
    )
    expect((await current()).forBryce).toMatchObject({
      reason: null,
      note: 'Borderline',
    })
    delete row[F.forBryce]
    await suggestItem(await current(), suggestion({ note: 'Borderline' }), ROB)
    expect((await current()).forBryce).not.toHaveProperty('note')
  })

  it('deciding differently keeps what was suggested', async () => {
    await suggestItem(await current(), suggestion(), ROB)
    const item = await current()
    requireSuggestionSeen(item, item.forBryce?.at ?? null)
    await laterItem(item, BRYCE)
    const d = await decided()
    expect(d).toMatchObject({ did: 'later', suggested: 'accept', changes: [] })
    expect(plainConfirm(d)).toBe(false)
    expect(last()).toMatchObject({
      did: 'later',
      by: BRYCE,
      suggested: { by: ROB, did: 'accept' },
    })
  })

  it('Review again: the weeks go with it, and confirm as suggested', async () => {
    await suggestItem(
      await current(),
      suggestion({ did: 'later', weeks: 3 }),
      ROB
    )
    const item = await current()
    expect(weeksSeed(item.forBryce)).toBe(3)
    expect(rowNote(item.forBryce!, 'Add')).toBe(
      'Rob suggests Review again in 3 weeks'
    )
    expect(last()).toMatchObject({
      did: 'suggest',
      suggested: { by: ROB, did: 'later', weeks: 3 },
    })
    await laterItem(item, BRYCE, null, 3)
    const now = await current()
    expect(last()).toMatchObject({ did: 'later', by: BRYCE, weeks: 3 })
    const at = now.history?.at(-1)?.at ?? ''
    expect(now.reviewAgainOn).toBe(reviewAgainAt(Date.parse(at), 3))
    const d = await decided()
    expect(d).toMatchObject({ did: 'later', weeks: 3, suggestedWeeks: 3 })
    expect(plainConfirm(d)).toBe(true)
    expect(decidedNote(d, 'Add')).toBe('Bryce set aside for 3 weeks')
  })

  it('Review again in another number of weeks tells them so', async () => {
    await suggestItem(await current(), suggestion({ did: 'later' }), ROB)
    await laterItem(await current(), BRYCE, null, 6)
    const d = await decided()
    expect(d).toMatchObject({
      did: 'later',
      weeks: 6,
      changes: [{ field: 'Review again in', from: 'a week', to: '6 weeks' }],
    })
    expect(d.suggestedWeeks).toBeUndefined()
    expect(plainConfirm(d)).toBe(false)
    // Rejected once it is back, before they read that: no weeks left on it.
    row[F.reviewAgainOn] = null
    await rejectItem(await current(), 'Not in scope', null, BRYCE)
    const later = await decided()
    expect(later).toMatchObject({ did: 'reject', suggested: 'later' })
    expect(later.weeks).toBeUndefined()
  })

  it('a suggested wait sent back or taken back keeps its weeks', async () => {
    await suggestItem(
      await current(),
      suggestion({ did: 'later', weeks: 4 }),
      ROB
    )
    const item = await current()
    await sendBackItem(item, 'Two is enough', item.forBryce!.at, BRYCE)
    expect((await current()).forBryce).toMatchObject({
      kind: 'back',
      suggested: 'later',
      weeks: 4,
    })
    expect(last()).toMatchObject({
      did: 'back',
      suggested: { did: 'later', weeks: 4 },
    })
    await suggestItem(
      await current(),
      suggestion({ did: 'later', weeks: 2 }),
      ROB
    )
    await withdrawItem(await current(), ROB, false)
    expect(last()).toMatchObject({
      did: 'withdraw',
      suggested: { did: 'later', weeks: 2 },
    })
  })

  it('Delete: closes the row and leaves Rob the decision', async () => {
    await suggestItem(await current(), suggestion({ did: 'delete' }), ROB)
    const item = await current()
    await deleteItem(item, BRYCE, 'Thanks for catching it')
    const now = await current()
    expect(now.status).toBe('Closed')
    expect(await decided()).toMatchObject({
      did: 'delete',
      suggested: 'delete',
      note: 'Thanks for catching it',
    })
    expect(last()).toMatchObject({
      did: 'delete',
      suggested: { by: ROB },
      note: 'Thanks for catching it',
    })
  })
})

// Bryce, 9 Dec 2026: "Rob should see what changes I made before publishing
// … he definitely needs to know what the decision is … I should be able to
// write a note to him, because he needs to learn from my decisions".
describe('what goes back to Rob', () => {
  const suggestThenOpen = async (over: Partial<SuggestInput> = {}) => {
    await suggestItem(await current(), suggestion(over), ROB)
    return current()
  }

  it('keeps what Rob sent on the suggestion itself', async () => {
    const item = await suggestThenOpen()
    expect(item.forBryce).toMatchObject({
      sentEdits: { Name: 'AI Safety Forum 2027' },
      sentReply: 'Thanks, it is on /events now.',
    })
  })

  it('names each field Bryce changed from Rob’s, with both values, and his note', async () => {
    await suggestThenOpen()
    // Bryce edits before he decides: his edits go onto the row first.
    await saveEdits(
      await current(),
      { Name: 'AI Safety Forum, 2027', 'Host name': 'The Forum team' },
      'Thanks! It is on the site now.',
      ['Name', 'Host name'],
      { by: BRYCE, checkFirst: false }
    )
    const item = await current()
    requireSuggestionSeen(item, item.forBryce?.at ?? null)
    await acceptItem(
      item,
      item.edits ?? {},
      'Thanks! It is on the site now.',
      [],
      null,
      BRYCE,
      '  Commas between a name and a year, please.  '
    )
    const d = await decided()
    expect(d.note).toBe('Commas between a name and a year, please.')
    expect(d.changes).toEqual([
      {
        field: 'Name',
        from: 'AI Safety Forum 2027',
        to: 'AI Safety Forum, 2027',
      },
      // Rob left it alone: his value is the record's own.
      { field: 'Host name', from: 'Forum team', to: 'The Forum team' },
      {
        field: 'Reply draft',
        from: 'Thanks, it is on /events now.',
        to: 'Thanks! It is on the site now.',
      },
    ])
    expect(plainConfirm(d)).toBe(false)
    // The note outlives Rob's Got it, on the History line.
    expect(last()).toMatchObject({
      did: 'accept',
      note: 'Commas between a name and a year, please.',
    })
  })

  it('a field Bryce put back as it was shows the record’s value as his', async () => {
    const item = await suggestThenOpen()
    await acceptItem(item, {}, item.replyDraft, [], null, BRYCE)
    expect((await decided()).changes).toEqual([
      { field: 'Name', from: 'AI Safety Forum 2027', to: 'AI Safety Forum' },
    ])
  })

  it('a suggestion from before Rob’s edits were kept is read from the row before Bryce’s first save', async () => {
    const item = await suggestThenOpen()
    const fb = item.forBryce
    if (fb?.kind !== 'suggest') throw new Error('no suggestion')
    const { sentEdits: _e, sentReply: _r, ...old } = fb
    row[F.forBryce] = JSON.stringify(old)
    await saveEdits(
      await current(),
      { Name: 'AI Safety Forum, 2027' },
      undefined,
      ['Name'],
      { by: BRYCE, checkFirst: false }
    )
    expect((await current()).forBryce).toMatchObject({
      sentEdits: { Name: 'AI Safety Forum 2027' },
    })
    const now = await current()
    await acceptItem(now, now.edits ?? {}, now.replyDraft, [], null, BRYCE)
    expect((await decided()).changes).toEqual([
      {
        field: 'Name',
        from: 'AI Safety Forum 2027',
        to: 'AI Safety Forum, 2027',
      },
    ])
  })

  it('a Reject instead of Rob’s Publish: the call, and the reason', async () => {
    const item = await suggestThenOpen()
    await rejectItem(item, 'Not about AI safety', null, BRYCE)
    expect(await decided()).toMatchObject({
      did: 'reject',
      suggested: 'accept',
      reason: 'Not about AI safety',
      changes: [],
    })
  })

  it('Rob’s Reject with another reason and decline text', async () => {
    const item = await suggestThenOpen({
      did: 'reject',
      reason: 'Too small',
      rejectReply: 'Thanks, but it is too small for the site.',
    })
    await rejectItem(
      item,
      'Not about AI safety',
      'Thanks, but it is outside what the site lists.',
      BRYCE
    )
    expect((await decided()).changes).toEqual([
      { field: 'Reject reason', from: 'Too small', to: 'Not about AI safety' },
      {
        field: 'Decline text',
        from: 'Thanks, but it is too small for the site.',
        to: 'Thanks, but it is outside what the site lists.',
      },
    ])
  })

  it('Got it clears it, by Rob alone, with no History line', async () => {
    const item = await suggestThenOpen()
    await acceptItem(item, item.edits ?? {}, item.replyDraft, [], null, BRYCE)
    const lines = history().length
    await expect(
      withdrawItem(await current(), 'Sam Lee', false)
    ).rejects.toMatchObject({ status: 403 })
    await withdrawItem(await current(), ROB, false)
    expect((await current()).forBryce).toBeNull()
    expect(history().length).toBe(lines)
  })

  // Bryce, 31 Dec 2026, on a Publish undone seven seconds later: "When I
  // undid this, it lost Rob's suggestion."
  describe('an Undo puts Rob’s suggestion back in its place', () => {
    it('whole, after a Publish', async () => {
      const item = await suggestThenOpen()
      await acceptItem(item, item.edits ?? {}, item.replyDraft, [], null, BRYCE)
      await decided()
      await undoItem(await current(), BRYCE)
      expect((await current()).status).toBe('Pending')
      expect((await current()).forBryce).toEqual(item.forBryce)
    })

    it('after a Reject, and after Review again', async () => {
      const item = await suggestThenOpen()
      await rejectItem(item, 'Too small', null, BRYCE)
      await undoItem(await current(), BRYCE)
      expect((await current()).forBryce).toEqual(item.forBryce)
      await laterItem(await current(), BRYCE, null, 2)
      expect((await current()).forBryce?.kind).toBe('decided')
      await undoItem(await current(), BRYCE)
      expect((await current()).forBryce).toEqual(item.forBryce)
    })

    it('every time, and it can then be decided as before', async () => {
      const item = await suggestThenOpen()
      for (let i = 0; i < 3; i++) {
        const now = await current()
        requireSuggestionSeen(now, item.forBryce!.at)
        await acceptItem(now, now.edits ?? {}, now.replyDraft, [], null, BRYCE)
        expect(last()).toMatchObject({
          did: 'accept',
          suggested: { by: ROB, did: 'accept' },
        })
        await undoItem(await current(), BRYCE)
      }
      expect((await current()).forBryce).toEqual(item.forBryce)
      // Spent copies don't pile up in the History field.
      expect(String(row[F.history])).not.toContain('"had"')
    })

    it('after Rob’s Got it too', async () => {
      const item = await suggestThenOpen()
      await acceptItem(item, item.edits ?? {}, item.replyDraft, [], null, BRYCE)
      await withdrawItem(await current(), ROB, false)
      await undoItem(await current(), BRYCE)
      expect((await current()).forBryce).toEqual(item.forBryce)
    })

    it('a question waiting on it, the same way', async () => {
      await askItem(await current(), 'Is this in scope?', ROB)
      const item = await current()
      await rejectItem(item, 'Too small', null, BRYCE)
      await undoItem(await current(), BRYCE)
      expect((await current()).forBryce).toEqual(item.forBryce)
    })

    it('but never over something newer', async () => {
      const item = await suggestThenOpen()
      await acceptItem(item, item.edits ?? {}, item.replyDraft, [], null, BRYCE)
      await withdrawItem(await current(), ROB, false)
      await askItem(await current(), 'Is the date right?', ROB)
      await undoItem(await current(), BRYCE)
      expect((await current()).forBryce).toMatchObject({
        kind: 'ask',
        question: 'Is the date right?',
      })
    })

    it('nor something Rob has read and is done with', async () => {
      await askItem(await current(), 'Is this in scope?', ROB)
      await answerItem(await current(), 'Yes', BRYCE)
      const item = await current()
      await acceptItem(item, item.edits ?? {}, item.replyDraft, [], null, BRYCE)
      await withdrawItem(await current(), ROB, false)
      await undoItem(await current(), BRYCE)
      expect((await current()).forBryce).toBeNull()
    })

    it('and a decision with nothing behind it leaves nothing', async () => {
      const item = await current()
      await acceptItem(item, item.edits ?? {}, item.replyDraft, [], null, BRYCE)
      await undoItem(await current(), BRYCE)
      expect((await current()).forBryce).toBeNull()
    })

    it('never sends the kept copy to the page', async () => {
      const item = await suggestThenOpen()
      await acceptItem(item, item.edits ?? {}, item.replyDraft, [], null, BRYCE)
      expect(String(row[F.history])).toContain('"had"')
      expect(JSON.stringify((await current()).history)).not.toContain('"had"')
    })
  })

  it('a field fixed after it went live is added, marked after', async () => {
    const item = await suggestThenOpen()
    await acceptItem(item, item.edits ?? {}, item.replyDraft, [], null, BRYCE)
    await fixItem(await current(), { 'Host name': 'The Forum team' }, BRYCE)
    expect((await decided()).changes).toEqual([
      {
        field: 'Host name',
        from: 'Forum team',
        to: 'The Forum team',
        after: true,
      },
    ])
    // Read and cleared: a later fix starts a new one about the Publish.
    await withdrawItem(await current(), ROB, false)
    await fixItem(await current(), { 'Host name': 'Forum crew' }, BRYCE)
    expect(await decided()).toMatchObject({
      by: ROB,
      did: 'accept',
      suggested: 'accept',
      changes: [
        {
          field: 'Host name',
          from: 'The Forum team',
          to: 'Forum crew',
          after: true,
        },
      ],
    })
  })

  it('the changes stay on the History line once Rob has read them', async () => {
    const item = await suggestThenOpen()
    await acceptItem(
      item,
      { Name: 'AI Safety Forum, 2027' },
      item.replyDraft,
      [],
      null,
      BRYCE
    )
    await withdrawItem(await current(), ROB, false)
    const name = {
      field: 'Name',
      from: 'AI Safety Forum 2027',
      to: 'AI Safety Forum, 2027',
    }
    expect((await current()).history?.at(-1)).toMatchObject({
      did: 'accept',
      changes: [name],
    })
    // An edit after that keeps its own.
    await fixItem(await current(), { 'Host name': 'Forum crew' }, BRYCE)
    expect((await current()).history?.at(-1)).toMatchObject({
      did: 'fix',
      changes: [{ field: 'Host name', from: 'Forum team', to: 'Forum crew' }],
    })
  })

  it('a logo Bryce changed first is on Rob’s card, not "nothing changed"', async () => {
    await suggestThenOpen()
    await notePicture(ID, 'Logo', 'new', BRYCE)
    const item = await current()
    await acceptItem(item, item.edits ?? {}, item.replyDraft, [], null, BRYCE)
    const d = await decided()
    expect(d.changes).toMatchObject([{ field: 'Logo', picture: true }])
    expect(d.changes[0].after).toBeUndefined()
    expect(plainConfirm(d)).toBe(false)
    expect(decidedNote(d, 'Add')).toBe('Bryce published, with changes')
    // Read from History: the record itself keeps only what nothing else has.
    expect(JSON.parse(String(row[F.forBryce]))).toMatchObject({ changes: [] })
  })

  it('a logo changed after it went live comes back to Rob, read or not', async () => {
    const item = await suggestThenOpen()
    await acceptItem(item, item.edits ?? {}, item.replyDraft, [], null, BRYCE)
    await notePicture(ID, 'Logo', 'new', BRYCE)
    const logo = [{ field: 'Logo', picture: true, after: true }]
    expect((await decided()).changes).toMatchObject(logo)
    await withdrawItem(await current(), ROB, false)
    // One put back is nothing to tell him about.
    await notePicture(ID, 'Logo', 'undone', BRYCE)
    expect((await current()).forBryce).toBeNull()
    await notePicture(ID, 'Logo', 'new', BRYCE)
    expect((await decided()).changes).toMatchObject(logo)
    // A field fixed on top of it is stored without the logo.
    await fixItem(await current(), { 'Host name': 'Forum crew' }, BRYCE)
    expect((await decided()).changes.map(c => c.field)).toEqual([
      'Host name',
      'Logo',
    ])
    expect(JSON.parse(String(row[F.forBryce])).changes).toHaveLength(1)
  })

  it('nothing goes back when the decider is the one who suggested it', async () => {
    const item = await suggestThenOpen()
    await acceptItem(item, item.edits ?? {}, item.replyDraft, [], null, ROB)
    expect((await current()).forBryce).toBeNull()
  })
})

describe('the check before a confirm (412)', () => {
  const suggested = async (over: Partial<SuggestInput> = {}) => {
    await suggestItem(await current(), suggestion(over), ROB)
    const s = (await current()).forBryce
    if (s?.kind !== 'suggest') throw new Error('no suggestion')
    return s.at
  }
  const refusal = async (seen: string | null) => {
    try {
      requireSuggestionSeen(await current(), seen)
      return null
    } catch (e) {
      return e as { status: number; message: string }
    }
  }

  it('passes when the page showed this suggestion on the item as it is', async () => {
    const at = await suggested()
    expect(await refusal(at)).toBeNull()
  })

  it('refuses a page that loaded before the suggestion', async () => {
    await suggested()
    expect(await refusal(null)).toMatchObject({
      status: 412,
      message: expect.stringContaining('Rob suggested Publish'),
    })
    expect(await refusal('2026-11-01T00:00:00.000Z')).toMatchObject({
      status: 412,
    })
  })

  // 22 Dec 2026, EA Student Blogging Hackathon: "Reject failed · The reply
  // draft changed after Rob suggested Reject", nine hours after the Mac
  // had filled the draft in and the page had shown it.
  it('passes whatever was updated on the item since', async () => {
    row[F.replyDraft] = undefined
    const at = await suggested({ did: 'reject', replyDraft: null })
    row[F.replyDraft] = 'Added, thanks – it’s on aisafety.com/events.'
    expect(await refusal(at)).toBeNull()
    row[F.verdict] = 'Unsure'
    row[F.edits] = JSON.stringify({ Name: 'Something else' })
    row[F.targetRecord] = 'recSOMETHINGELSE1'
    expect(await refusal(at)).toBeNull()
  })

  it('confirms or decides differently after that, clearing For Bryce', async () => {
    const at = await suggested()
    row[F.verdict] = 'Reject'
    const item = await current()
    requireSuggestionSeen(item, at)
    await rejectItem(item, 'Not about AI safety', null, BRYCE)
    expect((await current()).status).toBe('Rejected')
    expect((await current()).forBryce).toMatchObject({
      kind: 'decided',
      did: 'reject',
    })
    expect(last()).toMatchObject({
      did: 'reject',
      by: BRYCE,
      suggested: { by: ROB, did: 'accept' },
    })
  })

  describe('the fingerprint, when the decider edits the item first', () => {
    const save = async () =>
      saveEdits(
        await current(),
        { Name: 'AI Safety Forum, 2027' },
        'Thanks! It is on the site now.',
        ['Name'],
        { by: BRYCE, checkFirst: false }
      )
    const prints = async () => {
      const item = await current()
      const s = item.forBryce
      if (s?.kind !== 'suggest' || !item.print) throw new Error('no print')
      return { made: s.print, now: item.print }
    }

    it('follows their edits and reply draft', async () => {
      await suggested()
      await save()
      const { made, now } = await prints()
      expect(made).toEqual(now)
      expect((await current()).edits).toEqual({ Name: 'AI Safety Forum, 2027' })
    })

    it('but not over a change from elsewhere, each part by itself', async () => {
      await suggested()
      row[F.edits] = JSON.stringify({ Name: 'Changed somewhere else' })
      await save()
      const { made, now } = await prints()
      expect(made.edits).not.toBe(now.edits)
      expect(made.reply).toBe(now.reply)
    })
  })
})

describe('sending a suggestion back', () => {
  /** Rob's suggestion on the row, and the time the page showed it with. */
  const suggested = async (over: Partial<SuggestInput> = {}) => {
    await suggestItem(await current(), suggestion(over), ROB)
    const item = await current()
    const s = item.forBryce
    if (s?.kind !== 'suggest') throw new Error('no suggestion')
    return { item, at: s.at }
  }

  it('gives it back to Rob with the note, decides nothing, and keeps his edits', async () => {
    const { item, at } = await suggested()
    writes = []
    await sendBackItem(
      item,
      'Use the green text logo from the footer',
      at,
      BRYCE
    )
    // One write, to the Queue row: nothing on the listing.
    expect(writes.map(w => `${w.method} ${w.path.split('?')[0]}`)).toEqual([
      `PATCH ${QUEUE}/${ID}`,
    ])
    expect(Object.keys(writes[0].fields ?? {}).sort()).toEqual(
      [F.forBryce, F.history].sort()
    )
    expect(listing['Publish?']).toBeUndefined()
    const now = await current()
    expect(now.status).toBe('Pending')
    expect(now.decidedAt).toBeNull()
    expect(now.edits).toEqual({ Name: 'AI Safety Forum 2027' })
    expect(now.forBryce).toMatchObject({
      kind: 'back',
      by: ROB,
      sentBy: BRYCE,
      note: 'Use the green text logo from the footer',
      suggested: 'accept',
      reason: 'In scope and every field checks out',
    })
    // Rob's to change now: nothing waits for Bryce on it.
    expect(isWaiting(now.forBryce)).toBe(false)
    expect(last()).toMatchObject({
      did: 'back',
      by: BRYCE,
      suggested: { by: ROB, did: 'accept' },
      note: 'Use the green text logo from the footer',
    })
  })

  it('wants a note, the suggestion the page showed, and someone else’s', async () => {
    const { item, at } = await suggested()
    writes = []
    await expect(sendBackItem(item, '  ', at, BRYCE)).rejects.toMatchObject({
      status: 400,
    })
    await expect(
      sendBackItem(item, 'Change the logo', '2026-01-01T00:00:00.000Z', BRYCE)
    ).rejects.toMatchObject({ status: 409 })
    await expect(
      sendBackItem(item, 'Change the logo', at, ROB)
    ).rejects.toMatchObject({ status: 409 })
    expect(writes).toEqual([])
  })

  it('needs a suggestion waiting on an open item', async () => {
    await expect(
      sendBackItem(await current(), 'Change the logo', null, BRYCE)
    ).rejects.toMatchObject({ status: 409 })
    await askItem(await current(), 'Is this in scope?', ROB)
    await expect(
      sendBackItem(await current(), 'Change the logo', null, BRYCE)
    ).rejects.toMatchObject({ status: 409 })
    const { at } = await (async () => {
      await withdrawItem(await current(), ROB, false)
      return suggested()
    })()
    row[F.status] = 'Applied'
    await expect(
      sendBackItem(await current(), 'Change the logo', at, BRYCE)
    ).rejects.toMatchObject({ status: 409 })
  })

  it('Rob suggests again: the new suggestion keeps the note for Bryce', async () => {
    const { item, at } = await suggested()
    await sendBackItem(item, 'Use the green text logo', at, BRYCE)
    await suggestItem(
      await current(),
      suggestion({ edits: { Name: 'AI Safety Forum' } }),
      ROB
    )
    expect((await current()).forBryce).toMatchObject({
      kind: 'suggest',
      by: ROB,
      sentBack: { note: 'Use the green text logo', by: BRYCE },
    })
  })

  it('Rob can ask instead, and a question takes its place', async () => {
    const { item, at } = await suggested()
    await sendBackItem(item, 'Which logo is theirs?', at, BRYCE)
    await askItem(await current(), 'The header or the footer one?', ROB)
    expect((await current()).forBryce).toMatchObject({
      kind: 'ask',
      question: 'The header or the footer one?',
    })
  })

  describe('a reply to the note', () => {
    /** Sent back with a note, then Rob's question about it. */
    const replied = async () => {
      const { item, at } = await suggested()
      await sendBackItem(item, 'Use the logo in their header', at, BRYCE)
      await askItem(await current(), 'The icon or the full lockup?', ROB)
      return current()
    }

    it('keeps the send-back with the question, and waits for Bryce', async () => {
      const now = await replied()
      expect(now.forBryce).toMatchObject({
        kind: 'ask',
        by: ROB,
        question: 'The icon or the full lockup?',
        answer: null,
        back: {
          kind: 'back',
          by: ROB,
          sentBy: BRYCE,
          note: 'Use the logo in their header',
          suggested: 'accept',
        },
      })
      expect(isWaiting(now.forBryce)).toBe(true)
      expect(standingBack(now.forBryce)?.note).toBe(
        'Use the logo in their header'
      )
    })

    it('the answer keeps it too, and a follow-up keeps the first question', async () => {
      await answerItem(await replied(), 'The icon alone.', BRYCE)
      const answered = (await current()).forBryce
      expect(answered).toMatchObject({
        kind: 'ask',
        answer: 'The icon alone.',
        back: { note: 'Use the logo in their header' },
      })
      // Answered, and the send-back still stands: the item is Rob's.
      expect(isWaiting(answered)).toBe(false)
      expect(standingBack(answered)).not.toBeNull()
      await askItem(await current(), 'White or black on the map?', ROB)
      expect((await current()).forBryce).toMatchObject({
        kind: 'ask',
        question: 'White or black on the map?',
        answer: null,
        back: { note: 'Use the logo in their header' },
        earlier: [
          {
            question: 'The icon or the full lockup?',
            answer: 'The icon alone.',
            by: BRYCE,
          },
        ],
      })
    })

    it('the suggestion that follows keeps the note and the last answer', async () => {
      await answerItem(await replied(), 'The icon alone.', BRYCE)
      await suggestItem(await current(), suggestion(), ROB)
      expect((await current()).forBryce).toMatchObject({
        kind: 'suggest',
        by: ROB,
        sentBack: { note: 'Use the logo in their header', by: BRYCE },
        asked: {
          question: 'The icon or the full lockup?',
          answer: 'The icon alone.',
          by: BRYCE,
        },
      })
    })

    it('taking the question back puts the send-back in its place again', async () => {
      await withdrawItem(await replied(), ROB, false)
      const now = await current()
      expect(now.forBryce).toMatchObject({
        kind: 'back',
        by: ROB,
        sentBy: BRYCE,
        note: 'Use the logo in their header',
      })
      expect(last()).toMatchObject({
        did: 'withdraw',
        suggested: { by: ROB, did: 'ask' },
      })
    })

    it('Bryce dismissing the question on a closed row clears it', async () => {
      const now = await replied()
      row[F.status] = 'Closed'
      await withdrawItem({ ...now, status: 'Closed' }, BRYCE, true)
      expect((await current()).forBryce).toBeNull()
    })
  })

  it('a follow-up to an answered question keeps the first, with no send-back', async () => {
    await askItem(await current(), 'Is this in scope?', ROB)
    await answerItem(await current(), 'Yes, as a conference.', BRYCE)
    await askItem(await current(), 'Even with no safety track?', ROB)
    const fb = (await current()).forBryce
    expect(fb).toMatchObject({
      kind: 'ask',
      question: 'Even with no safety track?',
      answer: null,
      earlier: [
        {
          question: 'Is this in scope?',
          answer: 'Yes, as a conference.',
          by: BRYCE,
        },
      ],
    })
    expect(standingBack(fb)).toBeNull()
    // Got it once answered clears the lot, as for any question.
    await answerItem(await current(), 'Yes.', BRYCE)
    await withdrawItem(await current(), ROB, false)
    expect((await current()).forBryce).toBeNull()
  })

  it('decided by Bryce meanwhile: Rob is told, against what he had suggested', async () => {
    const { item, at } = await suggested()
    await sendBackItem(item, 'Check the dates', at, BRYCE)
    const now = await current()
    // Nothing waits: the decision needs no suggestion check.
    requireSuggestionSeen(now, null)
    await rejectItem(now, 'Not in scope', null, BRYCE)
    expect(await decided()).toMatchObject({
      by: ROB,
      decidedBy: BRYCE,
      did: 'reject',
      suggested: 'accept',
    })
  })

  it('Got it clears it for Rob once the item closed some other way', async () => {
    const { item, at } = await suggested()
    await sendBackItem(item, 'Check the dates', at, BRYCE)
    row[F.status] = 'Closed'
    await withdrawItem(await current(), ROB, false)
    expect((await current()).forBryce).toBeNull()
  })
})

describe('decided by Rob himself ("Bryce checks when asked")', () => {
  const publish = async () => {
    const item = await current()
    await acceptItem(item, item.edits ?? {}, item.replyDraft, [], null, ROB)
    expect(listing['Publish?']).toBe(true)
    expect(last()).toMatchObject({ did: 'accept', by: ROB })
    // Nothing is left on it for either of them.
    expect((await current()).forBryce).toBeNull()
  }

  it('goes live with his name on it, and nothing for Bryce', publish)

  it('after Bryce sent his suggestion back', async () => {
    await suggestItem(await current(), suggestion(), ROB)
    const item = await current()
    await sendBackItem(item, 'Check the dates', item.forBryce!.at, BRYCE)
    await publish()
  })

  it('after a note from Bryce, or with a question of his own waiting', async () => {
    await noteForItem(await current(), 'Check the dates', ROB, [ROB], BRYCE)
    await publish()
    await undoItem(await current(), ROB)
    // Bryce's note is back with the item.
    expect((await current()).forBryce).toMatchObject({
      kind: 'back',
      note: 'Check the dates',
    })
    await askItem(await current(), 'Is this in scope?', ROB)
    await publish()
  })
})

describe('a note for Rob (Z)', () => {
  const TEAM = [ROB]
  const noted = async (note = 'Ask them about their x-risk work') => {
    await noteForItem(await current(), note, ROB, TEAM, BRYCE)
    return current()
  }

  it('hands the item to Rob with the note, decides nothing, and leaves it his', async () => {
    writes = []
    const now = await noted()
    // One write, to the Queue row: nothing on the listing.
    expect(writes.map(w => `${w.method} ${w.path.split('?')[0]}`)).toEqual([
      `PATCH ${QUEUE}/${ID}`,
    ])
    expect(Object.keys(writes[0].fields ?? {}).sort()).toEqual(
      [F.forBryce, F.history].sort()
    )
    expect(listing['Publish?']).toBeUndefined()
    expect(now.status).toBe('Pending')
    expect(now.decidedAt).toBeNull()
    expect(now.forBryce).toEqual({
      kind: 'back',
      by: ROB,
      at: expect.any(String),
      sentBy: BRYCE,
      note: 'Ask them about their x-risk work',
      suggested: null,
      reason: null,
    })
    expect(handedNote(now.forBryce)).toBe(true)
    // Rob's to act on: nothing waits for Bryce, and it stands until he does.
    expect(isWaiting(now.forBryce)).toBe(false)
    expect(standingBack(now.forBryce)).not.toBeNull()
    expect(last()).toMatchObject({
      did: 'note',
      by: BRYCE,
      to: ROB,
      note: 'Ask them about their x-risk work',
    })
  })

  it('wants a note, a teammate, and an open item nothing is on', async () => {
    writes = []
    await expect(
      noteForItem(await current(), '  ', ROB, TEAM, BRYCE)
    ).rejects.toMatchObject({ status: 400 })
    await expect(
      noteForItem(await current(), 'Look again', 'Someone Else', TEAM, BRYCE)
    ).rejects.toMatchObject({ status: 400 })
    await expect(
      noteForItem(await current(), 'Look again', ROB, TEAM, ROB)
    ).rejects.toMatchObject({ status: 400 })
    expect(writes).toEqual([])
    // Rob's suggestion waits: Send back is the way, not a note.
    await suggestItem(await current(), suggestion(), ROB)
    await expect(
      noteForItem(await current(), 'Look again', ROB, TEAM, BRYCE)
    ).rejects.toMatchObject({ status: 409 })
    await withdrawItem(await current(), ROB, false)
    // With Rob already.
    await noted()
    await expect(
      noteForItem(await current(), 'And again', ROB, TEAM, BRYCE)
    ).rejects.toMatchObject({ status: 409 })
    row[F.forBryce] = null
    row[F.status] = 'Applied'
    await expect(
      noteForItem(await current(), 'Look again', ROB, TEAM, BRYCE)
    ).rejects.toMatchObject({ status: 409 })
  })

  it('Keep here: the note goes on the item, which goes to nobody', async () => {
    writes = []
    await keepNote(await current(), ' I’ll do this one ', BRYCE)
    const now = await current()
    // One write, of History alone: nothing on For Bryce or the listing.
    expect(writes.map(w => `${w.method} ${w.path.split('?')[0]}`)).toEqual([
      `PATCH ${QUEUE}/${ID}`,
    ])
    expect(Object.keys(writes[0].fields ?? {})).toEqual([F.history])
    expect(listing['Publish?']).toBeUndefined()
    expect(now.status).toBe('Pending')
    expect(now.decidedAt).toBeNull()
    expect(now.forBryce).toBeNull()
    expect(last()).toMatchObject({
      did: 'note',
      by: BRYCE,
      note: 'I’ll do this one',
    })
    expect(last()).not.toHaveProperty('to')
    // It may still be handed to Rob afterwards.
    await noted()
    expect(handedNote((await current()).forBryce)).toBe(true)
  })

  it('Keep here wants a note that fits, on an open item nothing is on', async () => {
    writes = []
    await expect(keepNote(await current(), '  ', BRYCE)).rejects.toMatchObject({
      status: 400,
    })
    // The entry is all there is of it: too long is refused, never cut.
    await expect(
      keepNote(await current(), 'x'.repeat(5001), BRYCE)
    ).rejects.toMatchObject({ status: 400 })
    expect(writes).toEqual([])
    await suggestItem(await current(), suggestion(), ROB)
    await expect(
      keepNote(await current(), 'Mine', BRYCE)
    ).rejects.toMatchObject({ status: 409 })
    await withdrawItem(await current(), ROB, false)
    row[F.status] = 'Applied'
    await expect(
      keepNote(await current(), 'Mine', BRYCE)
    ).rejects.toMatchObject({ status: 409 })
  })

  it('Rob suggests: the suggestion keeps the note for Bryce, marked as a note', async () => {
    await noted('Check the dates first')
    await suggestItem(await current(), suggestion(), ROB)
    const fb = (await current()).forBryce
    expect(fb).toMatchObject({
      kind: 'suggest',
      by: ROB,
      sentBack: { note: 'Check the dates first', by: BRYCE, handed: true },
    })
    expect(isWaiting(fb)).toBe(true)
  })

  it('a send-back’s copy on a suggestion is not marked as a note', async () => {
    await suggestItem(await current(), suggestion(), ROB)
    const s = (await current()).forBryce
    if (s?.kind !== 'suggest') throw new Error('no suggestion')
    await sendBackItem(await current(), 'Use the green logo', s.at, BRYCE)
    await suggestItem(await current(), suggestion(), ROB)
    const fb = (await current()).forBryce
    expect(fb?.kind === 'suggest' && fb.sentBack).toEqual({
      note: 'Use the green logo',
      by: BRYCE,
    })
  })

  it('Rob can reply, and the note stays with the question', async () => {
    await noted('Ask them about their x-risk work')
    await askItem(await current(), 'By email, or on their form?', ROB)
    const fb = (await current()).forBryce
    expect(fb).toMatchObject({
      kind: 'ask',
      question: 'By email, or on their form?',
      back: { kind: 'back', note: 'Ask them about their x-risk work' },
    })
    expect(isWaiting(fb)).toBe(true)
    expect(standingBack(fb)?.suggested).toBeNull()
  })

  it('decided by Bryce before Rob acts: it simply goes, with nothing for Rob', async () => {
    const now = await noted()
    requireSuggestionSeen(now, null)
    await rejectItem(now, 'Not in scope', null, BRYCE)
    expect((await current()).forBryce).toBeNull()
    expect(last()).toMatchObject({ did: 'reject', by: BRYCE })
    expect(last().suggested).toBeUndefined()
  })

  it('set aside for a week: it goes too', async () => {
    await laterItem(await noted(), BRYCE)
    expect((await current()).forBryce).toBeNull()
  })
})

// Bryce, 22 Dec 2026, on a note for Rob: "Will we be able to see this Note
// forever? We should".
describe('what somebody wrote stays in History once the item is decided', () => {
  const written = async () =>
    ((await current()).history ?? []).flatMap(e =>
      e.note ? [[e.did, e.note]] : []
    )

  it('a note for Rob, whole however long, with his reply and the answer', async () => {
    const note = `plex: borderline. ${'x'.repeat(3000)}`
    await noteForItem(await current(), note, ROB, [ROB], BRYCE)
    await askItem(await current(), 'Lean no, then?', ROB)
    await answerItem(await current(), 'Yes, lean no.', BRYCE)
    await rejectItem(await current(), 'Not in scope', null, BRYCE)
    expect((await current()).status).toBe('Rejected')
    expect(await written()).toEqual([
      ['note', note],
      ['ask', 'Lean no, then?'],
      ['answer', 'Yes, lean no.'],
    ])
  })

  it('why Rob suggested it', async () => {
    await suggestItem(await current(), suggestion(), ROB)
    expect(last()).toMatchObject({
      did: 'suggest',
      note: 'In scope and every field checks out',
    })
    await laterItem(await current(), BRYCE)
    expect(await written()).toEqual([
      ['suggest', 'In scope and every field checks out'],
    ])
  })
})

describe('Ask Bryce', () => {
  it('asks on a decided item and gets an answer back on it', async () => {
    row[F.status] = 'Applied'
    row[F.decidedAt] = '2026-11-28T00:00:00.000Z'
    await askItem(await current(), 'Should the logo be the dark one?', ROB)
    expect((await current()).forBryce).toMatchObject({
      kind: 'ask',
      by: ROB,
      question: 'Should the logo be the dark one?',
      answer: null,
    })
    expect(last()).toMatchObject({ did: 'ask', by: ROB })
    await expect(
      askItem(await current(), 'And another?', ROB)
    ).rejects.toMatchObject({ status: 409 })
    await answerItem(await current(), 'Yes, the dark one.', BRYCE)
    expect((await current()).forBryce).toMatchObject({
      kind: 'ask',
      answer: 'Yes, the dark one.',
      answeredBy: BRYCE,
    })
    expect(last()).toMatchObject({
      did: 'answer',
      by: BRYCE,
      suggested: { by: ROB, did: 'ask' },
    })
    // Nothing left to answer; Got it clears it without another line.
    await expect(
      answerItem(await current(), 'Again', BRYCE)
    ).rejects.toMatchObject({ status: 409 })
    const lines = history().length
    await withdrawItem(await current(), ROB, false)
    expect((await current()).forBryce).toBeNull()
    expect(history().length).toBe(lines)
  })

  it('is answered by deciding the item, too', async () => {
    await askItem(await current(), 'Is this in scope?', ROB)
    const item = await current()
    // A question is no suggestion: nothing to check before deciding.
    requireSuggestionSeen(item, null)
    await rejectItem(item, 'Not in scope', null, BRYCE)
    expect(await decided()).toMatchObject({
      did: 'reject',
      suggested: 'ask',
      question: 'Is this in scope?',
      answer: null,
      reason: 'Not in scope',
    })
    expect(last()).toMatchObject({
      did: 'reject',
      suggested: { by: ROB, did: 'ask' },
    })
  })

  it('wants words', async () => {
    await expect(askItem(await current(), '   ', ROB)).rejects.toMatchObject({
      status: 400,
    })
    expect(writes).toEqual([])
  })
})

// What the page does with an answer typed on the card when a decision is
// pressed instead of Answer (sendTypedAnswer, QueueAdmin.tsx): the answer
// first, then the decision (Rob, 30 Dec 2026).
describe('an answer that goes ahead of the decision', () => {
  it('reaches Rob with the decision, and stays in the History', async () => {
    await askItem(await current(), 'Should I reply, or you?', ROB)
    await answerItem(await current(), 'You. Say Comb reads it now.', BRYCE)
    await rejectItem(await current(), 'Duplicates /events', null, BRYCE)
    expect(await decided()).toMatchObject({
      by: ROB,
      did: 'reject',
      suggested: 'ask',
      question: 'Should I reply, or you?',
      answer: 'You. Say Comb reads it now.',
    })
    const notes = timeline([
      {
        id: ID,
        type: 'Add',
        source: 'Form',
        status: 'Rejected',
        decidedAt: String(row[F.decidedAt]),
        declined: false,
        reviewAgainOn: null,
        history: historyOf(row[F.history]),
        written: [],
        proposed: [],
        rejectReason: 'Duplicates /events',
      },
    ])
    expect(notes.map(n => [n.did, n.note])).toEqual([
      ['ask', 'Should I reply, or you?'],
      ['answer', 'You. Say Comb reads it now.'],
      ['reject', 'Duplicates /events'],
    ])
  })
})

describe('screenshots with a note, a question or an answer', () => {
  const TEAM = [ROB]
  const pic = (c: string) =>
    `https://abc123.public.blob.vercel-storage.com/queue/notes/${c.repeat(32)}.png`
  const A = pic('a')
  const B = pic('b')
  const C = pic('c')

  it('a note for Rob keeps them on the note and on its History line', async () => {
    await noteForItem(await current(), 'See the logo', ROB, TEAM, BRYCE, [A])
    expect((await current()).forBryce).toMatchObject({
      kind: 'back',
      note: 'See the logo',
      pictures: [A],
    })
    expect(last()).toMatchObject({ did: 'note', to: ROB, pictures: [A] })
  })

  it('a kept note keeps them on its History line', async () => {
    await keepNote(await current(), 'Mine', BRYCE, [A, B])
    expect((await current()).forBryce).toBeNull()
    expect(last()).toMatchObject({
      did: 'note',
      note: 'Mine',
      pictures: [A, B],
    })
  })

  it('a question and its answer each keep their own', async () => {
    await askItem(await current(), 'This logo?', ROB, [A])
    expect((await current()).forBryce).toMatchObject({
      kind: 'ask',
      question: 'This logo?',
      pictures: [A],
    })
    await answerItem(await current(), 'No, this one.', BRYCE, [B])
    expect((await current()).forBryce).toMatchObject({
      kind: 'ask',
      pictures: [A],
      answer: 'No, this one.',
      answerPictures: [B],
    })
  })

  it('they go with what came before: a follow-up, then a suggestion', async () => {
    await noteForItem(await current(), 'See the logo', ROB, TEAM, BRYCE, [A])
    await askItem(await current(), 'This one?', ROB, [B])
    expect((await current()).forBryce).toMatchObject({
      back: { note: 'See the logo', pictures: [A] },
      pictures: [B],
    })
    await answerItem(await current(), 'Yes.', BRYCE, [C])
    await askItem(await current(), 'And the dark one?', ROB)
    const fb = (await current()).forBryce
    expect(fb).toMatchObject({
      kind: 'ask',
      question: 'And the dark one?',
      earlier: [
        {
          question: 'This one?',
          answer: 'Yes.',
          pictures: [B],
          answerPictures: [C],
        },
      ],
    })
    expect(fb).not.toHaveProperty('pictures')
    await answerItem(await current(), 'Also fine.', BRYCE)
    await suggestItem(await current(), suggestion(), ROB)
    const s = (await current()).forBryce
    expect(s?.kind === 'suggest' && s.asked).toEqual({
      question: 'And the dark one?',
      answer: 'Also fine.',
      by: BRYCE,
    })
    expect(s?.kind === 'suggest' && s.sentBack).toEqual({
      note: 'See the logo',
      by: BRYCE,
      handed: true,
      pictures: [A],
    })
  })

  it('a suggestion after an answered question keeps both sides’ pictures', async () => {
    await askItem(await current(), 'This logo?', ROB, [A])
    await answerItem(await current(), 'Yes.', BRYCE, [B])
    await suggestItem(await current(), suggestion(), ROB)
    const s = (await current()).forBryce
    expect(s?.kind === 'suggest' && s.asked).toEqual({
      question: 'This logo?',
      answer: 'Yes.',
      by: BRYCE,
      pictures: [A],
      answerPictures: [B],
    })
  })

  it('are stored only once the action’s own checks pass', async () => {
    let stored = 0
    const store = async () => {
      stored++
      return [A]
    }
    await expect(
      keepNote(await current(), '  ', BRYCE, store)
    ).rejects.toMatchObject({
      status: 400,
    })
    await expect(
      noteForItem(await current(), 'x', 'Someone Else', TEAM, BRYCE, store)
    ).rejects.toMatchObject({ status: 400 })
    await expect(
      answerItem(await current(), 'Yes', BRYCE, store)
    ).rejects.toMatchObject({
      status: 409,
    })
    expect(stored).toBe(0)
    await askItem(await current(), 'This logo?', ROB, store)
    expect(stored).toBe(1)
    expect((await current()).forBryce).toMatchObject({ pictures: [A] })
  })

  it('a note without them reads as it always did', async () => {
    await noteForItem(await current(), 'Look again', ROB, TEAM, BRYCE)
    expect((await current()).forBryce).not.toHaveProperty('pictures')
    expect(last()).not.toHaveProperty('pictures')
  })
})

describe('the list', () => {
  it('also reads every row whose For Bryce holds something, by field id', async () => {
    expect(LIST_FORMULA.startsWith('OR(')).toBe(true)
    expect(LIST_FORMULA.endsWith(`,{${F.forBryce}}!='')`)).toBe(true)
    expect(LIST_FORMULA).not.toContain('For Bryce')
    await listQueue()
    const params = mocks.listAll.mock.calls[0][1] as URLSearchParams
    expect(params.get('filterByFormula')).toBe(LIST_FORMULA)
  })

  it('gives a row read by itself its fingerprint, and the list none', async () => {
    expect((await current()).print).toMatchObject({
      verdict: expect.stringMatching(/^[0-9a-f]{8}$/),
    })
    mocks.listAll.mockResolvedValue([
      { id: ID, createdTime: '2026-11-29T00:00:00.000Z', fields: row },
    ])
    const [listed] = await listQueue()
    expect(listed.print).toBeUndefined()
  })
})
