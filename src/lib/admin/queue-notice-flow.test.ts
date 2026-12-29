import { beforeEach, describe, expect, it, vi } from 'vitest'

// Publish on a /map policy org holds it for the week's notice
// (queue-notice.ts), against a stand-in for the Airtable client: the Map
// record and the Queue row are each read and patched here, nowhere else.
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

import { acceptItem, undoItem, type QueueItem } from './queue'
import { noticeOf } from './queue-notice'

const QUEUE = 'tblonlKwIFJ7Aa8QN'
const MAP = 'tblvzbGL9q9dOO9Nc'
const STATUS = 'fldTXGYOoXcUApaI2'
const PROPOSAL = 'fldgl9Ny2jnu8T0Da'
const APPLIED_AT = 'fldML8YnyaDYaAmTb'
const HISTORY = 'fldjRsqYJAwR6CXpA'
const ROW = 'recQUEUE000000001'
const REC = 'recPOLICY00000001'
const LOGO = [{ url: 'https://dl.airtable.com/logo.png', filename: 'l.png' }]

let patches: { path: string; fields: Record<string, unknown> }[]
let record: Record<string, unknown>
let rowFields: Record<string, unknown>

beforeEach(() => {
  patches = []
  record = {
    'Long name': 'Example Policy Institute',
    'Short name': 'EPI',
    Description: 'Research on AI policy.',
    Category: ['Governance', 'Strategy'],
    Link: 'https://example-policy.org',
    'Logo (for cards)': LOGO,
    'Logo (for map)': LOGO,
    x: 10,
    y: 20,
  }
  rowFields = { [PROPOSAL]: JSON.stringify({ kind: 'add', page: '/map' }) }
  process.env.AIRTABLE_TOKEN = 'test-token'
  process.env.AIRTABLE_BASE_ID = 'appTest'
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json({
        tables: [
          {
            id: MAP,
            fields: Object.keys(record).map((name, i) => ({
              id: `fld${i}`,
              name,
              type: name.startsWith('Logo')
                ? 'multipleAttachments'
                : 'singleLineText',
            })),
          },
        ],
      })
    )
  )
  mocks.listAll.mockReset()
  mocks.listAll.mockResolvedValue([])
  mocks.airtableRequest.mockReset()
  mocks.airtableRequest.mockImplementation(
    async (path: string, init?: RequestInit) => {
      if (init?.method === 'PATCH') {
        const body = JSON.parse(String(init.body)) as {
          fields: Record<string, unknown>
        }
        patches.push({ path, fields: body.fields })
        if (path.startsWith(`${QUEUE}/`)) Object.assign(rowFields, body.fields)
        return new Response('{}', { status: 200 })
      }
      if (path.startsWith(`${QUEUE}/`)) {
        return Response.json({ id: ROW, fields: rowFields })
      }
      return Response.json({ id: REC, fields: record })
    }
  )
})

function held(over: Partial<QueueItem> = {}): QueueItem {
  return {
    id: ROW,
    createdAt: '2026-12-01T00:00:00.000Z',
    title: 'Example Policy Institute',
    type: 'Add',
    source: 'Comb',
    status: 'Pending',
    page: '/map',
    targetTable: MAP,
    targetRecord: REC,
    issueRow: null,
    sourceLink: null,
    sourceExcerpt: null,
    logo: null,
    fields: null,
    name: null,
    url: null,
    changes: [],
    diff: null,
    summary: null,
    appliesTo: null,
    ruleWording: null,
    ruleWas: null,
    ruleTest: null,
    rulePublicPolicy: false,
    ruleInstant: null,
    rulePublic: null,
    rulePublicChoice: null,
    verdict: null,
    reasons: [],
    rejectChips: [],
    replyDraft: null,
    replyStatus: null,
    replyBox: 'bryce',
    saidBy: null,
    replyTo: null,
    replyAlso: [],
    noReply: null,
    alreadyReplied: null,
    asked: null,
    rejectReply: null,
    rejectDrafts: {},
    rejectReason: null,
    note: null,
    edits: null,
    decidedAt: null,
    appliedAt: null,
    error: null,
    reviewAgainOn: null,
    cameBackOn: null,
    flagUndo: false,
    flagWas: null,
    declined: false,
    reopening: null,
    pushback: null,
    reopened: null,
    declinedBefore: null,
    passed: null,
    ...over,
  }
}

const onMap = () => patches.filter(p => p.path.startsWith(`${MAP}/`))
const onRow = () => patches.filter(p => p.path.startsWith(`${QUEUE}/`))
const block = () =>
  (JSON.parse(String(rowFields[PROPOSAL])) as Record<string, unknown>).notice

describe('Publish on a /map policy org', () => {
  it('holds it for the week’s notice: nothing goes live', async () => {
    await acceptItem(
      held(),
      { Description: 'Policy research.' },
      null,
      [],
      null,
      'Bryce'
    )
    expect(onMap()).toEqual([
      { path: `${MAP}/${REC}`, fields: { Description: 'Policy research.' } },
    ])
    const row = onRow().at(-1)!.fields
    expect(row[STATUS]).toBe('Accepted')
    expect(row[APPLIED_AT]).toBeNull()
    expect(block()).toMatchObject({ by: 'Bryce' })
    const entry = JSON.parse(String(row[HISTORY])).at(-1)
    expect(entry).toMatchObject({ did: 'accept', held: true })
  })

  it('reads the first Category from the page’s edits first', async () => {
    await acceptItem(held(), { Category: ['Strategy', 'Governance'] })
    expect(onMap().at(-1)!.fields).toMatchObject({ 'Publish?': true })
    expect(onRow().at(-1)!.fields[STATUS]).toBe('Applied')
  })

  it('publishes any other /map addition at once', async () => {
    record.Category = ['Technical research']
    await acceptItem(held(), {})
    expect(onMap().at(-1)!.fields).toMatchObject({ 'Publish?': true })
    expect(block()).toBeUndefined()
  })

  it('publishes at once once they answered', async () => {
    const notice = noticeOf({
      at: '2026-12-01T08:00:00Z',
      sent_at: '2026-12-01T09:00:00Z',
      replied: { at: '2026-12-02T09:00:00Z', from: 'a@example-policy.org' },
    })
    await acceptItem(held({ notice }), {})
    expect(onMap().at(-1)!.fields).toMatchObject({ 'Publish?': true })
    expect(onRow().at(-1)!.fields[STATUS]).toBe('Applied')
  })
})

describe('Undo of a held Publish', () => {
  it('reopens it and withdraws a notice not yet sent', async () => {
    rowFields[PROPOSAL] = JSON.stringify({
      kind: 'add',
      notice: { at: '2026-12-10T08:00:00Z', draft: 'r-1', mailbox: 'bryce' },
    })
    const notice = noticeOf({ at: '2026-12-10T08:00:00Z', draft: 'r-1' })
    await undoItem(held({ status: 'Accepted', notice }), 'Bryce')
    expect(onMap()).toEqual([])
    expect(onRow().at(-1)!.fields[STATUS]).toBe('Pending')
    expect(block()).toMatchObject({
      draft: 'r-1',
      withdrawn: expect.any(String),
    })
  })

  it('keeps a notice already sent, and its week', async () => {
    const sent = {
      at: '2026-12-10T08:00:00Z',
      sent_at: '2026-12-10T09:00:00Z',
      publish_on: '2026-12-17T09:00:00Z',
    }
    rowFields[PROPOSAL] = JSON.stringify({ kind: 'add', notice: sent })
    await undoItem(held({ status: 'Accepted', notice: noticeOf(sent) }), null)
    expect(onRow().at(-1)!.fields[STATUS]).toBe('Pending')
    expect(block()).toEqual(sent)
  })
})
