import { beforeEach, describe, expect, it, vi } from 'vitest'

// The sync that closes queue rows handled in Airtable directly, against a
// stand-in for the Airtable client: a listing per table, a read per row
// that is missing from it, a read of the queue row itself before it closes,
// a patch per row it closes.
const mocks = vi.hoisted(() => ({
  listAll: vi.fn(),
  airtableRequest: vi.fn(),
  put: vi.fn(),
  filedChanges: vi.fn(async (): Promise<Record<string, string>> => ({})),
}))
// Who filed each "Change a listing" row, kept in Upstash (change-filed.ts).
vi.mock('./change-filed', () => ({ filedChanges: mocks.filedChanges }))
// The Blob store that keeps the old side of a picture for Undo.
vi.mock('@vercel/blob', () => ({ put: mocks.put, list: vi.fn() }))
vi.mock('./airtable', () => ({
  airtableRequest: mocks.airtableRequest,
  listAll: mocks.listAll,
  isRecordId: (id: string) => /^rec[A-Za-z0-9]{14}$/.test(id),
}))
// The data layer wraps its Airtable reads in unstable_cache at import time.
vi.mock('next/cache', () => ({
  revalidateTag: vi.fn(),
  revalidatePath: vi.fn(),
  unstable_cache: (fn: unknown) => fn,
}))
vi.mock('./session', () => ({ sealToken: vi.fn() }))
vi.mock('@/lib/assistant/catalog', () => ({ getCatalog: vi.fn() }))

import { getCatalog } from '@/lib/assistant/catalog'
import {
  getPageOrder,
  acceptItem,
  asAttachmentPreview,
  asAttachmentWrite,
  closeHandledRows,
  DELETED_NOTE,
  deleteItem,
  extraEdits,
  findListing,
  fixItem,
  flagItem,
  getPreviewListing,
  getQueueItem,
  handledOutside,
  laterItem,
  mergeEdits,
  queueTargets,
  emailLinkOf,
  noReplyOf,
  readTarget,
  rejectItem,
  rejectReplyOf,
  reopenItem,
  requireRecordShown,
  requireShown,
  sanitiseEdits,
  saveEdits,
  savePublicWording,
  saveRuleWording,
  seePosition,
  undoItem,
  unflagItem,
  waitItem,
  type QueueItem,
} from './queue'
import { actingAs } from './queue-actor'
import { LEFT_OUT_KEY } from './queue-left-out'
import { shownOf, shownOfRecord } from './queue-shown'
import { GONE_KEY } from './queue-retired'

const QUEUE = 'tblonlKwIFJ7Aa8QN'
const EVENTS = 'tblXbN9swwldwq8f7'
const FUNDING = 'tblzMTLDZWZKqTxrq'
const JOBS = 'tblyLelYCQjP6w3nV'
const STATUS = 'fldTXGYOoXcUApaI2'
const ERROR = 'fldrJcvFN3FCcyQPn'

const rid = (n: string) => `rec${n.padStart(14, '0')}`

function item(over: Partial<QueueItem>): QueueItem {
  return {
    id: rid('q1'),
    createdAt: '2026-09-17T00:00:00.000Z',
    title: 'A suggestion',
    type: 'Add',
    source: 'Comb',
    status: 'Pending',
    page: '/events',
    targetTable: EVENTS,
    targetRecord: rid('live'),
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

describe('handledOutside', () => {
  it('names what happened to the record, in the Mac worker’s words', () => {
    expect(handledOutside(null)).toBe('Deleted outside the queue')
    expect(handledOutside({ fields: { 'Publish?': true } })).toBe(
      'Published outside the queue'
    )
    expect(handledOutside({ fields: { 'Hide?': true } })).toBe(
      'Hidden outside the queue'
    )
    expect(
      handledOutside({ fields: { 'Publish?': true, 'Hide?': true } })
    ).toBe('Hidden outside the queue')
  })
  it('is nothing while the record is still a suggestion', () => {
    expect(handledOutside({ fields: {} })).toBeNull()
    expect(
      handledOutside({ fields: { Name: 'x', 'Publish?': false } })
    ).toBeNull()
  })
})

describe('closeHandledRows', () => {
  // What each table lists as unpublished + unhidden, and what a read of a
  // record that is not among them answers (missing = gone).
  const live: Record<string, string[]> = { [EVENTS]: [rid('live')] }
  const records: Record<string, Record<string, unknown>> = {
    [`${EVENTS}/${rid('published')}`]: { 'Publish?': true },
    [`${EVENTS}/${rid('hidden')}`]: { 'Hide?': true },
    [`${EVENTS}/${rid('raced')}`]: { Name: 'added a moment ago' },
  }
  let patches: { path: string; fields: Record<string, unknown> }[]
  let listed: { table: string; formula: string | null; fields: string[] }[]
  // What a read of a queue row answers now, when that is no longer what
  // the list said: a Status it has moved to since, null for a row that is
  // gone, 'unreadable' for a read Airtable refuses.
  let since: Record<string, string | null>
  const rowRead = (id: string) => `${QUEUE}/${id}?returnFieldsByFieldId=true`

  beforeEach(() => {
    patches = []
    listed = []
    since = {}
    mocks.listAll.mockReset()
    mocks.airtableRequest.mockReset()
    mocks.listAll.mockImplementation(
      async (table: string, params: URLSearchParams) => {
        listed.push({
          table,
          formula: params.get('filterByFormula'),
          fields: params.getAll('fields[]'),
        })
        if (table === FUNDING) throw new Error('Airtable list failed: 503')
        return (live[table] ?? []).map(id => ({
          id,
          createdTime: '',
          fields: {},
        }))
      }
    )
    mocks.airtableRequest.mockImplementation(
      async (path: string, init?: RequestInit) => {
        if (init?.method === 'PATCH') {
          const body = JSON.parse(String(init.body)) as {
            fields: Record<string, unknown>
          }
          patches.push({ path, fields: body.fields })
          return new Response('{}', { status: 200 })
        }
        if (path.startsWith(`${QUEUE}/`)) {
          const id = path.slice(QUEUE.length + 1).split('?')[0]
          const now = id in since ? since[id] : 'Pending'
          if (now === null) return new Response('', { status: 404 })
          if (now === 'unreadable') return new Response('', { status: 503 })
          return new Response(
            JSON.stringify({ id, fields: { [STATUS]: now } }),
            { status: 200 }
          )
        }
        const fields = records[path]
        if (!fields) return new Response('', { status: 404 })
        return new Response(JSON.stringify({ id: path, fields }), {
          status: 200,
        })
      }
    )
  })

  it('closes the open Add rows whose record is gone, published or hidden', async () => {
    const closed = await closeHandledRows([
      item({ id: rid('q1'), targetRecord: rid('live') }),
      item({ id: rid('q2'), targetRecord: rid('deleted'), title: 'Gone' }),
      item({
        id: rid('q3'),
        targetRecord: rid('published'),
        status: 'Revising',
      }),
      item({ id: rid('q4'), targetRecord: rid('hidden') }),
      item({ id: rid('q5'), targetRecord: rid('raced') }),
    ])
    expect(closed).toEqual([rid('q2'), rid('q3'), rid('q4')])
    expect(patches).toEqual([
      {
        path: `${QUEUE}/${rid('q2')}`,
        fields: { [STATUS]: 'Closed', [ERROR]: 'Deleted outside the queue' },
      },
      {
        path: `${QUEUE}/${rid('q3')}`,
        fields: { [STATUS]: 'Closed', [ERROR]: 'Published outside the queue' },
      },
      {
        path: `${QUEUE}/${rid('q4')}`,
        fields: { [STATUS]: 'Closed', [ERROR]: 'Hidden outside the queue' },
      },
    ])
    // One listing of the table, trimmed to one field; the live row is
    // never read on its own. A row about to close is read again first.
    expect(listed).toEqual([
      {
        table: EVENTS,
        formula: 'AND(NOT({Publish?}), NOT({Hide?}))',
        fields: ['Publish?'],
      },
    ])
    const reads = mocks.airtableRequest.mock.calls
      .filter(([, init]) => !(init as RequestInit | undefined)?.method)
      .map(([path]) => path)
    expect(reads).toEqual([
      `${EVENTS}/${rid('deleted')}`,
      rowRead(rid('q2')),
      `${EVENTS}/${rid('published')}`,
      rowRead(rid('q3')),
      `${EVENTS}/${rid('hidden')}`,
      rowRead(rid('q4')),
      `${EVENTS}/${rid('raced')}`,
    ])
  })

  it('leaves a row decided since the list was read', async () => {
    // The page read the list, then Accept published the record and marked
    // the row Applied before this sync got to it: closing on the list's
    // "Pending" wrote "Published outside the queue" over the decision.
    since = {
      [rid('q1')]: 'Applied',
      [rid('q2')]: 'Rejected',
      [rid('q4')]: null,
      [rid('q5')]: 'unreadable',
      [rid('q6')]: 'Revising',
    }
    const closed = await closeHandledRows([
      // Accepted on the page a moment ago.
      item({ id: rid('q1'), targetRecord: rid('published') }),
      // Rejected, and its record deleted since.
      item({ id: rid('q2'), targetRecord: rid('deleted') }),
      // Still waiting: published in Airtable itself.
      item({ id: rid('q3'), targetRecord: rid('published') }),
      // Deleted from the page (X): the row went with its record.
      item({ id: rid('q4'), targetRecord: rid('deleted') }),
      // Its status cannot be read: left for the next pass.
      item({ id: rid('q5'), targetRecord: rid('hidden') }),
      // Being revised now, and hidden in Airtable: still open, so closed.
      item({ id: rid('q6'), targetRecord: rid('hidden') }),
    ])
    expect(closed).toEqual([rid('q3'), rid('q6')])
    expect(patches).toEqual([
      {
        path: `${QUEUE}/${rid('q3')}`,
        fields: { [STATUS]: 'Closed', [ERROR]: 'Published outside the queue' },
      },
      {
        path: `${QUEUE}/${rid('q6')}`,
        fields: { [STATUS]: 'Closed', [ERROR]: 'Hidden outside the queue' },
      },
    ])
  })

  it('leaves everything that is the worker’s or nobody’s business', async () => {
    const closed = await closeHandledRows([
      // Accepted: the worker turns it into Applied once it is published.
      item({ id: rid('q1'), targetRecord: rid('deleted'), status: 'Accepted' }),
      // Already decided.
      item({ id: rid('q2'), targetRecord: rid('deleted'), status: 'Rejected' }),
      // A Broom flag, not an addition.
      item({ id: rid('q3'), type: 'Change', targetRecord: rid('deleted') }),
      // Jobs rows come from a feed: no Publish?/Hide? to read.
      item({ id: rid('q4'), targetTable: JOBS, targetRecord: rid('deleted') }),
      // No target at all.
      item({ id: rid('q5'), targetTable: null, targetRecord: null }),
      item({ id: rid('q6'), targetRecord: 'not-a-record-id' }),
    ])
    expect(closed).toEqual([])
    expect(patches).toEqual([])
    expect(listed).toEqual([])
  })

  it('never throws: a table that cannot be listed is left for the worker', async () => {
    const closed = await closeHandledRows([
      item({
        id: rid('q1'),
        targetTable: FUNDING,
        targetRecord: rid('deleted'),
      }),
      item({ id: rid('q2'), targetRecord: rid('deleted') }),
    ])
    expect(closed).toEqual([rid('q2')])
    expect(patches.map(p => p.path)).toEqual([`${QUEUE}/${rid('q2')}`])
  })
})

describe('asAttachmentWrite', () => {
  const link = 'https://try.mangrove.one/logo-final/apple-touch-icon-180-b1.png'

  it('turns a picture link, as text or a list of text, into {url, filename}', () => {
    expect(asAttachmentWrite(link)).toEqual([
      { url: link, filename: 'apple-touch-icon-180-b1.png' },
    ])
    expect(asAttachmentWrite([link, 'https://x.org/a.webp'])).toEqual([
      { url: link, filename: 'apple-touch-icon-180-b1.png' },
      { url: 'https://x.org/a.webp', filename: 'a.webp' },
    ])
  })

  it('keeps a proposal\u2019s {url, filename} and a stored picture\u2019s {id}', () => {
    expect(asAttachmentWrite([{ url: link, filename: 'mark.png' }])).toEqual([
      { url: link, filename: 'mark.png' },
    ])
    expect(
      asAttachmentWrite([{ id: 'attTChgufrPH55BIp', filename: 'old.webp' }])
    ).toEqual([{ id: 'attTChgufrPH55BIp' }])
  })

  it('is nothing for text that is not a link, and empty for no picture', () => {
    expect(asAttachmentWrite('game-night-hackathon.webp (old badge)')).toBe(
      null
    )
    expect(asAttachmentWrite(['https://x.org/a.png', 'a description'])).toBe(
      null
    )
    expect(asAttachmentWrite(null)).toEqual([])
    expect(asAttachmentWrite([])).toEqual([])
  })
})

// The Position list names each listing's category (Bryce, 29 Dec 2026) and
// shows its logo (30 Dec 2026).
describe('the order of a page kept by hand', () => {
  const MEDIA = 'tblCTOMzyH3vILL5I'

  it('carries each listing’s category and logo, read by the names the fields have now', async () => {
    process.env.AIRTABLE_TOKEN = 'test-token'
    process.env.AIRTABLE_BASE_ID = 'appTest'
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({
          tables: [
            {
              id: MEDIA,
              primaryFieldId: 'fldName',
              fields: [
                { id: 'fldName', name: 'Name', type: 'singleLineText' },
                { id: 'fldSort', name: 'Sort', type: 'number' },
                { id: 'fldEnZ1ZYO1849kV1', name: 'Kind', type: 'singleSelect' },
                { id: 'fldImage', name: 'Image', type: 'multipleAttachments' },
              ],
            },
          ],
        })
      )
    )
    mocks.listAll.mockReset()
    mocks.listAll.mockResolvedValue([
      {
        id: rid('a'),
        fields: {
          Name: 'A',
          Sort: 10,
          Kind: 'Podcast',
          Image: [{ url: 'https://example.org/a.png', type: 'image/png' }],
        },
      },
      { id: rid('b'), fields: { Name: 'B', Sort: 20 } },
    ])
    expect(await getPageOrder(MEDIA)).toEqual([
      {
        id: rid('a'),
        name: 'A',
        sort: 10,
        featured: false,
        category: 'Podcast',
        logo: 'https://example.org/a.png',
      },
      {
        id: rid('b'),
        name: 'B',
        sort: 20,
        featured: false,
        category: null,
        logo: null,
      },
    ])
    const params = mocks.listAll.mock.calls[0][1] as URLSearchParams
    expect(params.getAll('fields[]')).toEqual(['Name', 'Sort', 'Kind', 'Image'])
  })
})

// Publishing an addition to a page kept in a manual order needs its place
// on the page, so it never lands at the very top with no Sort (Tracks @
// XLab on /self-study, 28 Oct 2026), and every field its page needs filled
// in (29 Oct 2026).
describe('an addition needs its place and its needed fields', () => {
  const SELF_STUDY = 'tblRNYJ0m1cmJXKKk'
  let patches: { path: string; fields: Record<string, unknown> }[]
  let stored: Record<string, unknown>

  beforeEach(() => {
    patches = []
    stored = { Name: 'Tracks @ XLab' }
    process.env.AIRTABLE_TOKEN = 'test-token'
    process.env.AIRTABLE_BASE_ID = 'appTest'
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({
          tables: [
            {
              id: SELF_STUDY,
              fields: [
                { id: 'fldName', name: 'Name', type: 'singleLineText' },
                { id: 'fldSort', name: 'Sort', type: 'number' },
              ],
            },
            {
              id: EVENTS,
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
          return new Response('{}', { status: 200 })
        }
        return Response.json({ id: rid('live'), fields: stored })
      }
    )
  })

  const addition = (over: Partial<QueueItem> = {}) =>
    item({ page: '/self-study', targetTable: SELF_STUDY, ...over })
  const published = () =>
    patches.find(p => p.path.startsWith(`${SELF_STUDY}/`))?.fields

  it('refuses one with no Sort picked or stored, and leaves the row open', async () => {
    await expect(acceptItem(addition(), {})).rejects.toMatchObject({
      message: expect.stringContaining('Pick its position on the page first'),
      status: 422,
    })
    expect(patches).toEqual([])
  })

  it('refuses one whose picked Sort was emptied', async () => {
    stored = { Name: 'Tracks @ XLab', Sort: 300 }
    await expect(acceptItem(addition(), { Sort: null })).rejects.toThrow(
      'Pick its position on the page first'
    )
    expect(patches).toEqual([])
  })

  it('publishes one with a picked Sort', async () => {
    await acceptItem(addition(), { Sort: 175 })
    expect(published()).toMatchObject({ Sort: 175, 'Publish?': true })
  })

  it('publishes one with the Newsletter hold picked or emptied first', async () => {
    for (const hold of ['Site only', null]) {
      patches = []
      await acceptItem(addition(), { Sort: 175, 'Newsletter hold': hold })
      expect(published()).toMatchObject({
        'Newsletter hold': hold,
        'Publish?': true,
      })
    }
  })

  it('publishes one whose record already has a Sort', async () => {
    stored = { Name: 'Tracks @ XLab', Sort: 300 }
    await acceptItem(addition(), {})
    expect(published()).toMatchObject({ 'Publish?': true })
  })

  // A change moves its listing with Position (Bryce, 13 Dec 2026): the
  // listings holding the new place move down one first, as for an
  // addition, whether on Apply or as a fix from Done today.
  const pageOrder = () =>
    mocks.listAll.mockResolvedValue([
      { id: rid('a'), fields: { Name: 'A', Sort: 10 } },
      { id: rid('b'), fields: { Name: 'B', Sort: 11 } },
      { id: rid('c'), fields: { Name: 'C', Sort: 12 } },
      { id: rid('live'), fields: { Name: 'Tracks @ XLab', Sort: 300 } },
    ])
  const moved = () =>
    mocks.airtableRequest.mock.calls
      .filter(c => c[0] === SELF_STUDY && c[1]?.method === 'PATCH')
      .map(c => JSON.parse(String(c[1]?.body)))
  const moveChange = (over: Partial<QueueItem> = {}) =>
    addition({
      type: 'Change',
      source: 'Broom',
      changes: [{ field: 'Name', from: 'Tracks', to: 'Tracks @ XLab' }],
      ...over,
    })

  it('makes room when a change moves its listing to a taken place', async () => {
    stored = { Name: 'Tracks', Sort: 300 }
    pageOrder()
    await acceptItem(moveChange(), { Sort: 11 })
    expect(moved()).toEqual([
      {
        records: [
          { id: rid('b'), fields: { Sort: 12 } },
          { id: rid('c'), fields: { Sort: 13 } },
        ],
      },
    ])
    expect(published()).toEqual({ Name: 'Tracks @ XLab', Sort: 11 })
  })

  it('moves nothing for a change that leaves its place alone', async () => {
    stored = { Name: 'Tracks', Sort: 300 }
    pageOrder()
    await acceptItem(moveChange(), {})
    expect(moved()).toEqual([])
    expect(published()).toEqual({ Name: 'Tracks @ XLab' })
  })

  it('makes room when an applied change is moved from Done today', async () => {
    stored = { Name: 'Tracks @ XLab', Sort: 300 }
    pageOrder()
    await fixItem(moveChange({ status: 'Applied' }), { Sort: 10 })
    expect(moved()).toEqual([
      {
        records: [
          { id: rid('a'), fields: { Sort: 11 } },
          { id: rid('b'), fields: { Sort: 12 } },
          { id: rid('c'), fields: { Sort: 13 } },
        ],
      },
    ])
    expect(published()).toEqual({ Sort: 10 })
  })

  const LOGO = [{ url: 'https://dl.airtable.com/logo.png' }]
  const event = () => patches.find(p => p.path.startsWith(`${EVENTS}/`))?.fields

  it('leaves pages that order themselves alone', async () => {
    stored = { Name: 'An event', 'Host name': 'XLab', Logo: LOGO }
    await acceptItem(item({}), {})
    expect(event()).toMatchObject({ 'Publish?': true })
  })

  it('refuses one with a needed field empty, names it, and leaves the row open', async () => {
    stored = { Name: 'An event', Logo: LOGO }
    await expect(acceptItem(item({}), {})).rejects.toMatchObject({
      message: 'Fill in Host name first',
      status: 422,
    })
    stored = { Name: 'An event' }
    await expect(acceptItem(item({}), {})).rejects.toThrow(
      'Fill in Host name and Logo first'
    )
    expect(patches).toEqual([])
  })

  // Bryce, 16 Nov 2026: a passed item someone is waiting on stays for the
  // reply; it can't go on the site any more.
  it('refuses a passed one, says why, and leaves the row open', async () => {
    stored = { Name: 'An event', 'Host name': 'XLab', Logo: LOGO }
    const passed = item({
      passed: { how: 'ended', on: '2026-11-15' },
      replyTo: 'Ada <ada@example.org>',
    })
    await expect(acceptItem(passed, {})).rejects.toMatchObject({
      message:
        "It ended on 15 November, so it can't go on the site. Reject it to draft their reply.",
      status: 422,
    })
    expect(patches).toEqual([])
  })

  it('publishes one whose edits fill the gap', async () => {
    stored = { Name: 'An event', Logo: LOGO }
    await acceptItem(item({}), { 'Host name': 'XLab' })
    expect(event()).toMatchObject({ 'Host name': 'XLab', 'Publish?': true })
  })

  it('refuses one whose edits empty a needed field', async () => {
    stored = { Name: 'An event', 'Host name': 'XLab', Logo: LOGO }
    await expect(acceptItem(item({}), { 'Host name': '' })).rejects.toThrow(
      'Fill in Host name first'
    )
    expect(patches).toEqual([])
  })

  it('never asks for a field the table does not have', async () => {
    // /events needs a Mode, dates and more, but this table has none of them.
    stored = { Name: 'An event', 'Host name': 'XLab', Logo: LOGO }
    await acceptItem(item({}), {})
    expect(event()).toMatchObject({ 'Publish?': true })
  })

  it('leaves changes alone: their listing is already out', async () => {
    stored = { Name: 'An event' }
    await acceptItem(
      item({
        type: 'Change',
        source: 'Broom',
        changes: [{ field: 'Name', from: 'An event', to: 'The event' }],
      }),
      {}
    )
    expect(event()).toEqual({ Name: 'The event' })
  })

  // Bryce, 22 Dec 2026, on a Broom logo fix Rob had suggested applying:
  // "I need to be able to apply the change. This is a change, not an
  // addition."
  it('applies a change whose date went by', async () => {
    stored = { Name: 'An event' }
    await acceptItem(
      item({
        type: 'Change',
        source: 'Broom',
        passed: { how: 'ended', on: '2026-12-21' },
        changes: [{ field: 'Name', from: 'An event', to: 'The event' }],
      }),
      {}
    )
    expect(event()).toEqual({ Name: 'The event' })
  })
})

// Applying and undoing a change to a picture field, against a stand-in
// for Airtable: the base's schema (one meta read) and a patch log.
describe('picture fields on Apply and Undo', () => {
  const EDITS = 'fldzCgKQbopgcbrwq'
  const link = 'https://try.mangrove.one/logo-final/apple-touch-icon-180-b1.png'
  const blob =
    'https://vfnmdozpctvdobh7.public.blob.vercel-storage.com/queue-logos/mangrove-2026-09-22.png'
  let patches: { path: string; fields: Record<string, unknown> }[]

  beforeEach(() => {
    patches = []
    process.env.AIRTABLE_TOKEN = 'test-token'
    process.env.AIRTABLE_BASE_ID = 'appTest'
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({
          tables: [
            {
              id: EVENTS,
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
    mocks.airtableRequest.mockReset()
    mocks.airtableRequest.mockImplementation(
      async (path: string, init?: RequestInit) => {
        if (init?.method === 'PATCH') {
          const body = JSON.parse(String(init.body)) as {
            fields: Record<string, unknown>
          }
          patches.push({ path, fields: body.fields })
        }
        return new Response('{}', { status: 200 })
      }
    )
  })

  const logoChange = (over: Partial<QueueItem> = {}) =>
    item({
      type: 'Change',
      source: 'Broom',
      changes: [
        {
          field: 'Logo',
          from: 'game-night-hackathon.webp (old tree-in-circle badge)',
          to: link,
        },
      ],
      ...over,
    })

  it('writes a logo named by its link as an attachment, whether proposed or edited', async () => {
    await acceptItem(logoChange(), {})
    expect(patches[0]).toEqual({
      path: `${EVENTS}/${rid('live')}`,
      fields: {
        Logo: [{ url: link, filename: 'apple-touch-icon-180-b1.png' }],
      },
    })

    patches = []
    await acceptItem(logoChange(), { Logo: blob })
    expect(patches[0].fields).toEqual({
      Logo: [{ url: blob, filename: 'mangrove-2026-09-22.png' }],
    })
    // The row is marked Applied, not Failed.
    expect(patches[1].path).toBe(`${QUEUE}/${rid('q1')}`)
    expect(patches[1].fields[STATUS]).toBe('Applied')
  })

  it('refuses text that is not a picture, in plain words, before Airtable sees it', async () => {
    await expect(
      acceptItem(logoChange(), { Logo: 'the new arches mark' })
    ).rejects.toThrow(
      '"Logo" takes a picture link, and "the new arches mark" is not one.'
    )
    // Nothing reached the record; the row records the failure.
    expect(patches.map(p => p.path)).toEqual([`${QUEUE}/${rid('q1')}`])
    expect(patches[0].fields[STATUS]).toBe('Failed')
    expect(patches[0].fields[ERROR]).toContain('takes a picture link')
  })

  it('on Undo, puts the other fields back and names a logo whose old side is only described', async () => {
    const notBack = await undoItem(
      logoChange({
        status: 'Applied',
        changes: [
          {
            field: 'Logo',
            from: 'game-night-hackathon.webp (old badge)',
            to: link,
          },
          { field: 'Host name', from: 'Mangrove', to: 'Mangrove Games' },
        ],
      })
    )
    expect(patches[0]).toEqual({
      path: `${EVENTS}/${rid('live')}`,
      fields: { 'Host name': 'Mangrove' },
    })
    expect(patches[1].fields[STATUS]).toBe('Pending')
    // The page is told, so the listing is not taken for undone.
    expect(notBack).toEqual(['Logo'])
  })

  // Threading the Needle, 7 Oct 2026: Fable put finished logos on the
  // record from the chat, and Apply would have written Broom's raw file
  // and a "dark version of the same new mark" placeholder back over them.
  it('leaves a field Fable already changed, and Undo leaves it too', async () => {
    const twoLogos = logoChange({
      changes: [
        { field: 'Logo', from: 'old.jpg', to: 'dark version of the new mark' },
        { field: 'Host name', from: 'Mangrove', to: 'Mangrove Games' },
      ],
    })
    await acceptItem(twoLogos, {}, null, ['Logo', 'Name'])
    expect(patches[0]).toEqual({
      path: `${EVENTS}/${rid('live')}`,
      fields: { 'Host name': 'Mangrove Games' },
    })
    expect(patches[1].fields[STATUS]).toBe('Applied')
    // Only proposed fields are kept; the row remembers which.
    expect(JSON.parse(String(patches[1].fields[EDITS]))).toEqual({
      '(kept by Fable)': ['Logo'],
    })

    patches = []
    await undoItem({
      ...twoLogos,
      status: 'Applied',
      keptByFable: ['Logo'],
      changes: [
        { field: 'Logo', from: [{ url: link }], to: blob },
        { field: 'Host name', from: 'Mangrove', to: 'Mangrove Games' },
      ],
    })
    expect(patches[0]).toEqual({
      path: `${EVENTS}/${rid('live')}`,
      fields: { 'Host name': 'Mangrove' },
    })
    expect(patches[1].fields[STATUS]).toBe('Pending')
    expect(patches[1].fields[EDITS]).toBeNull()
  })

  // Algoverse, 12 Oct 2026: Fable's rows could not be edited at all.
  it('writes a field Fable changed when it was edited on the page', async () => {
    const twoFields = logoChange({
      changes: [
        { field: 'Logo', from: 'old.jpg', to: 'dark version of the new mark' },
        { field: 'Host name', from: 'Mangrove', to: 'Mangrove Games' },
      ],
    })
    await acceptItem(twoFields, { 'Host name': 'Mangrove Studio' }, null, [
      'Logo',
      'Host name',
    ])
    expect(patches[0].fields).toEqual({ 'Host name': 'Mangrove Studio' })
    expect(JSON.parse(String(patches[1].fields[EDITS]))).toEqual({
      'Host name': 'Mangrove Studio',
      '(kept by Fable)': ['Logo'],
    })
  })

  it('clears the flag and writes nothing when Fable changed every proposed field', async () => {
    await acceptItem(logoChange({ issueRow: rid('issue') }), {}, null, ['Logo'])
    expect(patches.map(p => p.path)).toEqual([`${QUEUE}/${rid('q1')}`])
    expect(patches[0].fields[STATUS]).toBe('Applied')
  })
})

// The old picture behind a change, kept at Accept so Undo can put it back
// (Bryce, 3 Nov 2026: AISUM26 was accepted and undone, and its listing kept
// the new logo – the proposal named the old one only as "aisum26.svg").
describe('the old picture on Accept and Undo', () => {
  const EDITS = 'fldzCgKQbopgcbrwq'
  const BEFORE = '(before)'
  const newLogo = 'https://aisum.org/sites/aisanz/icon-192.png'
  // Airtable's links carry when they stop working: 2100, and 2023.
  const fresh =
    'https://v5.airtableusercontent.com/v3/u/58/58/4102444800000/abc/def/ghi'
  const spent =
    'https://v5.airtableusercontent.com/v3/u/58/58/1700000000000/abc/def/ghi'
  const store = 'https://store.public.blob.vercel-storage.com/'
  let patches: { path: string; fields: Record<string, unknown> }[]
  let stored: Record<string, unknown>
  let row: Record<string, unknown>

  beforeEach(() => {
    patches = []
    row = {}
    stored = {
      Logo: [
        {
          id: 'attOld0000000001',
          url: fresh,
          filename: 'aisum26.svg',
          type: 'image/svg+xml',
          size: 6,
        },
      ],
    }
    process.env.AIRTABLE_TOKEN = 'test-token'
    process.env.AIRTABLE_BASE_ID = 'appTest'
    process.env.BLOB_READ_WRITE_TOKEN = 'test-blob'
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        new URL(url).hostname === 'v5.airtableusercontent.com'
          ? new Response('<svg/>', {
              headers: { 'content-type': 'image/svg+xml' },
            })
          : Response.json({
              tables: [
                {
                  id: EVENTS,
                  fields: [
                    { id: 'fldName', name: 'Name', type: 'singleLineText' },
                    {
                      id: 'fldLogo',
                      name: 'Logo',
                      type: 'multipleAttachments',
                    },
                    {
                      id: 'fldHost',
                      name: 'Host name',
                      type: 'singleLineText',
                    },
                  ],
                },
              ],
            })
      )
    )
    mocks.put.mockReset()
    mocks.put.mockImplementation(async (path: string) => ({
      url: `${store}${path}`,
    }))
    mocks.airtableRequest.mockReset()
    mocks.airtableRequest.mockImplementation(
      async (path: string, init?: RequestInit) => {
        if (init?.method === 'PATCH') {
          const body = JSON.parse(String(init.body)) as {
            fields: Record<string, unknown>
          }
          patches.push({ path, fields: body.fields })
          return new Response('{}', { status: 200 })
        }
        if (path.startsWith(QUEUE)) return Response.json({ fields: row })
        return Response.json({ id: rid('live'), fields: stored })
      }
    )
  })

  const logoChange = (over: Partial<QueueItem> = {}) =>
    item({
      type: 'Change',
      source: 'Broom',
      changes: [{ field: 'Logo', from: 'aisum26.svg', to: newLogo }],
      ...over,
    })

  const savedBefore = () =>
    (JSON.parse(String(patches[1].fields[EDITS])) as Record<string, unknown>)[
      BEFORE
    ] as Record<string, unknown>

  it('keeps a lasting copy of the logo it replaces, and Undo writes that back', async () => {
    await acceptItem(logoChange(), {})
    expect(patches[0].fields).toEqual({
      Logo: [{ url: newLogo, filename: 'icon-192.png' }],
    })
    // The copy is named by its bytes, in the Blob store's queue/before/.
    expect(mocks.put).toHaveBeenCalledTimes(1)
    const [path] = mocks.put.mock.calls[0] as [string]
    expect(path).toMatch(/^queue\/before\/[0-9a-f]{16}\.svg$/)
    const kept = [{ url: `${store}${path}`, filename: 'aisum26.svg' }]
    expect(savedBefore()).toEqual({ Logo: kept })

    patches = []
    const notBack = await undoItem(
      logoChange({ status: 'Applied', before: { Logo: kept } })
    )
    expect(notBack).toEqual([])
    expect(patches[0]).toEqual({
      path: `${EVENTS}/${rid('live')}`,
      fields: { Logo: kept },
    })
    expect(patches[1].fields[STATUS]).toBe('Pending')
    // What it replaced is spent: the row's edits go back to the draft.
    expect(patches[1].fields[EDITS]).toBeNull()
  })

  it('keeps Airtable’s own link when the copy cannot be made, and says so in the log', async () => {
    mocks.put.mockRejectedValue(new Error('store is down'))
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    await acceptItem(logoChange(), {})
    expect(savedBefore()).toEqual({
      Logo: [{ url: fresh, filename: 'aisum26.svg' }],
    })
    expect(patches[1].fields[STATUS]).toBe('Applied')
    expect(warn.mock.calls.flat().join(' ')).toContain('store is down')
    warn.mockRestore()
  })

  it('puts an empty logo field back empty', async () => {
    stored = {}
    await acceptItem(logoChange(), {})
    expect(mocks.put).not.toHaveBeenCalled()
    expect(savedBefore()).toEqual({ Logo: [] })

    patches = []
    await undoItem(logoChange({ status: 'Applied', before: { Logo: [] } }))
    expect(patches[0].fields).toEqual({ Logo: [] })
  })

  // Fixed from Done today: Fable had put its own logo on the listing, so
  // Accept left the field, and the fix replaces Fable's.
  it('keeps the logo a fix after the decision replaces, when Accept had not written it', async () => {
    row = { [EDITS]: JSON.stringify({ '(kept by Fable)': ['Logo'] }) }
    const edit = [{ url: newLogo, filename: 'icon-192.png' }]
    await fixItem(logoChange({ status: 'Applied', keptByFable: ['Logo'] }), {
      Logo: edit,
    })
    expect(patches[0]).toEqual({
      path: `${EVENTS}/${rid('live')}`,
      fields: { Logo: edit },
    })
    const [path] = mocks.put.mock.calls[0] as [string]
    expect(JSON.parse(String(patches[1].fields[EDITS]))).toEqual({
      [BEFORE]: { Logo: [{ url: `${store}${path}`, filename: 'aisum26.svg' }] },
      Logo: edit,
    })
  })

  it('on Undo, leaves and names a logo kept only by a link that has run out', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const notBack = await undoItem(
      logoChange({
        status: 'Applied',
        changes: [
          { field: 'Logo', from: 'aisum26.svg', to: newLogo },
          { field: 'Host name', from: 'AIS ANZ', to: 'AISUM' },
        ],
        before: { Logo: [{ url: spent, filename: 'aisum26.svg' }] },
      })
    )
    expect(notBack).toEqual(['Logo'])
    expect(patches[0]).toEqual({
      path: `${EVENTS}/${rid('live')}`,
      fields: { 'Host name': 'AIS ANZ' },
    })
    expect(patches[1].fields[STATUS]).toBe('Pending')
    warn.mockRestore()
  })
})

// A change with fields edited beyond its proposal (Bryce, 5 Oct 2026: "I
// want a way of editing other random fields too"): Accept writes them with
// the proposed ones and keeps what they held; Undo puts that back.
describe('fields edited beyond a change’s proposal', () => {
  const ROW = 'fldzCgKQbopgcbrwq'
  const schema = [
    { id: 'fldName', name: 'Name', type: 'singleLineText' },
    { id: 'fldDesc', name: 'Description', type: 'multilineText' },
    { id: 'fldOpen', name: 'Open?', type: 'checkbox' },
    { id: 'fldHide', name: 'Hide?', type: 'checkbox' },
    { id: 'fldLogo', name: 'Logo', type: 'multipleAttachments' },
    { id: 'fldOrgs', name: 'Organizations', type: 'multipleRecordLinks' },
    { id: 'fldAge', name: 'Age', type: 'formula' },
    { id: 'fldHold', name: 'Newsletter hold', type: 'singleSelect' },
  ]
  let patches: { path: string; fields: Record<string, unknown> }[]
  // The record's Newsletter hold as Accept finds it: empty unless a test
  // fills it.
  let holdNow: string | null

  beforeEach(() => {
    patches = []
    holdNow = null
    process.env.AIRTABLE_TOKEN = 'test-token'
    process.env.AIRTABLE_BASE_ID = 'appTest'
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({ tables: [{ id: FUNDING, fields: schema }] })
      )
    )
    mocks.airtableRequest.mockReset()
    mocks.airtableRequest.mockImplementation(
      async (path: string, init?: RequestInit) => {
        if (init?.method === 'PATCH') {
          const body = JSON.parse(String(init.body)) as {
            fields: Record<string, unknown>
          }
          patches.push({ path, fields: body.fields })
          return new Response('{}', { status: 200 })
        }
        // the record as it is before Accept: an unticked box is absent
        return Response.json({
          id: rid('fund'),
          fields: {
            Name: 'Old name',
            Description: 'Old words',
            ...(holdNow ? { 'Newsletter hold': holdNow } : {}),
          },
        })
      }
    )
  })

  const change = (over: Partial<QueueItem> = {}) =>
    item({
      type: 'Change',
      source: 'Broom',
      page: '/funding',
      targetTable: FUNDING,
      targetRecord: rid('fund'),
      changes: [{ field: 'Name', from: 'Old name', to: 'New name' }],
      ...over,
    })

  it('keeps only the fields that can be written', () => {
    expect(
      extraEdits(
        change(),
        {
          Name: 'Typed name',
          Description: 'Fresh words',
          'Open?': true,
          'Publish?': true,
          Logo: 'https://x.org/a.png',
          Organizations: ['recA'],
          Age: '3',
        },
        schema
      )
    ).toEqual({ Description: 'Fresh words', 'Open?': true })
  })

  it('writes them with the proposed fields and keeps what they held', async () => {
    const edits = { Description: 'Fresh words', 'Open?': true }
    await acceptItem(change(), edits)
    expect(patches[0]).toEqual({
      path: `${FUNDING}/${rid('fund')}`,
      fields: {
        Name: 'New name',
        Description: 'Fresh words',
        'Open?': true,
      },
    })
    expect(patches[1].fields[STATUS]).toBe('Applied')
    expect(JSON.parse(String(patches[1].fields[ROW]))).toEqual({
      ...edits,
      '(before)': { Description: 'Old words', 'Open?': false },
    })
  })

  it('writes them on a flag with nothing proposed', async () => {
    await acceptItem(change({ changes: [] }), { Description: 'Fresh words' })
    expect(patches[0].fields).toEqual({ Description: 'Fresh words' })
  })

  it('reads nothing more when only proposed fields were edited', async () => {
    await acceptItem(change(), { Name: 'Typed name' })
    expect(patches[0].fields).toEqual({ Name: 'Typed name' })
    expect(JSON.parse(String(patches[1].fields[ROW]))).toEqual({
      Name: 'Typed name',
    })
    expect(
      mocks.airtableRequest.mock.calls.every(
        ([, init]) => (init as RequestInit | undefined)?.method === 'PATCH'
      )
    ).toBe(true)
  })

  it('writes a proposed Hide? or Publish? box, as a real true or false', async () => {
    await acceptItem(
      change({
        changes: [
          { field: 'Hide?', from: false, to: true },
          { field: 'Publish?', from: 'true', to: 'false (untick it)' },
        ],
      }),
      {}
    )
    expect(patches[0]).toEqual({
      path: `${FUNDING}/${rid('fund')}`,
      fields: { 'Hide?': true, 'Publish?': false },
    })
    expect(patches[1].fields[STATUS]).toBe('Applied')
  })

  // Emptying the Newsletter hold is what lets a listing into the next
  // newsletter (24 Dec 2026), so it has to reach Airtable as empty.
  describe('a change that empties the Newsletter hold', () => {
    const HOLD = 'Newsletter hold'
    const release = (over: Partial<QueueItem> = {}) =>
      change({
        changes: [{ field: HOLD, from: 'Until details are out', to: null }],
        ...over,
      })

    it('writes it as empty', async () => {
      await acceptItem(release(), {})
      expect(patches[0].fields).toEqual({ [HOLD]: null })
      expect(patches[1].fields[STATUS]).toBe('Applied')
    })

    it('writes the value picked over it, or emptied by hand', async () => {
      await acceptItem(release(), { [HOLD]: 'Site only' })
      expect(patches[0].fields).toEqual({ [HOLD]: 'Site only' })
      patches = []
      await acceptItem(change(), { [HOLD]: null })
      expect(patches[0].fields).toEqual({ Name: 'New name', [HOLD]: null })
    })

    // "Site only" is a person's word (24 Dec 2026): a release proposed
    // before it was chosen doesn't undo it.
    it('leaves a hold that has become Site only since, and says so', async () => {
      holdNow = 'Site only'
      const both = release({
        changes: [
          { field: 'Name', from: 'Old name', to: 'New name' },
          { field: HOLD, from: 'Until details are out', to: null },
        ],
      })
      await acceptItem(both, {})
      expect(patches[0].fields).toEqual({ Name: 'New name' })
      expect(patches[1].fields[STATUS]).toBe('Applied')
      const saved = JSON.parse(String(patches[1].fields[ROW]))
      expect(saved).toEqual({ [LEFT_OUT_KEY]: [HOLD] })
      // Undo takes back the name alone.
      patches = []
      await undoItem({ ...both, status: 'Applied', leftOut: [HOLD] })
      expect(patches[0].fields).toEqual({ Name: 'Old name' })
    })

    it('writes nothing when that was all the change proposed', async () => {
      holdNow = 'Site only'
      await acceptItem(release(), {})
      expect(patches).toHaveLength(1)
      expect(patches[0].fields[STATUS]).toBe('Applied')
      expect(JSON.parse(String(patches[0].fields[ROW]))).toEqual({
        [LEFT_OUT_KEY]: [HOLD],
      })
    })

    it('still ends Site only when the change or the row says to', async () => {
      holdNow = 'Site only'
      await acceptItem(
        release({ changes: [{ field: HOLD, from: 'Site only', to: null }] }),
        {}
      )
      expect(patches[0].fields).toEqual({ [HOLD]: null })
      patches = []
      await acceptItem(release(), { [HOLD]: null })
      expect(patches[0].fields).toEqual({ [HOLD]: null })
    })

    it('still ends the hold it was proposed for', async () => {
      holdNow = 'Until details are out'
      await acceptItem(release(), {})
      expect(patches[0].fields).toEqual({ [HOLD]: null })
    })

    it('puts the hold back on Undo', async () => {
      await undoItem(release({ status: 'Applied' }))
      expect(patches[0].fields).toEqual({ [HOLD]: 'Until details are out' })
    })

    it('leaves a Site only chosen after Accept alone on Undo', async () => {
      holdNow = 'Site only'
      await undoItem(
        release({
          status: 'Applied',
          changes: [
            { field: 'Name', from: 'Old name', to: 'New name' },
            { field: HOLD, from: 'Until details are out', to: null },
          ],
        })
      )
      expect(patches[0].fields).toEqual({ Name: 'Old name' })
      // One the row's own edit had set goes back like any other edit.
      patches = []
      await undoItem(
        release({
          status: 'Applied',
          edits: { [HOLD]: 'Site only' },
          before: { [HOLD]: 'Until details are out' },
        })
      )
      expect(patches[0].fields).toEqual({ [HOLD]: 'Until details are out' })
    })
  })

  it('still never writes Publish? typed in beyond the proposal', async () => {
    await acceptItem(change(), { 'Publish?': false })
    expect(patches[0].fields).toEqual({ Name: 'New name' })
  })

  it('hides the listing too when Hide? was ticked beside the proposal, and Undo shows it again', async () => {
    await acceptItem(change(), { 'Hide?': true })
    expect(patches[0].fields).toEqual({ Name: 'New name', 'Hide?': true })
    expect(JSON.parse(String(patches[1].fields[ROW]))).toMatchObject({
      'Hide?': true,
      '(before)': { 'Hide?': false },
    })
    patches = []
    await undoItem(
      change({
        status: 'Applied',
        edits: { 'Hide?': true },
        before: { 'Hide?': false },
      })
    )
    expect(patches[0].fields).toEqual({ Name: 'Old name', 'Hide?': false })
  })

  it('takes Hide? from the page only where asked to, as a real yes or no', () => {
    expect(sanitiseEdits({ Name: 'A', 'Hide?': true })).toEqual({ Name: 'A' })
    const hide = { hide: true }
    expect(sanitiseEdits({ 'Hide?': true }, hide)).toEqual({ 'Hide?': true })
    expect(sanitiseEdits({ 'Hide?': false }, hide)).toEqual({ 'Hide?': false })
    expect(sanitiseEdits({ 'Hide?': 'true' }, hide)).toEqual({})
    expect(sanitiseEdits({ 'Publish?': true }, hide)).toEqual({})
  })

  it('on Undo, puts a proposed Hide? box back as it was', async () => {
    await undoItem(
      change({
        status: 'Applied',
        changes: [{ field: 'Hide?', from: null, to: true }],
      })
    )
    expect(patches[0]).toEqual({
      path: `${FUNDING}/${rid('fund')}`,
      fields: { 'Hide?': false },
    })
    expect(patches[1].fields[STATUS]).toBe('Pending')
  })

  it('on Undo, puts them back too and keeps the edits as the draft', async () => {
    await undoItem(
      change({
        status: 'Applied',
        edits: { Description: 'Fresh words', 'Open?': true },
        before: { Description: 'Old words', 'Open?': false },
      })
    )
    expect(patches[0]).toEqual({
      path: `${FUNDING}/${rid('fund')}`,
      fields: { Name: 'Old name', Description: 'Old words', 'Open?': false },
    })
    expect(patches[1].fields[STATUS]).toBe('Pending')
    expect(JSON.parse(String(patches[1].fields[ROW]))).toEqual({
      Description: 'Fresh words',
      'Open?': true,
    })
  })
})

describe('queueTargets', () => {
  beforeEach(() => {
    vi.mocked(getCatalog).mockReset()
    mocks.listAll.mockReset()
  })

  it('answers each target’s logo and link from the site’s catalog', async () => {
    vi.mocked(getCatalog).mockResolvedValue({
      listings: [
        {
          id: `organization:${rid('org')}`,
          logo: 'https://v5.airtableusercontent.com/org.png',
          url: 'https://example.org/',
          meta: {},
        },
        // a community without a join link: the catalog stands in a "#"
        {
          id: `community:${rid('comm')}`,
          logo: 'https://v5.airtableusercontent.com/comm.png',
          url: '#',
          meta: {},
        },
        // an advisor reached by email, which is no link to open
        {
          id: `person:${rid('adv')}`,
          logo: null,
          url: 'mailto:someone@example.org',
          meta: {},
        },
      ],
    } as never)
    const found = await queueTargets([
      { table: EVENTS, record: rid('org') },
      { table: EVENTS, record: rid('comm') },
      { table: EVENTS, record: rid('adv') },
      { table: EVENTS, record: rid('unknown') },
      { table: 'not-a-table', record: rid('org') },
    ])
    expect(found.links).toEqual({ [rid('org')]: 'https://example.org/' })
    expect(found.logos).toEqual({
      [rid('org')]: 'https://v5.airtableusercontent.com/org.png',
      [rid('comm')]: 'https://v5.airtableusercontent.com/comm.png',
    })
    expect(found.dates).toEqual({})
  })

  it('answers a published event’s start date and deadline', async () => {
    vi.mocked(getCatalog).mockResolvedValue({
      listings: [
        {
          id: `event:${rid('event')}`,
          logo: null,
          url: 'https://luma.com/x',
          meta: { startDate: '2026-10-09', applicationsClose: '2026-10-08' },
        },
        {
          id: `training:${rid('course')}`,
          logo: null,
          url: 'https://example.org/course',
          meta: { startDate: '2026-11-02' },
        },
      ],
    } as never)
    const found = await queueTargets([
      { table: EVENTS, record: rid('event') },
      { table: EVENTS, record: rid('course') },
    ])
    expect(found.dates).toEqual({
      [rid('event')]: { start: '2026-10-09', closes: '2026-10-08' },
      [rid('course')]: { start: '2026-11-02', closes: null },
    })
  })

  it('answers each listing’s name as it is now, from the catalog or its record', async () => {
    // a table no other test has the fields of
    const table = 'tblNAMESNAMES0001'
    process.env.AIRTABLE_TOKEN = 'test-token'
    process.env.AIRTABLE_BASE_ID = 'appTEST'
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({
          tables: [
            {
              id: table,
              primaryFieldId: 'fldName',
              fields: [
                { id: 'fldName', name: 'Name', type: 'singleLineText' },
                { id: 'fldLogo', name: 'Logo', type: 'multipleAttachments' },
              ],
            },
          ],
        })
      )
    )
    vi.mocked(getCatalog).mockResolvedValue({
      listings: [
        {
          id: `event:${rid('out')}`,
          type: 'event',
          name: 'Published name',
          logo: 'https://x.public.blob.vercel-storage.com/out.webp',
          url: 'https://luma.com/x',
          meta: {},
        },
        // a map card's name carries its short name too
        {
          id: `org:${rid('lab')}`,
          type: 'org',
          name: 'Foundations Lab (FL)',
          logo: 'https://x.public.blob.vercel-storage.com/lab.webp',
          url: 'https://example.org',
          meta: {},
        },
      ],
    } as never)
    let draft = 'Fable’s name'
    mocks.listAll.mockImplementation(async () => [
      { id: rid('draft'), fields: { Name: draft } },
      {
        id: rid('lab'),
        fields: {
          Name: 'Foundations Lab',
          Logo: [
            { url: 'https://x.public.blob.vercel-storage.com/other.webp' },
          ],
        },
      },
    ])
    const all = ['out', 'lab', 'draft'].map(n => ({
      table,
      record: rid(n),
    }))
    const found = await queueTargets(all)
    expect(found.names).toEqual({
      [rid('out')]: 'Published name',
      [rid('lab')]: 'Foundations Lab',
      [rid('draft')]: 'Fable’s name',
    })
    // the site's own picture stands for a published listing
    expect(found.logos[rid('lab')]).toMatch(/lab\.webp$/)

    // Held for five minutes, unless the record was just written to.
    draft = 'Renamed since'
    expect((await queueTargets(all)).names[rid('draft')]).toBe('Fable’s name')
    expect(mocks.listAll).toHaveBeenCalledTimes(1)
    const again = await queueTargets([
      { table, record: rid('draft'), fresh: true },
    ])
    expect(again.names[rid('draft')]).toBe('Renamed since')
    vi.unstubAllGlobals()
  })

  it('is empty when the catalog cannot be built', async () => {
    vi.mocked(getCatalog).mockRejectedValue(new Error('Airtable is down'))
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const found = await queueTargets([{ table: EVENTS, record: rid('org') }])
    expect(found).toEqual({ names: {}, logos: {}, links: {}, dates: {} })
    spy.mockRestore()
  })
})

describe('asAttachmentPreview', () => {
  const link = 'https://generality.org/assets/logo-glyph.svg'

  it('shows a picture named by its link on the card, one or several', () => {
    expect(asAttachmentPreview(link)).toEqual([
      { url: link, filename: 'logo-glyph.svg' },
    ])
    expect(asAttachmentPreview(`${link}, https://x.org/a.webp`)).toEqual([
      { url: link, filename: 'logo-glyph.svg' },
      { url: 'https://x.org/a.webp', filename: 'a.webp' },
    ])
    expect(asAttachmentPreview([{ url: link, filename: 'mark.svg' }])).toEqual([
      { url: link, filename: 'mark.svg' },
    ])
  })

  it('leaves anything that is not a picture link as it came', () => {
    expect(asAttachmentPreview('old badge, replaced')).toBe(
      'old badge, replaced'
    )
    expect(asAttachmentPreview(null)).toBe(null)
    expect(asAttachmentPreview([])).toEqual([])
  })
})

describe('mergeEdits', () => {
  const onRow = {
    'Short name': 'Generality Labs',
    'Logo (for cards)': 'https://generality.org/assets/logo-glyph.svg',
  }

  it('moves only the keys the page touched, keeping the rest of the row', () => {
    // A page that read the row before the logo edit landed edits Short name.
    expect(
      mergeEdits(onRow, { 'Short name': 'Generality' }, ['Short name'])
    ).toEqual({
      'Short name': 'Generality',
      'Logo (for cards)': 'https://generality.org/assets/logo-glyph.svg',
    })
    // An edit taken back on the page drops off the row.
    expect(mergeEdits(onRow, {}, ['Short name'])).toEqual({
      'Logo (for cards)': 'https://generality.org/assets/logo-glyph.svg',
    })
  })

  it('replaces the row\u2019s edits when no keys are named', () => {
    expect(mergeEdits(onRow, { Scale: 'Medium' })).toEqual({ Scale: 'Medium' })
    expect(mergeEdits(null, { Scale: 'Medium' }, ['Scale'])).toEqual({
      Scale: 'Medium',
    })
  })
})

describe('rejectReplyOf', () => {
  const decided = '2026-10-04T12:00:00.000Z'
  it('reads a saved rejection reply for this decision', () => {
    expect(
      rejectReplyOf(
        { since: decided, text: 'Thanks – not this one.', draft: 'r-1' },
        decided
      )
    ).toEqual({
      text: 'Thanks – not this one.',
      state: 'saved',
      error: null,
      box: 'bryce',
    })
  })
  it('says when the draft is in Rob’s Gmail', () => {
    expect(
      rejectReplyOf({ since: decided, draft: 'r-1', mailbox: 'rob' }, decided)
        ?.box
    ).toBe('rob')
  })
  it('reads a Discord decline kept to copy', () => {
    expect(
      rejectReplyOf(
        { since: decided, text: 'From Fable:\n>>> Thanks', ready: decided },
        decided
      )
    ).toEqual({
      text: 'From Fable:\n>>> Thanks',
      state: 'ready',
      error: null,
      box: 'bryce',
    })
  })
  it('reports one being written, or one that failed', () => {
    expect(
      rejectReplyOf({ since: decided, writing: decided }, decided)?.state
    ).toBe('writing')
    expect(
      rejectReplyOf({ since: decided, failed: 'Gmail said no' }, decided)
    ).toEqual({
      text: null,
      state: 'failed',
      error: 'Gmail said no',
      box: 'bryce',
    })
  })
  it('ignores a reply from an earlier rejection (Undo, then Reject again)', () => {
    expect(
      rejectReplyOf(
        { since: '2026-10-04T11:00:00.000Z', text: 'old', draft: 'r-0' },
        decided
      )
    ).toBeNull()
  })
})

describe('emailLinkOf', () => {
  const link =
    'https://mail.google.com/mail/?authuser=someone@example.com#all/1a1c1e17276b5143'

  it("reads the form's email from the proposal's notification block", () => {
    expect(
      emailLinkOf({
        kind: 'add',
        notification: { thread: '1a1c', message: '1a1c1e17276b5143', link },
      })
    ).toBe(link)
  })

  it('is null until the Mac has found the email', () => {
    expect(emailLinkOf({ kind: 'add' })).toBeNull()
    expect(emailLinkOf({ notification: 'soon' })).toBeNull()
    expect(emailLinkOf({ notification: { thread: '1a1c' } })).toBeNull()
  })

  it('passes on nothing but an https link to Gmail itself', () => {
    for (const bad of [
      'javascript:alert(1)',
      'http://mail.google.com/mail/#all/1a1c',
      'https://mail.google.com.example.org/mail/#all/1a1c',
      'https://example.org/?to=mail.google.com',
      'not a link',
    ])
      expect(emailLinkOf({ notification: { link: bad } })).toBeNull()
  })
})

describe('noReplyOf', () => {
  it('reads why a Form row has no reply draft', () => {
    expect(noReplyOf({ kind: 'add', no_reply: 'no email' })).toBe('no email')
    expect(noReplyOf({ no_reply: 'no notification' })).toBe('no notification')
  })
  it('gives way to a reply block, and is null when no reason is given', () => {
    expect(
      noReplyOf({ no_reply: 'no email', reply: { to: 'a@example.com' } })
    ).toBeNull()
    expect(noReplyOf({ kind: 'add' })).toBeNull()
  })
  it('warns about a reason it does not know', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(noReplyOf({ no_reply: 'mailbox full' })).toBeNull()
    expect(warn).toHaveBeenCalledOnce()
    warn.mockRestore()
  })
})

// "Update flag" from the chat (queue-flag.ts): against a stand-in Queue row
// that reads and patches like Airtable.
describe('waitItem', () => {
  // Bryce, 26 Nov 2026, on Common Ground: AI Safety, translated: he had
  // messaged the host on Luma and the item stayed in the list.
  const ID = rid('ground')
  const FLD = {
    title: 'fldeRsOE3DM3R2vbX',
    type: 'fldBc9YIDhjmu58f3',
    source: 'flddKkVy62MAZ8M0J',
    status: 'fldTXGYOoXcUApaI2',
    proposal: 'fldgl9Ny2jnu8T0Da',
    history: 'fldjRsqYJAwR6CXpA',
  }
  const proposal = {
    kind: 'add',
    table: EVENTS,
    record: rid('event'),
    page: '/events',
    fields: { Name: 'Common Ground', 'Start date': '2026-12-08' },
  }
  let row: Record<string, unknown>

  beforeEach(() => {
    row = {
      [FLD.title]: 'Common Ground: AI Safety, translated',
      [FLD.type]: 'Add',
      [FLD.source]: 'Comb',
      [FLD.status]: 'Pending',
      [FLD.proposal]: JSON.stringify(proposal),
    }
    mocks.airtableRequest.mockReset()
    mocks.airtableRequest.mockImplementation(
      async (path: string, init?: RequestInit) => {
        if (!path.startsWith(`${QUEUE}/${ID}`)) {
          return new Response('not here', { status: 404 })
        }
        if (init?.method === 'PATCH') {
          const body = JSON.parse(String(init.body)) as {
            fields: Record<string, unknown>
          }
          for (const [k, v] of Object.entries(body.fields)) {
            if (v === null) delete row[k]
            else row[k] = v
          }
        }
        return new Response(
          JSON.stringify({
            id: ID,
            createdTime: '2026-11-25T00:00:00.000Z',
            fields: row,
          }),
          { status: 200 }
        )
      }
    )
  })

  const current = async () => {
    const i = await getQueueItem(ID)
    if (!i) throw new Error('row gone')
    return i
  }
  const held = () =>
    JSON.parse(String(row[FLD.proposal])) as Record<string, unknown>
  const history = () =>
    (
      JSON.parse(String(row[FLD.history] ?? '[]')) as {
        did: string
        by: string
      }[]
    ).map(e => `${e.did} ${e.by}`)

  it('puts it in Waiting on them, then takes it out, each on the history', async () => {
    await waitItem(await current(), true, 'Bryce')
    const waiting = await current()
    expect(waiting.asked).toMatchObject({
      elsewhere: true,
      text: '',
      sentLink: null,
      answer: null,
    })
    expect(waiting.asked?.sentAt).toBe(waiting.asked?.at)
    expect(held().waiting_on).toMatchObject({ text: '', by: 'Bryce' })
    expect(held().reply).toBeUndefined()

    await waitItem(waiting, false, 'Bryce')
    expect((await current()).asked).toBeNull()
    expect(held()).toEqual(proposal)
    expect(history()).toEqual(['wait Bryce', 'unwait Bryce'])
  })

  it('keeps what the chat said he asked', async () => {
    row[FLD.proposal] = JSON.stringify({
      ...proposal,
      waiting_on: { at: '2026-11-01T00:00:00Z', text: 'Is it about x-risk?' },
    })
    // That wait ran out long ago: G starts a new one with the same words.
    await waitItem(await current(), true, 'Bryce')
    const w = held().waiting_on as Record<string, unknown>
    expect(w.text).toBe('Is it about x-risk?')
    expect(w.at).not.toBe('2026-11-01T00:00:00Z')
  })

  it('refuses a second wait, a stop with nothing waiting, and a decided item', async () => {
    await waitItem(await current(), true, 'Bryce')
    await expect(waitItem(await current(), true, 'Bryce')).rejects.toThrow(
      /waiting on them already/
    )
    row[FLD.proposal] = JSON.stringify(proposal)
    await expect(waitItem(await current(), false, 'Bryce')).rejects.toThrow(
      /not waiting/
    )
    row[FLD.status] = 'Applied'
    await expect(waitItem(await current(), true, 'Bryce')).rejects.toThrow(
      /already applied/
    )
  })

  it('reads the later of an emailed question and one asked elsewhere', async () => {
    row[FLD.proposal] = JSON.stringify({
      ...proposal,
      reply: {
        to: 'host@example.org',
        thread: '1a2b3c4d5e6f',
        asked: {
          at: '2026-11-20T00:00:00Z',
          text: 'By email?',
          to: 'host@example.org',
        },
      },
      waiting_on: { at: '2026-11-26T09:30:00Z', text: 'On Luma?' },
    })
    expect((await current()).asked?.text).toBe('On Luma?')
  })
})

// Bryce, 9 Dec 2026: "make Position highlighted subtly until clicked by Rob
// or me – because we keep forgetting to do it".
describe('seePosition', () => {
  const ID = rid('place')
  const FLD = {
    title: 'fldeRsOE3DM3R2vbX',
    type: 'fldBc9YIDhjmu58f3',
    source: 'flddKkVy62MAZ8M0J',
    status: 'fldTXGYOoXcUApaI2',
    proposal: 'fldgl9Ny2jnu8T0Da',
    history: 'fldjRsqYJAwR6CXpA',
    targetTable: 'fld45SUjstUZROuXl',
  }
  const proposal = {
    kind: 'add',
    fields: { Name: 'Hack Club: HCB' },
    reply: { to: 'zach@example.org' },
  }
  let row: Record<string, unknown>
  let patches: number

  beforeEach(() => {
    patches = 0
    row = {
      [FLD.title]: 'Hack Club: HCB',
      [FLD.type]: 'Add',
      [FLD.source]: 'Form',
      [FLD.status]: 'Pending',
      [FLD.targetTable]: FUNDING,
      [FLD.proposal]: JSON.stringify(proposal),
    }
    mocks.airtableRequest.mockReset()
    mocks.airtableRequest.mockImplementation(
      async (path: string, init?: RequestInit) => {
        if (!path.startsWith(`${QUEUE}/${ID}`)) {
          return new Response('not here', { status: 404 })
        }
        if (init?.method === 'PATCH') {
          patches++
          const body = JSON.parse(String(init.body)) as {
            fields: Record<string, unknown>
          }
          Object.assign(row, body.fields)
        }
        return new Response(
          JSON.stringify({
            id: ID,
            createdTime: '2026-12-08T00:00:00.000Z',
            fields: row,
          }),
          { status: 200 }
        )
      }
    )
  })

  const current = async () => {
    const i = await getQueueItem(ID)
    if (!i) throw new Error('row gone')
    return i
  }
  const held = () =>
    JSON.parse(String(row[FLD.proposal])) as Record<string, unknown>

  it('marks the row once, keeping the rest of the Proposal and the History', async () => {
    expect((await current()).positionSeen).toBe(false)
    await seePosition(await current(), 'Rob Grayson')
    expect((await current()).positionSeen).toBe(true)
    const { position_seen: seen, ...rest } = held()
    expect(rest).toEqual(proposal)
    expect(seen).toMatchObject({ table: FUNDING, by: 'Rob Grayson' })
    expect(row[FLD.history]).toBeUndefined()
    await seePosition(await current(), 'Bryce')
    expect(patches).toBe(1)
    expect((held().position_seen as { by: string }).by).toBe('Rob Grayson')
  })

  it('stands out again once the listing moves to another page', async () => {
    await seePosition(await current(), 'Bryce')
    row[FLD.targetTable] = EVENTS
    expect((await current()).positionSeen).toBe(false)
  })

  it('refuses a decided item and a change', async () => {
    row[FLD.status] = 'Applied'
    await expect(seePosition(await current(), 'Bryce')).rejects.toThrow(
      /already applied/
    )
    row[FLD.status] = 'Pending'
    row[FLD.type] = 'Change'
    await expect(seePosition(await current(), 'Bryce')).rejects.toThrow(
      /Only an addition/
    )
    expect(patches).toBe(0)
  })
})

describe('a change proposed in the Queue chat', () => {
  const ID = rid('chatrow')
  const proposal = (chat?: unknown) => ({
    kind: 'change',
    table: 'tblXbN9swwldwq8f7',
    record: rid('event'),
    page: '/events',
    name: 'Careers Evening',
    changes: [{ field: 'Deadline', from: null, to: '2026-12-12' }],
    ...(chat === undefined ? {} : { chat }),
  })
  const MARK = {
    by: 'Rob Grayson',
    email: 'rob@example.org',
    row: rid('other'),
    at: '2026-11-30T03:00:00Z',
  }
  let fields: Record<string, unknown> = {}

  beforeEach(() => {
    mocks.airtableRequest.mockReset()
    mocks.airtableRequest.mockImplementation(async (path: string) =>
      path.startsWith(`${QUEUE}/${ID}`)
        ? new Response(
            JSON.stringify({
              id: ID,
              createdTime: '2026-11-30T03:00:00.000Z',
              fields,
            }),
            { status: 200 }
          )
        : new Response('not here', { status: 404 })
    )
  })

  const row = (source: string, chat?: unknown) => {
    fields = {
      fldeRsOE3DM3R2vbX: 'Careers Evening: deadline',
      fldBc9YIDhjmu58f3: 'Change',
      flddKkVy62MAZ8M0J: source,
      fldTXGYOoXcUApaI2: 'Pending',
      fld45SUjstUZROuXl: 'tblXbN9swwldwq8f7',
      fldszXtLdUijgFG4l: rid('event'),
      fld9VtbNjLpodrtA7: 'The page now gives 12 December.',
      fldgl9Ny2jnu8T0Da: JSON.stringify(proposal(chat)),
    }
    return getQueueItem(ID)
  }

  it('reads as Queue chat, with who asked', async () => {
    const item = await row('Queue chat', MARK)
    expect(item?.source).toBe('Queue chat')
    expect(item?.chatBy).toBe('Rob Grayson')
    // Its words are kept as the row has them, for the page to show: the
    // reasons alone, since who asked is in the proposal's `chat`.
    expect(item?.sourceExcerpt).toBe('The page now gives 12 December.')
  })

  it('reads the same while the Mac files it under Comb', async () => {
    const item = await row('Comb', MARK)
    expect(item?.source).toBe('Queue chat')
    expect(item?.chatBy).toBe('Rob Grayson')
  })

  it('names nobody when the row does not', async () => {
    expect((await row('Queue chat'))?.chatBy).toBeNull()
    const item = await row('Queue chat', { email: 'rob@example.org' })
    expect(item?.source).toBe('Queue chat')
    expect(item?.chatBy).toBeNull()
  })

  it('leaves every other row as it was', async () => {
    const comb = await row('Comb')
    expect(comb?.source).toBe('Comb')
    expect(comb && 'chatBy' in comb).toBe(false)
    expect((await row('Email'))?.source).toBe('Email')
  })
})

describe('a change filed with "Change a listing"', () => {
  const ID = rid('filedrow')
  const SUB = rid('submission')
  let fields: Record<string, unknown> = {}

  beforeEach(() => {
    mocks.filedChanges.mockReset()
    mocks.filedChanges.mockResolvedValue({ [SUB]: 'Rob Grayson' })
    mocks.airtableRequest.mockReset()
    mocks.airtableRequest.mockImplementation(async (path: string) =>
      path.startsWith(`${QUEUE}/${ID}`)
        ? new Response(
            JSON.stringify({
              id: ID,
              createdTime: '2026-12-11T09:00:00.000Z',
              fields,
            }),
            { status: 200 }
          )
        : new Response('not here', { status: 404 })
    )
  })

  const row = (source: string, submission?: unknown) => {
    fields = {
      fldeRsOE3DM3R2vbX: 'Careers Evening: link',
      fldBc9YIDhjmu58f3: 'Change',
      flddKkVy62MAZ8M0J: source,
      fldTXGYOoXcUApaI2: 'Pending',
      fld9VtbNjLpodrtA7:
        'Change a listing, 11 December 2026:\nThe link is dead.',
      fldgl9Ny2jnu8T0Da: JSON.stringify({
        kind: 'change',
        table: 'tblXbN9swwldwq8f7',
        record: rid('event'),
        page: '/events',
        changes: [],
        ...(submission === undefined ? {} : { submission }),
      }),
    }
    return getQueueItem(ID)
  }
  const corrections = (record: string) => ({
    table: 'tblKm44KngUDniaDR',
    record,
  })

  it('names who filed it, from the site’s own note', async () => {
    const item = await row('Form', corrections(SUB))
    expect(item?.filedBy).toBe('Rob Grayson')
    expect(item?.source).toBe('Form')
  })

  it('names nobody for a visitor’s correction', async () => {
    const item = await row('Form', corrections(rid('visitor')))
    expect(item && 'filedBy' in item).toBe(false)
  })

  it('never trusts a submission in another table or another source', async () => {
    expect(
      (await row('Form', { table: 'tblXbN9swwldwq8f7', record: SUB }))?.filedBy
    ).toBeUndefined()
    expect((await row('Email', corrections(SUB)))?.filedBy).toBeUndefined()
    expect((await row('Form'))?.filedBy).toBeUndefined()
  })

  it('shows the item as before when the note cannot be read', async () => {
    mocks.filedChanges.mockRejectedValue(new Error('Redis is down'))
    const item = await row('Form', corrections(SUB))
    expect(item?.title).toBe('Careers Evening: link')
    expect(item?.filedBy).toBeUndefined()
  })
})

describe('what a decision on a change or a rule is made on', () => {
  const ID = rid('shownrow')
  const FLD = {
    title: 'fldeRsOE3DM3R2vbX',
    type: 'fldBc9YIDhjmu58f3',
    source: 'flddKkVy62MAZ8M0J',
    status: 'fldTXGYOoXcUApaI2',
    proposal: 'fldgl9Ny2jnu8T0Da',
    targetTable: 'fld45SUjstUZROuXl',
    targetRecord: 'fldszXtLdUijgFG4l',
  }
  let fields: Record<string, unknown> = {}

  beforeEach(() => {
    mocks.airtableRequest.mockReset()
    mocks.airtableRequest.mockImplementation(async (path: string) =>
      path.startsWith(`${QUEUE}/${ID}`)
        ? new Response(
            JSON.stringify({
              id: ID,
              createdTime: '2026-11-30T03:00:00.000Z',
              fields,
            }),
            { status: 200 }
          )
        : new Response('not here', { status: 404 })
    )
  })

  const read = async (row: Record<string, unknown>) => {
    fields = { [FLD.title]: 'An item', [FLD.status]: 'Pending', ...row }
    const got = await getQueueItem(ID)
    if (!got) throw new Error('row gone')
    return got
  }
  const changes = [{ field: 'Deadline', from: null, to: '2026-12-12' }]
  const changeRow = (proposal: object = { kind: 'change', changes }) => ({
    [FLD.type]: 'Change',
    [FLD.source]: 'Broom',
    [FLD.targetTable]: EVENTS,
    [FLD.targetRecord]: rid('event'),
    [FLD.proposal]: JSON.stringify(proposal),
  })
  const edits = [
    {
      file: '~/Queue/chat-lessons.md',
      find: '## Dates\n',
      replace: '## Dates\n- New.\n',
    },
  ]
  const ruleRow = (proposal: object = { kind: 'rule', edits }) => ({
    [FLD.type]: 'Rule',
    [FLD.source]: 'Teach',
    [FLD.proposal]: JSON.stringify(proposal),
  })

  it('marks a rule still being tested, and holds back a result against him', async () => {
    const tested = [
      { file: '~/Comb/description-rules.md', find: 'a', replace: 'a\nb' },
    ]
    const replay = (outcome: string) => ({
      checked: 50,
      pool: 'your past decisions on /training additions',
      results: [{ row: 'rec1', title: 'T', outcome, why: 'w' }],
    })
    const rule = (over: object) =>
      ruleRow({ kind: 'rule', edits: tested, ...over })
    const against = await read(rule({ replay: replay('breaks') }))
    expect(against.ruleTesting).toBe('hidden')
    expect(against.ruleTest).toBeNull()
    const passed = await read(rule({ replay: replay('fixes') }))
    expect(passed).not.toHaveProperty('ruleTesting')
    expect(passed.ruleTest?.counts.fixes).toBe(1)
    // A teammate's question on it: Bryce sees it, and its test, as it is.
    const asked = await read({
      ...rule({ replay: replay('breaks') }),
      // The For Bryce field
      fldWFnmC0u06GNC6B: JSON.stringify({
        kind: 'ask',
        by: 'Rob Grayson',
        at: '2026-12-24T06:00:00.000Z',
        question: 'Is this right?',
      }),
    })
    expect(asked).not.toHaveProperty('ruleTesting')
    expect(asked.ruleTest?.counts.breaks).toBe(1)
  })

  it('rides on a change as the fingerprint of its changes and its listing', async () => {
    const got = await read(changeRow())
    expect(got.shown).toBe(
      shownOf({
        type: 'Change',
        proposal: { changes },
        targetTable: EVENTS,
        targetRecord: rid('event'),
      })
    )
    expect(got.shown).toMatch(/^[0-9a-f]{64}$/)
    // Another value, another fingerprint.
    const other = await read(
      changeRow({
        kind: 'change',
        changes: [{ ...changes[0], to: '2026-12-13' }],
      })
    )
    expect(other.shown).not.toBe(got.shown)
  })

  it('rides on a rule as the fingerprint of its edits', async () => {
    const got = await read(ruleRow())
    expect(got.shown).toBe(shownOf({ type: 'Rule', proposal: { edits } }))
    // The words about the edits are not part of it.
    const worded = await read(
      ruleRow({
        kind: 'rule',
        edits,
        summary: 'Says something else',
        wording: 'x',
      })
    )
    expect(worded.shown).toBe(got.shown)
  })

  it('is not on an addition', async () => {
    const got = await read({
      [FLD.type]: 'Add',
      [FLD.source]: 'Comb',
      [FLD.proposal]: JSON.stringify({ kind: 'add', fields: { Name: 'X' } }),
    })
    expect('shown' in got).toBe(false)
  })

  it('lets a decision through only on the fingerprint the row has now', async () => {
    const got = await read(changeRow())
    expect(() => requireShown(got, got.shown)).not.toThrow()
    // The row changed after the page read it.
    const now = await read(
      changeRow({
        kind: 'change',
        changes: [{ ...changes[0], to: '2027-01-01' }],
      })
    )
    expect(() => requireShown(now, got.shown)).toThrow(
      expect.objectContaining({ status: 412 })
    )
    // A page that sent none, or something that is not one.
    for (const none of [undefined, null, '', 7, { shown: got.shown }]) {
      expect(() => requireShown(got, none)).toThrow(
        expect.objectContaining({ status: 412 })
      )
    }
    const rule = await read(ruleRow())
    expect(() => requireShown(rule, rule.shown)).not.toThrow()
    expect(() => requireShown(rule, got.shown)).toThrow(
      expect.objectContaining({ status: 412 })
    )
  })

  it('asks nothing of an addition', async () => {
    const add = await read({
      [FLD.type]: 'Add',
      [FLD.proposal]: JSON.stringify({ kind: 'add', fields: { Name: 'X' } }),
    })
    expect(() => requireShown(add, undefined)).not.toThrow()
  })

  it('reads a marked rule’s edits for its card, and not the address on the mark', async () => {
    const got = await read(
      ruleRow({
        kind: 'rule',
        edits,
        summary: 'A story about the edits',
        public: {
          wording: 'said',
          edits: [
            { file: '~/Comb/listing-policy.md', find: 'a', replace: 'b' },
          ],
        },
        bryce_applies: {
          why: 'Proposed in the Queue chat',
          chat: 'rob@example.org',
          name: 'Rob Grayson',
          at: '2026-11-30T03:00:00Z',
        },
      })
    )
    expect(got.ruleMark).toEqual({ chat: true, name: 'Rob Grayson' })
    expect(got.ruleEdits).toEqual(edits)
    expect(got.rulePublicEdits).toEqual([
      { file: '~/Comb/listing-policy.md', find: 'a', replace: 'b' },
    ])
    expect(JSON.stringify(got)).not.toContain('rob@example.org')
  })

  it('says so when a marked rule’s edits cannot be read', async () => {
    const got = await read(
      ruleRow({
        kind: 'rule',
        edits: [{ file: 'f', find: 'a' }],
        bryce_applies: {},
      })
    )
    expect(got.ruleMark).toEqual({ chat: false, name: null })
    expect(got.ruleEdits).toBeNull()
    expect(got.rulePublicEdits).toBeNull()
  })

  it('leaves a rule with no mark as it was, but for its edits', async () => {
    const got = await read(ruleRow())
    expect('ruleMark' in got).toBe(false)
    expect('rulePublicEdits' in got).toBe(false)
    // The card's boxes for typing its wording start from them (9 Dec 2026).
    expect(got.ruleEdits).toEqual(edits)
    expect(got.ruleHand).toBeNull()
  })
})

describe('an addition is published as its record stood on the page', () => {
  // A table of its own: the field list is kept ten minutes per table, and
  // other tests here leave theirs behind.
  const TABLE = 'tblSHOWNRECORD001'
  const REC = rid('unpublished')
  const COLUMNS = [
    { id: 'fldN', name: 'Name', type: 'singleLineText' },
    { id: 'fldD', name: 'Description', type: 'multilineText' },
    { id: 'fldL', name: 'Logo', type: 'multipleAttachments' },
    { id: 'fldF', name: 'Days left', type: 'formula' },
  ]
  let columns: typeof COLUMNS
  let stored: Record<string, unknown> | null
  let writes: number
  let schemaReads: number

  beforeEach(() => {
    columns = COLUMNS
    stored = {
      Name: 'Careers Evening',
      Description: 'Short talks, then questions.',
      Logo: [
        {
          id: 'attLOGO0000000001',
          url: 'https://v5.airtableusercontent.com/first-link',
          filename: 'logo.png',
          size: 1200,
        },
      ],
      'Days left': 12,
      'Publish?': false,
    }
    writes = 0
    schemaReads = 0
    process.env.AIRTABLE_TOKEN = 'test-token'
    process.env.AIRTABLE_BASE_ID = 'appTest'
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        schemaReads++
        return Response.json({
          tables: [{ id: TABLE, primaryFieldId: 'fldN', fields: columns }],
        })
      })
    )
    mocks.airtableRequest.mockReset()
    mocks.airtableRequest.mockImplementation(
      async (path: string, init?: RequestInit) => {
        if (init?.method) {
          writes++
          return new Response('{}', { status: 200 })
        }
        return path.startsWith(`${TABLE}/${REC}`) && stored
          ? Response.json({ id: REC, fields: stored })
          : new Response('not here', { status: 404 })
      }
    )
  })

  const addition = (over: Partial<QueueItem> = {}) =>
    item({ targetTable: TABLE, targetRecord: REC, ...over })
  /** The page's read of the record, with the field list read anew. */
  const pageRead = async () => {
    const read = await readTarget(TABLE, REC, true)
    if (!read) throw new Error('record gone')
    return read
  }

  it('hands the page the record’s fingerprint with its read of it', async () => {
    const read = await pageRead()
    expect(read.fields).toMatchObject({
      Name: 'Careers Evening',
      Description: 'Short talks, then questions.',
    })
    expect(read.schema.map(f => f.name)).toEqual(COLUMNS.map(c => c.name))
    // Over what the page shows of it: no computed field, no Publish?.
    expect(read.shown).toBe(
      shownOfRecord({
        table: TABLE,
        record: REC,
        fields: {
          Name: 'Careers Evening',
          Description: 'Short talks, then questions.',
          Logo: [{ id: 'attLOGO0000000001', url: 'any' }],
        },
        types: new Map(),
      })
    )
    expect(await readTarget(TABLE, rid('nosuch'))).toBeNull()
  })

  it('lets Publish through on the record the page read, and says what it was made on', async () => {
    const { shown } = await pageRead()
    const it0 = addition()
    await expect(requireRecordShown(it0, shown)).resolves.toBeUndefined()
    // For the decision's History entry.
    expect(it0.shown).toBe(shown)
    expect(writes).toBe(0)
  })

  it('refuses when a field was rewritten after the page read it', async () => {
    const { shown } = await pageRead()
    for (const rewrite of [
      (f: Record<string, unknown>) => (f.Description = 'Put there by a chat.'),
      (f: Record<string, unknown>) => (f.Name = 'Another name'),
      (f: Record<string, unknown>) => (f.Link = 'https://example.org/new'),
      (f: Record<string, unknown>) => delete f.Logo,
      (f: Record<string, unknown>) =>
        (f.Logo = [{ id: 'attLOGO0000000002', url: 'https://x/y' }]),
    ]) {
      const was = { ...(stored as Record<string, unknown>) }
      rewrite(stored as Record<string, unknown>)
      const it0 = addition()
      await expect(requireRecordShown(it0, shown)).rejects.toMatchObject({
        status: 412,
        message: expect.stringContaining('updated just before you pressed'),
      })
      expect(it0.shown ?? null).toBeNull()
      stored = was
    }
    expect(writes).toBe(0)
    // Read again, the page has the record as it is, and Publish goes.
    ;(stored as Record<string, unknown>).Description = 'Put there by a chat.'
    const again = await pageRead()
    expect(again.shown).not.toBe(shown)
    expect(again.fields.Description).toBe('Put there by a chat.')
    await expect(
      requireRecordShown(addition(), again.shown)
    ).resolves.toBeUndefined()
  })

  it('does not refuse for what moves by itself', async () => {
    const { shown } = await pageRead()
    const f = stored as Record<string, unknown>
    // A formula on today's date, a picture's link renewed by Airtable, and
    // the Publish? box, which the page is never handed.
    f['Days left'] = 11
    f.Logo = [
      {
        id: 'attLOGO0000000001',
        url: 'https://v5.airtableusercontent.com/second-link',
        filename: 'logo.png',
        size: 1200,
        type: 'image/png',
      },
    ]
    await expect(requireRecordShown(addition(), shown)).resolves.toBeUndefined()
  })

  it('refuses a page that had not read the record', async () => {
    for (const sent of [undefined, null, 42, { shown: 'x' }]) {
      await expect(requireRecordShown(addition(), sent)).rejects.toMatchObject({
        status: 412,
        message: expect.stringContaining('still loading the listing'),
      })
    }
    // A change's or a rule's fingerprint is no record's.
    await expect(
      requireRecordShown(addition(), 'a'.repeat(64))
    ).rejects.toMatchObject({ status: 412 })
  })

  it('reads the field list anew before refusing, so a list that just changed refuses nothing', async () => {
    // This server still holds the list from before "Days left" was made a
    // formula (it read as a number column then, which the page shows).
    columns = COLUMNS.map(c =>
      c.name === 'Days left' ? { ...c, type: 'number' } : c
    )
    await readTarget(TABLE, REC, true)
    // The page read it elsewhere, with the list as it is now.
    columns = COLUMNS
    const shown = shownOfRecord({
      table: TABLE,
      record: REC,
      fields: stored as Record<string, unknown>,
      types: new Map(COLUMNS.map(c => [c.name, c.type])),
      never: new Set(['Publish?', 'Hide?']),
    })
    const before = schemaReads
    await expect(requireRecordShown(addition(), shown)).resolves.toBeUndefined()
    expect(schemaReads).toBe(before + 1)
    // And a record that really changed is still refused, after that look.
    ;(stored as Record<string, unknown>).Name = 'Another name'
    await expect(requireRecordShown(addition(), shown)).rejects.toMatchObject({
      status: 412,
    })
  })

  it('has nothing to check where no record is about to be published', async () => {
    const reads = () =>
      mocks.airtableRequest.mock.calls.filter(c => !c[1]?.method).length
    for (const one of [
      addition({ type: 'Change' }),
      addition({ type: 'Rule', targetTable: null, targetRecord: null }),
      // Decided already: the accept says so itself.
      addition({ status: 'Applied' }),
      addition({ status: 'Rejected' }),
      addition({ targetRecord: null }),
      addition({ targetRecord: 'not a record id' }),
    ]) {
      await expect(requireRecordShown(one, undefined)).resolves.toBeUndefined()
    }
    expect(reads()).toBe(0)
    // Its record is gone: the accept has its own words for that.
    stored = null
    await expect(
      requireRecordShown(addition(), 'a'.repeat(64))
    ).resolves.toBeUndefined()
  })
})

describe('flagItem / unflagItem', () => {
  const ID = rid('bruin')
  const FLD = {
    title: 'fldeRsOE3DM3R2vbX',
    type: 'fldBc9YIDhjmu58f3',
    status: 'fldTXGYOoXcUApaI2',
    proposal: 'fldgl9Ny2jnu8T0Da',
    verdict: 'fld835yJytaSRAuvB',
    reasons: 'fldvEp4bscGNzBcSJ',
    chips: 'fldw42wRz08vO5Xzq',
    targetTable: 'fld45SUjstUZROuXl',
    targetRecord: 'fldszXtLdUijgFG4l',
  }
  const proposal = {
    kind: 'change',
    table: 'tblvzbGL9q9dOO9Nc',
    record: rid('club'),
    page: '/map',
    changes: [
      {
        table: 'tblvzbGL9q9dOO9Nc',
        record: rid('club'),
        field: 'Logo',
        from: null,
        to: 'x.png',
      },
    ],
  }
  const original: Record<string, unknown> = {
    [FLD.title]: 'Bruin AI Safety: logo changed',
    [FLD.type]: 'Change',
    [FLD.status]: 'Pending',
    [FLD.proposal]: JSON.stringify(proposal),
    [FLD.verdict]: 'Dismiss',
    [FLD.reasons]: '– Recolored logo, same mark.',
    [FLD.chips]: 'Same mark, recolored',
    [FLD.targetTable]: 'tblvzbGL9q9dOO9Nc',
    [FLD.targetRecord]: rid('club'),
  }
  let row: Record<string, unknown>

  beforeEach(() => {
    row = { ...original }
    mocks.airtableRequest.mockReset()
    mocks.airtableRequest.mockImplementation(
      async (path: string, init?: RequestInit) => {
        if (!path.startsWith(`${QUEUE}/${ID}`)) {
          return new Response('not here', { status: 404 })
        }
        if (init?.method === 'PATCH') {
          const body = JSON.parse(String(init.body)) as {
            fields: Record<string, unknown>
          }
          for (const [k, v] of Object.entries(body.fields)) {
            if (v === null) delete row[k]
            else row[k] = v
          }
        }
        return new Response(
          JSON.stringify({
            id: ID,
            createdTime: '2026-10-12T00:00:00.000Z',
            fields: row,
          }),
          { status: 200 }
        )
      }
    )
  })

  const current = async () => {
    const i = await getQueueItem(ID)
    if (!i) throw new Error('row gone')
    return i
  }

  it('writes the new flag and puts back exactly what it replaced', async () => {
    await flagItem(await current(), {
      verdict: 'Unsure',
      reasons: ['The domain expired.', 'The logo cannot be checked.'],
      chips: ['The club renews the domain soon'],
      title: 'Bruin AI Safety: domain expired',
      changes: [{ field: 'Hide?', from: false, to: true }],
    })
    const flagged = await current()
    expect(flagged.verdict).toBe('Unsure')
    expect(flagged.reasons).toEqual([
      'The domain expired.',
      'The logo cannot be checked.',
    ])
    expect(row[FLD.reasons]).toBe(
      '– The domain expired.\n– The logo cannot be checked.'
    )
    expect(flagged.rejectChips).toEqual(['The club renews the domain soon'])
    expect(flagged.title).toBe('Bruin AI Safety: domain expired')
    expect(flagged.changes).toEqual([{ field: 'Hide?', from: false, to: true }])
    expect(JSON.parse(String(row[FLD.proposal])).changes[0]).toMatchObject({
      table: 'tblvzbGL9q9dOO9Nc',
      record: rid('club'),
    })
    expect(flagged.flagUndo).toBe(true)
    expect(flagged.flagWas).toBe('Dismiss')

    await unflagItem(flagged)
    expect(row).toEqual({
      ...original,
      [FLD.proposal]: JSON.stringify(proposal, null, 1),
    })
    expect((await current()).flagUndo).toBe(false)
    expect((await current()).flagWas).toBe(null)
  })

  it('leaves no History line for the owner’s own chat, as before', async () => {
    const flag = {
      verdict: 'Unsure' as const,
      reasons: ['The domain expired.'],
      chips: null,
      title: null,
      changes: null,
    }
    await flagItem(await current(), flag)
    expect((await current()).history ?? []).toEqual([])
    await unflagItem(await current())
    expect((await current()).history ?? []).toEqual([])
  })

  it('names whose chat changed the flag when it is a teammate’s', async () => {
    await flagItem(
      await current(),
      {
        verdict: 'Unsure',
        reasons: ['The domain expired.'],
        chips: null,
        title: null,
        changes: null,
      },
      'Rob Grayson'
    )
    const flagged = await current()
    expect(flagged.verdict).toBe('Unsure')
    expect(flagged.history).toEqual([
      { at: expect.any(String), by: 'Rob Grayson', did: 'flag' },
    ])
    // The same write: the flag and its line land together.
    const patches = mocks.airtableRequest.mock.calls.filter(
      ([, init]) => (init as RequestInit | undefined)?.method === 'PATCH'
    )
    expect(patches).toHaveLength(1)

    await unflagItem(flagged, 'Rob Grayson')
    const back = await current()
    expect(back.verdict).toBe('Dismiss')
    expect((back.history ?? []).map(e => [e.by, e.did])).toEqual([
      ['Rob Grayson', 'flag'],
      ['Rob Grayson', 'unflag'],
    ])
  })

  it('clears the reject buttons when Fable gave none, keeps the rest', async () => {
    await flagItem(await current(), {
      verdict: 'Fix',
      reasons: ['The new logo is theirs.'],
      chips: null,
      title: null,
      changes: null,
    })
    const flagged = await current()
    expect(flagged.rejectChips).toEqual([])
    expect(flagged.title).toBe('Bruin AI Safety: logo changed')
    expect(flagged.changes).toEqual([
      { field: 'Logo', from: null, to: 'x.png' },
    ])
    await unflagItem(flagged)
    expect(row[FLD.chips]).toBe('Same mark, recolored')
    expect(JSON.parse(String(row[FLD.proposal]))).toEqual(proposal)
  })

  it('keeps the saved flag out of a no-change proposal shown as fields', async () => {
    row[FLD.proposal] = JSON.stringify({ kind: 'change', page: '/map' })
    await flagItem(await current(), {
      verdict: 'Dismiss',
      reasons: ['Nothing to fix.'],
      chips: null,
      title: null,
      changes: null,
    })
    expect(Object.keys((await current()).fields ?? {})).not.toContain(
      'flag_before'
    )
  })

  it('refuses a decided item, and an undo with nothing to undo', async () => {
    await expect(unflagItem(await current())).rejects.toMatchObject({
      status: 409,
    })
    row[FLD.status] = 'Rejected'
    await expect(
      flagItem(await current(), {
        verdict: 'Fix',
        reasons: ['x'],
        chips: null,
        title: null,
        changes: null,
      })
    ).rejects.toMatchObject({ status: 409 })
  })
})

// Bringing a declined addition back (Bryce, 20 Oct 2026: AI Safety
// Essentials Fellowship, declined 13 Oct; the Mac had deleted its record
// a day later and marked the row Applied).
describe('savePublicWording', () => {
  const ID = rid('rule')
  const FLD = {
    title: 'fldeRsOE3DM3R2vbX',
    type: 'fldBc9YIDhjmu58f3',
    status: 'fldTXGYOoXcUApaI2',
    proposal: 'fldgl9Ny2jnu8T0Da',
    edits: 'fldzCgKQbopgcbrwq',
  }
  const FILE = '~/Comb/listing-policy.md'
  const ANCHOR = '- Funders that are closed for now stay on the page.'
  const WAS_SHOWN = '- A funder that has been inactive may be removed.'
  const MINE = '- A funder with no round for a year is removed.'
  const proposal = {
    kind: 'rule',
    file: '~/Broom/funding/sweep.py',
    title: 'A funder with no round for a year is hidden',
    summary: 'Hide funders with no round for a year.',
    wording: 'Hide it.',
    edits: [{ file: '~/Broom/review-rules.md', find: 'a', replace: 'b' }],
    policy: true,
    public: {
      edits: [{ file: FILE, find: ANCHOR, replace: `${ANCHOR}\n${WAS_SHOWN}` }],
      wording: WAS_SHOWN,
      was: null,
      diff: '--- a/Comb/listing-policy.md',
    },
  }
  let row: Record<string, unknown>
  let patches: number

  beforeEach(() => {
    patches = 0
    row = {
      [FLD.title]: 'Broom review: /funding: a funder with no round is hidden',
      [FLD.type]: 'Rule',
      [FLD.status]: 'Pending',
      [FLD.proposal]: JSON.stringify(proposal),
    }
    mocks.airtableRequest.mockReset()
    mocks.airtableRequest.mockImplementation(
      async (path: string, init?: RequestInit) => {
        if (!path.startsWith(`${QUEUE}/${ID}`)) {
          return new Response('not here', { status: 404 })
        }
        if (init?.method === 'PATCH') {
          patches++
          const body = JSON.parse(String(init.body)) as {
            fields: Record<string, unknown>
          }
          for (const [k, v] of Object.entries(body.fields)) {
            if (v === null) delete row[k]
            else row[k] = v
          }
        }
        return new Response(
          JSON.stringify({
            id: ID,
            createdTime: '2026-11-27T00:00:00.000Z',
            fields: row,
          }),
          { status: 200 }
        )
      }
    )
  })

  const current = async () => {
    const i = await getQueueItem(ID)
    if (!i) throw new Error('row gone')
    return i
  }

  it('puts his words on the rule, after the same anchor, and Apply takes them', async () => {
    const before = await current()
    expect(before.rulePublic?.text).toBe(WAS_SHOWN)
    await savePublicWording(before, MINE, WAS_SHOWN)
    const saved = JSON.parse(String(row[FLD.proposal])) as Record<
      string,
      unknown
    >
    expect(saved.public).toEqual({
      edits: [{ file: FILE, find: ANCHOR, replace: `${ANCHOR}\n${MINE}` }],
      wording: MINE,
      was: null,
    })
    // The rule itself, and the row's status, are as they were.
    expect(saved.edits).toEqual(proposal.edits)
    expect(saved.summary).toBe(proposal.summary)
    expect(row[FLD.status]).toBe('Pending')
    const after = await current()
    expect(after.rulePublic).toEqual({ wording: MINE, was: null, text: MINE })
    // The words the card now shows are the ones Apply checks against.
    await acceptItem(after, {}, null, [], { choice: 'apply', seen: MINE })
    expect(row[FLD.status]).toBe('Accepted')
    expect(JSON.parse(String(row[FLD.edits]))).toEqual({ '(public)': 'apply' })
  })

  it('refuses words that meet a newer wording on the row (412), writing nothing', async () => {
    await expect(
      savePublicWording(await current(), MINE, '- What an older page showed.')
    ).rejects.toMatchObject({ status: 412 })
    expect(patches).toBe(0)
  })

  it('refuses words the public page cannot take (422), writing nothing', async () => {
    await expect(
      savePublicWording(await current(), '- Use `code`.', WAS_SHOWN)
    ).rejects.toMatchObject({ status: 422 })
    expect(patches).toBe(0)
  })

  it('writes nothing when the words are the same', async () => {
    await savePublicWording(await current(), WAS_SHOWN, WAS_SHOWN)
    expect(patches).toBe(0)
  })

  it('leaves a decided rule alone (409)', async () => {
    row[FLD.status] = 'Accepted'
    await expect(
      savePublicWording(await current(), MINE, WAS_SHOWN)
    ).rejects.toMatchObject({ status: 409 })
    expect(patches).toBe(0)
  })
})

// Bryce, 9 Dec 2026: "Let's make the exact rules editable manually."
describe('saveRuleWording', () => {
  const ID = rid('typed')
  const FLD = {
    title: 'fldeRsOE3DM3R2vbX',
    type: 'fldBc9YIDhjmu58f3',
    status: 'fldTXGYOoXcUApaI2',
    proposal: 'fldgl9Ny2jnu8T0Da',
    forBryce: 'fldWFnmC0u06GNC6B',
  }
  const FILE = '~/Broom/review-rules.md'
  const ANCHOR = '## Grant size'
  const WAS_SHOWN = '- Min and max are the page’s exact amounts.'
  const MINE = '- Min and max are the card’s rounded figures.'
  const proposal = {
    kind: 'rule',
    file: FILE,
    title: 'Grant min and max are the card’s rounded figures',
    summary: 'Use the figures the card shows.',
    applies_to: 'Fable Review of Broom’s flags (Broom/review-rules.md)',
    wording: WAS_SHOWN,
    was: null,
    diff: '--- a/Broom/review-rules.md',
    edits: [{ file: FILE, find: ANCHOR, replace: `${ANCHOR}\n${WAS_SHOWN}` }],
    replay: { for: 'rule:x', checked: 42, pool: 'p', results: [] },
  }
  const WHO = { by: 'Bryce Robertson', checkFirst: false }
  let row: Record<string, unknown>
  let patches: number

  beforeEach(() => {
    patches = 0
    row = {
      [FLD.title]: 'Broom review: Grant min and max are the card’s figures',
      [FLD.type]: 'Rule',
      [FLD.status]: 'Pending',
      [FLD.proposal]: JSON.stringify(proposal),
    }
    mocks.airtableRequest.mockReset()
    mocks.airtableRequest.mockImplementation(
      async (path: string, init?: RequestInit) => {
        if (!path.startsWith(`${QUEUE}/${ID}`)) {
          return new Response('not here', { status: 404 })
        }
        if (init?.method === 'PATCH') {
          patches++
          const body = JSON.parse(String(init.body)) as {
            fields: Record<string, unknown>
          }
          for (const [k, v] of Object.entries(body.fields)) {
            if (v === null) delete row[k]
            else row[k] = v
          }
        }
        return new Response(
          JSON.stringify({
            id: ID,
            createdTime: '2026-12-09T00:00:00.000Z',
            fields: row,
          }),
          { status: 200 }
        )
      }
    )
  })

  const current = async () => {
    const i = await getQueueItem(ID)
    if (!i) throw new Error('row gone')
    return i
  }

  it('puts his words in the edit, after the same anchor, and the card shows them', async () => {
    const before = await current()
    expect(before.ruleEdits?.[0].replace).toBe(`${ANCHOR}\n${WAS_SHOWN}`)
    await saveRuleWording(before, 0, MINE, WAS_SHOWN, WHO)
    const saved = JSON.parse(String(row[FLD.proposal])) as Record<
      string,
      unknown
    >
    expect(saved.edits).toEqual([
      { file: FILE, find: ANCHOR, replace: `${ANCHOR}\n${MINE}` },
    ])
    expect(saved.hand_edit).toEqual({
      at: expect.any(String),
      by: 'Bryce Robertson',
    })
    // The test was of the old words: the Mac tests the new ones.
    expect(saved).not.toHaveProperty('replay')
    expect(row[FLD.status]).toBe('Pending')
    const after = await current()
    expect(after.ruleWording).toBe(MINE)
    expect(after.ruleTest).toBeNull()
    expect(after.ruleHand).toEqual({
      at: expect.any(String),
      by: 'Bryce Robertson',
    })
    // What Apply is made on is the new edits.
    expect(after.shown).not.toBe(before.shown)
  })

  it('refuses words that meet a newer wording on the row (412), writing nothing', async () => {
    await expect(
      saveRuleWording(
        await current(),
        0,
        MINE,
        '- What an older page showed.',
        WHO
      )
    ).rejects.toMatchObject({ status: 412 })
    expect(patches).toBe(0)
  })

  it('refuses words that can’t go in (422), writing nothing', async () => {
    await expect(
      saveRuleWording(await current(), 0, '   ', WAS_SHOWN, WHO)
    ).rejects.toMatchObject({ status: 422 })
    expect(patches).toBe(0)
  })

  it('writes nothing when the words are the same', async () => {
    await saveRuleWording(await current(), 0, WAS_SHOWN, WAS_SHOWN, WHO)
    expect(patches).toBe(0)
  })

  it('leaves a decided rule alone (409)', async () => {
    row[FLD.status] = 'Accepted'
    await expect(
      saveRuleWording(await current(), 0, MINE, WAS_SHOWN, WHO)
    ).rejects.toMatchObject({ status: 409 })
    expect(patches).toBe(0)
  })

  it('is closed to someone who only suggests while a suggestion waits on it', async () => {
    row[FLD.forBryce] = JSON.stringify({
      kind: 'suggest',
      by: 'Rob Grayson',
      at: '2026-12-09T09:00:00.000Z',
      did: 'accept',
      print: {
        verdict: 'a',
        changes: 'b',
        target: 'c',
        edits: 'd',
        reply: 'e',
      },
    })
    await expect(
      saveRuleWording(await current(), 0, MINE, WAS_SHOWN, {
        by: 'Rob Grayson',
        checkFirst: true,
      })
    ).rejects.toMatchObject({ status: 409 })
    expect(patches).toBe(0)
    // Someone with full edit can still put the words right before deciding.
    await saveRuleWording(await current(), 0, MINE, WAS_SHOWN, WHO)
    expect(patches).toBe(1)
  })
})

describe('reopenItem', () => {
  const ID = rid('fellowship')
  const FLD = {
    title: 'fldeRsOE3DM3R2vbX',
    type: 'fldBc9YIDhjmu58f3',
    source: 'flddKkVy62MAZ8M0J',
    status: 'fldTXGYOoXcUApaI2',
    proposal: 'fldgl9Ny2jnu8T0Da',
    targetTable: 'fld45SUjstUZROuXl',
    targetRecord: 'fldszXtLdUijgFG4l',
    rejectReason: 'fldYa0cnc5rQxAfAa',
    rejectReply: 'fldUQqwJn7btv6EBP',
    decidedAt: 'fldtt7z4lYvAR5t94',
    appliedAt: 'fldML8YnyaDYaAmTb',
    error: 'fldrJcvFN3FCcyQPn',
  }
  const TRAINING = 'tbli1YSCpIuNY2DvL'
  const proposal = {
    kind: 'add',
    table: TRAINING,
    record: rid('gone'),
    page: '/training',
    name: 'AI Safety Essentials Fellowship',
    fields: { Name: 'AI Safety Essentials Fellowship' },
    reply: { to: 'a@b.org', thread: '1a134783d32333a4' },
  }
  const deleted: Record<string, unknown> = {
    [FLD.title]: 'AI Safety Essentials Fellowship',
    [FLD.type]: 'Add',
    [FLD.source]: 'Form',
    [FLD.status]: 'Applied',
    [FLD.proposal]: JSON.stringify(proposal),
    [FLD.targetTable]: TRAINING,
    [FLD.targetRecord]: rid('gone'),
    [FLD.rejectReason]: 'Expressions of interest only',
    [FLD.decidedAt]: '2026-10-13T09:46:27.169Z',
    [FLD.appliedAt]: '2026-10-14T09:50:16.000Z',
  }
  let row: Record<string, unknown>

  beforeEach(() => {
    row = { ...deleted }
    mocks.airtableRequest.mockReset()
    mocks.airtableRequest.mockImplementation(
      async (path: string, init?: RequestInit) => {
        if (!path.startsWith(`${QUEUE}/${ID}`)) {
          return new Response('gone', { status: 403 })
        }
        if (init?.method === 'PATCH') {
          const body = JSON.parse(String(init.body)) as {
            fields: Record<string, unknown>
          }
          for (const [k, v] of Object.entries(body.fields)) {
            if (v === null) delete row[k]
            else row[k] = v
          }
        }
        return new Response(
          JSON.stringify({
            id: ID,
            createdTime: '2026-10-13T08:54:00.000Z',
            fields: row,
          }),
          { status: 200 }
        )
      }
    )
  })

  const current = async () => {
    const i = await getQueueItem(ID)
    if (!i) throw new Error('row gone')
    return i
  }

  it('reads a deleted rejection as declined, not as a publish', async () => {
    const item = await current()
    expect(item.declined).toBe(true)
    expect(item.reopening).toBeNull()
  })

  it('marks the row for the Mac and leaves the decision standing', async () => {
    row[FLD.error] = 'Reopen failed: boom'
    await reopenItem(await current())
    expect(row[FLD.status]).toBe('Applied')
    expect(row[FLD.error]).toBeUndefined()
    const saved = JSON.parse(String(row[FLD.proposal]))
    expect(saved.reopen).toMatchObject({ by: 'page' })
    expect(saved.reply).toEqual(proposal.reply)
    const item = await current()
    expect(item.reopening).toMatchObject({ by: 'page', error: null })
    // On its way: a second press is refused.
    await expect(reopenItem(item)).rejects.toMatchObject({ status: 409 })
  })

  it('refuses a publish, a change and an open item', async () => {
    row[FLD.rejectReason] = undefined
    row[FLD.appliedAt] = row[FLD.decidedAt]
    await expect(reopenItem(await current())).rejects.toMatchObject({
      status: 409,
    })
    row[FLD.type] = 'Change'
    await expect(reopenItem(await current())).rejects.toMatchObject({
      status: 400,
    })
  })

  it('tells Undo to leave it to Reopen once the record is gone', async () => {
    await expect(undoItem(await current())).rejects.toMatchObject({
      status: 409,
      detail: expect.stringContaining('Reopen brings it back'),
    })
  })

  it('undoes a publish made after a Reject that was undone (The Gentle Romance)', async () => {
    // Rejected at 09:13 (the Mac saved its decline), undone, published at
    // 09:18. Undo leaves the reject block on the proposal, and it used to
    // make the publish read as "declined, record deleted": Undo refused.
    const EVENT = rid('romance')
    row = {
      ...deleted,
      [FLD.proposal]: JSON.stringify({
        ...proposal,
        record: EVENT,
        reply: {
          ...proposal.reply,
          reject: {
            since: '2026-11-12T09:13:41.246Z',
            text: 'Thanks for submitting this.',
            draft: 'r1',
          },
        },
      }),
      [FLD.targetRecord]: EVENT,
      [FLD.decidedAt]: '2026-11-12T09:18:26.163Z',
      [FLD.appliedAt]: '2026-11-12T09:18:26.163Z',
    }
    delete row[FLD.rejectReason]
    const listing: unknown[] = []
    const queueRow = mocks.airtableRequest.getMockImplementation()
    mocks.airtableRequest.mockImplementation(
      async (path: string, init?: RequestInit) => {
        if (path === `${TRAINING}/${EVENT}` && init?.method === 'PATCH') {
          listing.push(JSON.parse(String(init.body)).fields)
          return new Response('{}', { status: 200 })
        }
        return queueRow?.(path, init)
      }
    )
    const item = await current()
    expect(item.declined).toBe(false)
    await expect(reopenItem(item)).rejects.toMatchObject({ status: 409 })
    await undoItem(item)
    expect(listing).toEqual([{ 'Publish?': false }])
    expect(row[FLD.status]).toBe('Pending')
    expect(row[FLD.decidedAt]).toBeUndefined()
  })

  it('saves no second decline after a reopen with no reply from them', async () => {
    row[FLD.status] = 'Pending'
    delete row[FLD.decidedAt]
    delete row[FLD.appliedAt]
    delete row[FLD.rejectReason]
    row[FLD.proposal] = JSON.stringify({
      ...proposal,
      reply: {
        ...proposal.reply,
        declined: { date: '13 October 2026', text: 'Thanks for submitting…' },
      },
    })
    const item = await current()
    expect(item.declinedBefore?.date).toBe('13 October 2026')
    await rejectItem(item, 'Still EOI only', 'Thanks again, but…')
    expect(row[FLD.status]).toBe('Rejected')
    expect(row[FLD.rejectReply]).toBeUndefined()
  })
})

// The cross on a proposed row (Bryce, 15 Oct 2026: "I want to be able to
// delete a suggested field change"): the field stays as the listing has it,
// through saves, Apply and Undo.
describe('proposed fields left out', () => {
  const ID = rid('fellow')
  const LISTING = `${EVENTS}/${rid('event')}`
  const FLD = {
    type: 'fldBc9YIDhjmu58f3',
    proposal: 'fldgl9Ny2jnu8T0Da',
    edits: 'fldzCgKQbopgcbrwq',
    targetTable: 'fld45SUjstUZROuXl',
    targetRecord: 'fldszXtLdUijgFG4l',
  }
  let row: Record<string, unknown>
  let writes: { path: string; fields: Record<string, unknown> }[]

  beforeEach(() => {
    row = {
      [FLD.type]: 'Change',
      [STATUS]: 'Pending',
      [FLD.proposal]: JSON.stringify({
        kind: 'change',
        table: EVENTS,
        record: rid('event'),
        page: '/events',
        changes: [
          { field: 'Deadline', from: '2026-10-17', to: '2026-10-21' },
          { field: 'Stipend', from: null, to: 'Stipend included' },
        ],
      }),
      [FLD.targetTable]: EVENTS,
      [FLD.targetRecord]: rid('event'),
    }
    writes = []
    process.env.AIRTABLE_TOKEN = 'test-token'
    process.env.AIRTABLE_BASE_ID = 'appTest'
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({
          tables: [
            {
              id: EVENTS,
              fields: [
                { id: 'fldDeadline', name: 'Deadline', type: 'date' },
                { id: 'fldStipend', name: 'Stipend', type: 'singleLineText' },
              ],
            },
          ],
        })
      )
    )
    mocks.airtableRequest.mockReset()
    mocks.airtableRequest.mockImplementation(
      async (path: string, init?: RequestInit) => {
        if (init?.method === 'PATCH') {
          const { fields } = JSON.parse(String(init.body)) as {
            fields: Record<string, unknown>
          }
          if (!path.startsWith(`${QUEUE}/${ID}`)) {
            writes.push({ path, fields })
          } else {
            for (const [k, v] of Object.entries(fields)) {
              if (v === null) delete row[k]
              else row[k] = v
            }
          }
        }
        return Response.json({
          id: ID,
          createdTime: '2026-10-15T00:00:00.000Z',
          fields: row,
        })
      }
    )
  })

  const current = async () => {
    const i = await getQueueItem(ID)
    if (!i) throw new Error('row gone')
    return i
  }
  const saved = () => JSON.parse(String(row[FLD.edits])) as unknown

  it('is saved with the edits, kept by a save that does not touch it, and put back', async () => {
    await saveEdits(
      await current(),
      { Deadline: '2026-10-22', [LEFT_OUT_KEY]: ['Stipend'] },
      undefined,
      ['Deadline', LEFT_OUT_KEY]
    )
    const item = await current()
    expect(item.edits).toEqual({ Deadline: '2026-10-22' })
    expect(item.leftOut).toEqual(['Stipend'])

    await saveEdits(item, { Deadline: '2026-10-23' }, undefined, ['Deadline'])
    expect(saved()).toEqual({
      Deadline: '2026-10-23',
      [LEFT_OUT_KEY]: ['Stipend'],
    })

    await saveEdits(await current(), { Deadline: '2026-10-23' }, undefined, [
      LEFT_OUT_KEY,
    ])
    expect(saved()).toEqual({ Deadline: '2026-10-23' })
    expect((await current()).leftOut).toBeNull()
  })

  it('is not written by Apply, and Undo leaves it alone', async () => {
    await acceptItem(await current(), { [LEFT_OUT_KEY]: ['Stipend'] })
    expect(writes).toEqual([
      { path: LISTING, fields: { Deadline: '2026-10-21' } },
    ])
    const applied = await current()
    expect(applied.status).toBe('Applied')
    expect(applied.leftOut).toEqual(['Stipend'])

    writes = []
    await undoItem(applied)
    expect(writes).toEqual([
      { path: LISTING, fields: { Deadline: '2026-10-17' } },
    ])
    const reopened = await current()
    expect(reopened.status).toBe('Pending')
    expect(reopened.leftOut).toEqual(['Stipend'])
  })

  it('wins over an edit to the same field, and forgets a field not proposed', async () => {
    await acceptItem(await current(), {
      Stipend: 'No stipend',
      [LEFT_OUT_KEY]: ['Stipend', 'Logo'],
    })
    expect(writes).toEqual([
      { path: LISTING, fields: { Deadline: '2026-10-21' } },
    ])
    expect(saved()).toEqual({ [LEFT_OUT_KEY]: ['Stipend'] })
  })

  it('writes nothing to the listing when every proposed field is left out', async () => {
    await acceptItem(await current(), {
      [LEFT_OUT_KEY]: ['Deadline', 'Stipend'],
    })
    expect(writes).toEqual([])
    expect((await current()).status).toBe('Applied')
  })

  it('stays in the draft when Undo clears what Fable kept', async () => {
    await acceptItem(await current(), { [LEFT_OUT_KEY]: ['Stipend'] }, null, [
      'Deadline',
    ])
    expect(writes).toEqual([])
    expect(saved()).toEqual({
      '(kept by Fable)': ['Deadline'],
      [LEFT_OUT_KEY]: ['Stipend'],
    })
    await undoItem(await current())
    expect(writes).toEqual([])
    expect(saved()).toEqual({ [LEFT_OUT_KEY]: ['Stipend'] })
  })

  it('is never written as a field beyond the proposal', async () => {
    expect(
      extraEdits(
        await current(),
        { [LEFT_OUT_KEY]: ['Stipend'], Host: 'Rob Miles' },
        []
      )
    ).toEqual({ Host: 'Rob Miles' })
  })
})

// The Funding table's "Accepting applications?" column was retired on 28
// October 2026, with Application status and Deadline in its place. Queue
// rows written before then still propose it, and Airtable refuses a whole
// write that names a column it no longer has – so Apply leaves it out and
// writes the rest, and says so; while the column is there it is written as
// before.
describe('a proposed field whose column was deleted', () => {
  const ID = rid('oldrow')
  const LISTING = `${FUNDING}/${rid('fund')}`
  const OLD = 'Accepting applications?'
  const FLD = {
    type: 'fldBc9YIDhjmu58f3',
    proposal: 'fldgl9Ny2jnu8T0Da',
    edits: 'fldzCgKQbopgcbrwq',
    targetTable: 'fld45SUjstUZROuXl',
    targetRecord: 'fldszXtLdUijgFG4l',
  }
  const NEW_COLUMNS = [
    { id: 'fldsFpgVduYnNuYkN', name: 'Name', type: 'singleLineText' },
    {
      id: 'fldD8GVcdVy4Vonaa',
      name: 'Application status',
      type: 'singleSelect',
    },
    { id: 'fldv6IKA9WMDJNTbT', name: 'Deadline', type: 'date' },
  ]
  const OLD_COLUMN = {
    id: 'fld398tQjtRGz0Pk1',
    name: OLD,
    type: 'singleLineText',
  }
  let columns: typeof NEW_COLUMNS
  let row: Record<string, unknown>
  let writes: { path: string; fields: Record<string, unknown> }[]

  beforeEach(() => {
    columns = NEW_COLUMNS
    row = {
      [FLD.type]: 'Change',
      [STATUS]: 'Pending',
      [FLD.proposal]: JSON.stringify({
        kind: 'change',
        table: FUNDING,
        record: rid('fund'),
        page: '/funding',
        changes: [
          {
            field: OLD,
            from: 'Applications on a rolling basis',
            to: 'Not accepting applications',
          },
          {
            field: 'Application status',
            from: 'Applications open',
            to: 'Not currently accepting applications',
          },
        ],
      }),
      [FLD.targetTable]: FUNDING,
      [FLD.targetRecord]: rid('fund'),
    }
    writes = []
    process.env.AIRTABLE_TOKEN = 'test-token'
    process.env.AIRTABLE_BASE_ID = 'appTest'
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({ tables: [{ id: FUNDING, fields: columns }] })
      )
    )
    mocks.airtableRequest.mockReset()
    mocks.airtableRequest.mockImplementation(
      async (path: string, init?: RequestInit) => {
        if (init?.method === 'PATCH') {
          const { fields } = JSON.parse(String(init.body)) as {
            fields: Record<string, unknown>
          }
          if (path.startsWith(`${QUEUE}/${ID}`)) {
            for (const [k, v] of Object.entries(fields)) {
              if (v === null) delete row[k]
              else row[k] = v
            }
            return new Response('{}', { status: 200 })
          }
          // Airtable itself: a field it does not have fails the whole write.
          const unknown = Object.keys(fields).find(
            k =>
              !['Publish?', 'Hide?'].includes(k) &&
              !columns.some(c => c.name === k)
          )
          if (unknown) {
            return Response.json(
              {
                error: {
                  type: 'UNKNOWN_FIELD_NAME',
                  message: `Unknown field name: "${unknown}"`,
                },
              },
              { status: 422 }
            )
          }
          writes.push({ path, fields })
          return new Response('{}', { status: 200 })
        }
        if (path.startsWith(`${QUEUE}/${ID}`)) {
          return Response.json({
            id: ID,
            createdTime: '2026-10-20T00:00:00.000Z',
            fields: row,
          })
        }
        // the listing as it is now
        return Response.json({
          id: rid('fund'),
          fields: { Name: 'A fund', 'Application status': 'Applications open' },
        })
      }
    )
  })

  const current = async () => {
    const i = await getQueueItem(ID)
    if (!i) throw new Error('row gone')
    return i
  }
  const saved = () => JSON.parse(String(row[FLD.edits])) as unknown

  it('is written as before while the column is still in Airtable', async () => {
    columns = [...NEW_COLUMNS, OLD_COLUMN]
    expect(await acceptItem(await current(), {})).toEqual([])
    expect(writes).toEqual([
      {
        path: LISTING,
        fields: {
          [OLD]: 'Not accepting applications',
          'Application status': 'Not currently accepting applications',
        },
      },
    ])
    const applied = await current()
    expect(applied.status).toBe('Applied')
    expect(applied.gone).toBeNull()
  })

  it('is left out once the column is gone, and the rest still land', async () => {
    expect(await acceptItem(await current(), {})).toEqual([OLD])
    expect(writes).toEqual([
      {
        path: LISTING,
        fields: {
          'Application status': 'Not currently accepting applications',
        },
      },
    ])
    const applied = await current()
    expect(applied.status).toBe('Applied')
    expect(applied.error).toBeNull()
    expect(applied.gone).toEqual([OLD])
    // The list rides on the row's saved edits, never as an edit itself.
    expect(saved()).toEqual({ [GONE_KEY]: [OLD] })
    expect(applied.edits).toEqual({})
  })

  it('counts a column deleted since the schema was last read', async () => {
    columns = [...NEW_COLUMNS, OLD_COLUMN]
    await acceptItem(await current(), {})
    expect(Object.keys(writes[0].fields)).toContain(OLD)
    row[STATUS] = 'Pending'
    delete row[FLD.edits]
    writes = []
    columns = NEW_COLUMNS
    expect(await acceptItem(await current(), {})).toEqual([OLD])
    expect(writes[0].fields).toEqual({
      'Application status': 'Not currently accepting applications',
    })
  })

  it('leaves out an edit to it too, and marks the change done when nothing else is proposed', async () => {
    row[FLD.proposal] = JSON.stringify({
      kind: 'change',
      table: FUNDING,
      record: rid('fund'),
      page: '/funding',
      changes: [
        { field: OLD, from: null, to: 'Applications on a rolling basis' },
      ],
    })
    await acceptItem(await current(), { [OLD]: 'Not accepting applications' })
    expect(writes).toEqual([])
    const applied = await current()
    expect(applied.status).toBe('Applied')
    expect(saved()).toEqual({ [GONE_KEY]: [OLD] })
  })

  it('leaves it out of an addition’s edits, and still publishes', async () => {
    row[FLD.type] = 'Add'
    row[FLD.proposal] = JSON.stringify({
      kind: 'add',
      table: FUNDING,
      record: rid('fund'),
      page: '/funding',
      fields: { Name: 'A fund' },
    })
    await acceptItem(await current(), {
      [OLD]: 'Applications on a rolling basis',
      'Application status': 'Applications open',
    })
    expect(writes).toEqual([
      {
        path: LISTING,
        fields: { 'Application status': 'Applications open', 'Publish?': true },
      },
    ])
    expect(saved()).toEqual({
      'Application status': 'Applications open',
      [GONE_KEY]: [OLD],
    })
  })

  it('leaves the Advisors table’s old Focus out of an addition, and still publishes', async () => {
    const ADVISORS = 'tblf3KKYnmgcjVGhD'
    columns = [
      { id: 'fldNameAdvisor001', name: 'Name', type: 'singleLineText' },
      {
        id: 'fldKAVyL9lBOFy8Ht',
        name: 'Focus areas',
        type: 'multipleSelects',
      },
    ]
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({ tables: [{ id: ADVISORS, fields: columns }] })
      )
    )
    row[FLD.type] = 'Add'
    row[FLD.targetTable] = ADVISORS
    row[FLD.targetRecord] = rid('adv')
    row[FLD.proposal] = JSON.stringify({
      kind: 'add',
      table: ADVISORS,
      record: rid('adv'),
      page: '/advisors',
      fields: { Name: 'An advisor' },
    })
    expect(
      await acceptItem(await current(), {
        Focus: ['Other'],
        'Focus areas': ['Well-being'],
      })
    ).toEqual(['Focus'])
    expect(writes).toEqual([
      {
        path: `${ADVISORS}/${rid('adv')}`,
        fields: { 'Focus areas': ['Well-being'], 'Publish?': true },
      },
    ])
    expect((await current()).status).toBe('Applied')
    expect(saved()).toEqual({
      'Focus areas': ['Well-being'],
      [GONE_KEY]: ['Focus'],
    })
  })

  it('on Undo, puts the other fields back and clears the note', async () => {
    await acceptItem(await current(), {})
    writes = []
    await undoItem(await current())
    expect(writes).toEqual([
      { path: LISTING, fields: { 'Application status': 'Applications open' } },
    ])
    const reopened = await current()
    expect(reopened.status).toBe('Pending')
    expect(reopened.gone).toBeNull()
    expect(row[FLD.edits]).toBeUndefined()
  })

  it('on Undo of one applied before the deletion, still puts the rest back', async () => {
    columns = [...NEW_COLUMNS, OLD_COLUMN]
    await acceptItem(await current(), {})
    columns = NEW_COLUMNS
    writes = []
    await undoItem(await current())
    expect(writes).toEqual([
      { path: LISTING, fields: { 'Application status': 'Applications open' } },
    ])
    expect((await current()).status).toBe('Pending')
  })

  it('refuses a fix to it after the decision, in plain words, writing nothing', async () => {
    await acceptItem(await current(), {})
    writes = []
    await expect(
      fixItem(await current(), { [OLD]: 'Applications on a rolling basis' })
    ).rejects.toThrow(
      'Accepting applications? was left out: that column is no longer in Airtable. Use Application status and Deadline instead. Nothing was saved.'
    )
    expect(writes).toEqual([])
    expect(saved()).toEqual({ [GONE_KEY]: [OLD] })
  })

  it('is never written as a field beyond the proposal', async () => {
    expect(
      extraEdits(await current(), { [GONE_KEY]: [OLD], Name: 'New name' }, [])
    ).toEqual({ Name: 'New name' })
  })
})

// A card that reads a formula built from an edited field (/map's Category
// (text), /communities' Platform wrangled) shows the edit, not Airtable's
// old answer (28 Oct 2026: a Category edit left the /map card unchanged).
describe('card preview with a formula built from an edited field', () => {
  const MAP = 'tblvzbGL9q9dOO9Nc'
  const CATEGORY = 'fldhofDtTtJqWXLuf'
  const CATEGORY_TEXT = 'fldddK6whfSl9DWNd'

  beforeEach(() => {
    process.env.AIRTABLE_TOKEN = 'test-token'
    process.env.AIRTABLE_BASE_ID = 'appTest'
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({
          tables: [
            {
              id: MAP,
              primaryFieldId: 'fldqYJa5li27kVOUW',
              fields: [
                { id: CATEGORY, name: 'Category', type: 'multipleSelects' },
                {
                  id: CATEGORY_TEXT,
                  name: 'Category (text)',
                  type: 'formula',
                  options: { referencedFieldIds: [CATEGORY] },
                },
              ],
            },
          ],
        })
      )
    )
    mocks.airtableRequest.mockReset()
    mocks.airtableRequest.mockImplementation(async () =>
      Response.json({
        id: rid('m1'),
        createdTime: '2026-10-20T00:00:00.000Z',
        fields: {
          fldPEouzOZbCIZr7p: 'Alignment Journal',
          fldUZfd5kQQP0DoOS: 'Publishes analyses of AI systems.',
          [CATEGORY]: ['Research support', 'Resource'],
          [CATEGORY_TEXT]: 'Research support, Resource',
        },
      })
    )
  })

  it('shows the edited Category', async () => {
    const preview = await getPreviewListing(MAP, rid('m1'), {
      Category: ['Resource'],
    })
    expect(preview?.listing).toMatchObject({ category: 'Resource' })
  })

  it('keeps the formula when nothing it is built from was edited', async () => {
    const preview = await getPreviewListing(MAP, rid('m1'), {})
    expect(preview?.listing).toMatchObject({
      category: 'Research support, Resource',
    })
  })
})

// A correction the Mac could not place has no listing; Accept only marks it
// done, and Undo used to refuse it (Bryce, 14 Nov 2026: LIaiSE Context
// Weekend, "Undo failed · This item has no valid target record").
describe('Undo on a change with no listing', () => {
  const patches: { path: string; fields: Record<string, unknown> }[] = []
  beforeEach(() => {
    patches.length = 0
    mocks.airtableRequest.mockReset()
    mocks.airtableRequest.mockImplementation(
      async (path: string, init?: RequestInit) => {
        if (init?.method === 'PATCH') {
          patches.push({
            path,
            fields: JSON.parse(String(init.body)).fields,
          })
        }
        return new Response('{}', { status: 200 })
      }
    )
  })

  const applied = (over: Partial<QueueItem> = {}) =>
    item({
      type: 'Change',
      status: 'Applied',
      page: '/training',
      targetTable: null,
      targetRecord: null,
      decidedAt: '2026-11-14T12:44:47.856Z',
      appliedAt: '2026-11-14T12:44:47.856Z',
      ...over,
    })

  it('reopens the row and writes to no listing', async () => {
    expect(await undoItem(applied())).toEqual([])
    expect(patches).toEqual([
      {
        path: `${QUEUE}/${rid('q1')}`,
        fields: expect.objectContaining({
          [STATUS]: 'Pending',
          [ERROR]: null,
        }),
      },
    ])
  })

  it('still refuses a change whose listing is half there', async () => {
    await expect(
      undoItem(applied({ targetTable: 'tbli1YSCpIuNY2DvL' }))
    ).rejects.toMatchObject({ status: 400 })
    expect(patches).toEqual([])
  })
})

// Delete (Bryce, 6 Nov 2026: "Need a delete button"): a silent discard,
// as if the suggestion had been deleted in Airtable by hand.
describe('deleteItem', () => {
  const ID = rid('gone')
  const REC = rid('suggested')
  const BROOM = 'tblntD3WITPEgjHRK'
  const FLD = {
    type: 'fldBc9YIDhjmu58f3',
    targetTable: 'fld45SUjstUZROuXl',
    targetRecord: 'fldszXtLdUijgFG4l',
    issueRow: 'fld5zaEwhergaWYbF',
    decidedAt: 'fldtt7z4lYvAR5t94',
  }
  let row: Record<string, unknown>
  let record: Record<string, unknown> | null
  let calls: string[]

  beforeEach(() => {
    row = {
      [FLD.type]: 'Add',
      [STATUS]: 'Pending',
      [FLD.targetTable]: EVENTS,
      [FLD.targetRecord]: REC,
    }
    record = { Name: 'A suggestion', 'Publish?': false }
    calls = []
    mocks.airtableRequest.mockReset()
    mocks.airtableRequest.mockImplementation(
      async (path: string, init?: RequestInit) => {
        const method = init?.method ?? 'GET'
        calls.push(`${method} ${path.split('?')[0]}`)
        if (path.startsWith(`${QUEUE}/${ID}`)) {
          if (method === 'PATCH') {
            const { fields } = JSON.parse(String(init?.body)) as {
              fields: Record<string, unknown>
            }
            for (const [k, v] of Object.entries(fields)) {
              if (v === null) delete row[k]
              else row[k] = v
            }
          }
          return Response.json({
            id: ID,
            createdTime: '2026-11-06T00:00:00.000Z',
            fields: row,
          })
        }
        if (path.startsWith(`${EVENTS}/${REC}`)) {
          if (method === 'DELETE') {
            record = null
            return Response.json({ id: REC, deleted: true })
          }
          return record
            ? Response.json({ id: REC, fields: record })
            : Response.json({ error: 'NOT_FOUND' }, { status: 404 })
        }
        if (path.startsWith(`${BROOM}/`)) {
          return Response.json({ deleted: true })
        }
        throw new Error(`unexpected ${method} ${path}`)
      }
    )
  })

  const current = async () => {
    const i = await getQueueItem(ID)
    if (!i) throw new Error('row gone')
    return i
  }

  it("deletes an addition's unpublished record and closes the row, undecided", async () => {
    await deleteItem(await current())
    expect(record).toBeNull()
    expect(row[STATUS]).toBe('Closed')
    expect(row[ERROR]).toBe(DELETED_NOTE)
    // Not a decision: no Decided at, so neither Done today nor Earlier.
    expect(row[FLD.decidedAt]).toBeUndefined()
  })

  it('never deletes a live listing', async () => {
    record = { Name: 'A suggestion', 'Publish?': true }
    await expect(deleteItem(await current())).rejects.toMatchObject({
      status: 409,
    })
    expect(record).not.toBeNull()
    expect(row[STATUS]).toBe('Pending')
    expect(calls.some(c => c.startsWith('DELETE'))).toBe(false)
  })

  it('keeps a record hidden in Airtable, and closes a row whose record is gone', async () => {
    record = { Name: 'A suggestion', 'Hide?': true }
    await deleteItem(await current())
    expect(record).not.toBeNull()
    expect(row[STATUS]).toBe('Closed')

    row[STATUS] = 'Pending'
    record = null
    await deleteItem(await current())
    expect(row[STATUS]).toBe('Closed')
    expect(row[ERROR]).toBe(DELETED_NOTE)
  })

  it("leaves a change's listing alone and clears its Broom flag", async () => {
    row[FLD.type] = 'Change'
    row[FLD.issueRow] = rid('issue')
    await deleteItem(await current())
    expect(record).not.toBeNull()
    expect(calls).toContain(`DELETE ${BROOM}/${rid('issue')}`)
    expect(calls.some(c => c.startsWith(`DELETE ${EVENTS}`))).toBe(false)
    expect(row[STATUS]).toBe('Closed')
  })

  it('refuses an item already decided', async () => {
    row[STATUS] = 'Rejected'
    await expect(deleteItem(await current())).rejects.toMatchObject({
      status: 409,
    })
    expect(record).not.toBeNull()
  })
})

// A record id from the search box, looked up as a listing (16 Nov 2026).
// Airtable answers a read by record id from whichever table holds the
// record, so the fields' ids are what say which table that is.
describe('a listing found by its record id', () => {
  const TRAINING = 'tbli1YSCpIuNY2DvL'
  const RECURRING = 'tblEEIbj6dW5oS4cX'
  const T = {
    name: 'fldListingName001',
    description: 'fldListingDesc001',
    logo: 'fldListingLogo001',
    publish: 'fldListingPubl001',
    hide: 'fldListingHide001',
  }
  const R = { name: 'fldRecurName00001', publish: 'fldRecurPubl00001' }
  const Q = { title: 'fldQueueTitle0001' }
  const tables = [
    {
      id: TRAINING,
      primaryFieldId: T.name,
      fields: [
        { id: T.name, name: 'Name', type: 'singleLineText' },
        { id: T.description, name: 'Description', type: 'multilineText' },
        { id: T.logo, name: 'Logo', type: 'multipleAttachments' },
        { id: T.publish, name: 'Publish?', type: 'checkbox' },
        { id: T.hide, name: 'Hide?', type: 'checkbox' },
      ],
    },
    {
      id: RECURRING,
      primaryFieldId: R.name,
      fields: [
        { id: R.name, name: 'Program', type: 'singleLineText' },
        { id: R.publish, name: 'Publish?', type: 'checkbox' },
      ],
    },
    {
      id: QUEUE,
      primaryFieldId: Q.title,
      fields: [{ id: Q.title, name: 'Title', type: 'singleLineText' }],
    },
  ]
  /** Each record's fields by field id, and the table it sits in. */
  let records: Record<
    string,
    { table: string; fields: Record<string, unknown> }
  >
  /** True: a read answers from any table, as Airtable does. */
  let crossTables: boolean
  let asked: string[]

  beforeEach(() => {
    process.env.AIRTABLE_TOKEN = 'test-token'
    process.env.AIRTABLE_BASE_ID = 'appTest'
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ tables }))
    )
    records = {}
    crossTables = true
    asked = []
    mocks.airtableRequest.mockReset()
    mocks.airtableRequest.mockImplementation(async (path: string) => {
      const [table, rest] = path.split('/')
      const id = rest.split('?')[0]
      asked.push(table)
      const rec = records[id]
      if (!rec || (!crossTables && rec.table !== table)) {
        return Response.json({ error: 'NOT_FOUND' }, { status: 404 })
      }
      return Response.json({ id, fields: rec.fields })
    })
  })

  // First, while no read has been seen to cross tables.
  it('goes from table to table should Airtable check the table asked', async () => {
    crossTables = false
    records[rid('round')] = {
      table: TRAINING,
      fields: { [T.name]: ' Evaluation course ', [T.publish]: true },
    }
    const found = await findListing(rid('round'))
    expect(found).toMatchObject({ table: TRAINING, name: 'Evaluation course' })
    expect(asked).toEqual([EVENTS, TRAINING])

    asked = []
    expect(await findListing(rid('nowhere'))).toBeNull()
    expect(asked).toHaveLength(11)
  })

  it('reads the record once and names its real table from the field ids', async () => {
    records[rid('round')] = {
      table: TRAINING,
      fields: {
        [T.name]: 'Evaluation course',
        [T.description]: 'Four months of evaluations.',
        [T.logo]: [
          { url: 'https://dl.airtable.com/logo.png', type: 'image/png' },
        ],
        [T.publish]: true,
      },
    }
    const found = await findListing(rid('round'))
    expect(asked).toEqual([EVENTS])
    expect(found).toMatchObject({
      table: TRAINING,
      record: rid('round'),
      page: '/training',
      name: 'Evaluation course',
      state: 'published',
      airtable: `https://airtable.com/appTest/${TRAINING}/${rid('round')}`,
    })
    // By field name, pictures as links, and never Publish?.
    expect(found?.fields).toEqual({
      Name: 'Evaluation course',
      Description: 'Four months of evaluations.',
      Logo: ['https://dl.airtable.com/logo.png'],
    })
    expect(found?.schema.map(f => f.name)).toEqual([
      'Name',
      'Description',
      'Logo',
      'Hide?',
    ])
  })

  it('says whether the listing is on the site', async () => {
    records[rid('new')] = { table: RECURRING, fields: { [R.name]: 'Program' } }
    records[rid('old')] = {
      table: TRAINING,
      fields: { [T.name]: 'Old round', [T.publish]: true, [T.hide]: true },
    }
    expect(await findListing(rid('new'))).toMatchObject({
      table: RECURRING,
      page: '/training',
      name: 'Program',
      state: 'unpublished',
    })
    expect(await findListing(rid('old'))).toMatchObject({ state: 'hidden' })
  })

  it('finds no listing in a Queue row, a missing record or a bad id', async () => {
    records[rid('row')] = { table: QUEUE, fields: { [Q.title]: 'A row' } }
    expect(await findListing(rid('row'))).toBeNull()
    // Reads cross tables (seen above): one miss speaks for every table.
    asked = []
    expect(await findListing(rid('nowhere'))).toBeNull()
    expect(asked).toEqual([EVENTS])
    asked = []
    expect(await findListing('not-an-id')).toBeNull()
    expect(asked).toEqual([])
  })

  it('fails loudly when Airtable does', async () => {
    mocks.airtableRequest.mockImplementation(
      async () => new Response('down', { status: 500 })
    )
    await expect(findListing(rid('round'))).rejects.toMatchObject({
      status: 502,
    })
  })
})

describe('who did what, on the row’s history', () => {
  const HISTORY = 'fldjRsqYJAwR6CXpA'
  const DECIDED = 'fldtt7z4lYvAR5t94'
  const PROPOSAL = 'fldgl9Ny2jnu8T0Da'
  const REVIEW_AGAIN = 'fldm9eFBj0iWuN23P'
  const schema = [
    { id: 'fldName', name: 'Name', type: 'singleLineText' },
    { id: 'fldDesc', name: 'Description', type: 'multilineText' },
  ]
  let patches: { path: string; fields: Record<string, unknown> }[]

  beforeEach(() => {
    patches = []
    process.env.AIRTABLE_TOKEN = 'test-token'
    process.env.AIRTABLE_BASE_ID = 'appTest'
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({ tables: [{ id: FUNDING, fields: schema }] })
      )
    )
    mocks.airtableRequest.mockReset()
    mocks.airtableRequest.mockImplementation(
      async (path: string, init?: RequestInit) => {
        if (init?.method === 'PATCH') {
          const body = JSON.parse(String(init.body)) as {
            fields: Record<string, unknown>
          }
          patches.push({ path, fields: body.fields })
          return new Response('{}', { status: 200 })
        }
        if (init?.method === 'DELETE') return new Response('{}')
        // The Queue row as Airtable holds it, with a saved copy to reopen.
        if (path.startsWith(`${QUEUE}/`)) {
          return Response.json({
            id: rid('q1'),
            fields: { [PROPOSAL]: JSON.stringify({ fields: { Name: 'X' } }) },
          })
        }
        return Response.json({
          id: rid('fund'),
          fields: { Name: 'Old name', Description: 'Old words' },
        })
      }
    )
  })

  const change = (over: Partial<QueueItem> = {}) =>
    item({
      type: 'Change',
      source: 'Broom',
      page: '/funding',
      targetTable: FUNDING,
      targetRecord: rid('fund'),
      changes: [{ field: 'Name', from: 'Old name', to: 'New name' }],
      ...over,
    })

  /** The last write to the Queue row, and the history it carries. */
  const written = () => {
    const row = patches.filter(p => p.path === `${QUEUE}/${rid('q1')}`).at(-1)
    if (!row) throw new Error('the Queue row was not written')
    return {
      fields: row.fields,
      entries: JSON.parse(String(row.fields[HISTORY])) as Record<
        string,
        unknown
      >[],
    }
  }

  it('names who applied a change and the fields it wrote, at the row’s Decided at', async () => {
    await acceptItem(
      change(),
      { Description: 'Fresh words' },
      null,
      [],
      null,
      'Rob Example'
    )
    const { fields, entries } = written()
    expect(fields[STATUS]).toBe('Applied')
    expect(entries).toEqual([
      {
        at: fields[DECIDED],
        by: 'Rob Example',
        did: 'accept',
        fields: ['Name', 'Description'],
      },
    ])
  })

  it('names who accepted a rule', async () => {
    await acceptItem(
      item({ type: 'Rule', targetTable: null, targetRecord: null }),
      {},
      null,
      [],
      null,
      'Rob Example'
    )
    const { fields, entries } = written()
    expect(fields[STATUS]).toBe('Accepted')
    expect(entries).toEqual([
      { at: fields[DECIDED], by: 'Rob Example', did: 'accept' },
    ])
  })

  it('keeps what a decision was made on, and the address of who made it', async () => {
    const shown = 'ab'.repeat(32)
    await actingAs(' Bryce@Example.org', () =>
      acceptItem(
        item({ type: 'Rule', targetTable: null, targetRecord: null, shown }),
        {},
        null,
        [],
        null,
        'Bryce'
      )
    )
    const { fields, entries } = written()
    expect(entries).toEqual([
      {
        at: fields[DECIDED],
        by: 'Bryce',
        email: 'bryce@example.org',
        did: 'accept',
        shown,
      },
    ])
  })

  it('keeps the record an addition was published on, from the check that let it through', async () => {
    // requireRecordShown puts the fingerprint that passed on the item.
    const one = item({
      page: '/funding',
      targetTable: FUNDING,
      targetRecord: rid('fund'),
    })
    const { shown } = (await readTarget(FUNDING, rid('fund'), true)) ?? {}
    await requireRecordShown(one, shown)
    await actingAs('bryce@example.org', () =>
      acceptItem(one, {}, null, [], null, 'Bryce')
    )
    const { fields, entries } = written()
    expect(fields[STATUS]).toBe('Applied')
    expect(entries.at(-1)).toEqual({
      at: fields[DECIDED],
      by: 'Bryce',
      email: 'bryce@example.org',
      did: 'accept',
      shown,
    })
    expect(shown).toMatch(/^[0-9a-f]{64}$/)
  })

  it('keeps it on a reject, a set-aside and a delete of a change too', async () => {
    const shown = 'cd'.repeat(32)
    const row = () => change({ shown })
    await actingAs('rob@example.org', async () => {
      await rejectItem(row(), 'Out of scope', null, 'Rob Example')
      expect(written().entries.at(-1)).toMatchObject({
        did: 'reject',
        email: 'rob@example.org',
        shown,
      })
      await laterItem(row(), 'Rob Example')
      expect(written().entries.at(-1)).toMatchObject({ did: 'later', shown })
    })
  })

  it('has none on what is not a decision, though the address is there', async () => {
    await actingAs('rob@example.org', () =>
      waitItem(change({ shown: 'ef'.repeat(32) }), true, 'Rob Example')
    )
    const entry = written().entries.at(-1)
    expect(entry).toMatchObject({ did: 'wait', email: 'rob@example.org' })
    expect(entry && 'shown' in entry).toBe(false)
  })

  it('writes no address when nobody is signed in to the request', async () => {
    await rejectItem(change(), 'Out of scope', null, 'Rob Example')
    const entry = written().entries.at(-1)
    expect(entry && 'email' in entry).toBe(false)
  })

  it('keeps two requests’ addresses apart, however they overlap', async () => {
    const seen: unknown[] = []
    const one = (email: string, pause: number) =>
      actingAs(email, async () => {
        await new Promise(r => setTimeout(r, pause))
        await laterItem(change(), email)
        seen.push(written().entries.at(-1))
      })
    await Promise.all([one('a@example.org', 15), one('b@example.org', 1)])
    for (const e of seen as { by: string; email: string }[]) {
      expect(e.email).toBe(e.by)
    }
    expect(seen).toHaveLength(2)
  })

  it('adds a reject after what the row already holds', async () => {
    const earlier = {
      at: '2026-11-17T00:00:00.000Z',
      by: 'Bryce Example',
      did: 'later' as const,
    }
    await rejectItem(
      change({ history: [earlier] }),
      'Out of scope',
      null,
      'Rob Example'
    )
    const { fields, entries } = written()
    expect(entries).toEqual([
      earlier,
      { at: fields[DECIDED], by: 'Rob Example', did: 'reject' },
    ])
  })

  it('names nobody when the caller has no name to give', async () => {
    await rejectItem(change(), '')
    expect(written().entries).toMatchObject([{ by: null, did: 'reject' }])
  })

  it('says what an undo took back', async () => {
    await undoItem(change({ status: 'Rejected' }), 'Bryce Example')
    expect(written().entries).toMatchObject([
      { by: 'Bryce Example', did: 'undo', undid: 'reject' },
    ])
    patches = []
    await undoItem(change({ status: 'Applied' }), 'Bryce Example')
    expect(written().fields[STATUS]).toBe('Pending')
    expect(written().entries).toMatchObject([
      { by: 'Bryce Example', did: 'undo', undid: 'accept' },
    ])
  })

  it('names who set an item aside, and who brought it back early', async () => {
    await laterItem(change(), 'Rob Example')
    expect(written().entries).toMatchObject([
      { by: 'Rob Example', did: 'later' },
    ])
    patches = []
    await undoItem(
      change({ reviewAgainOn: '2099-01-01T00:00:00.000Z' }),
      'Bryce Example'
    )
    const { fields, entries } = written()
    expect(fields[REVIEW_AGAIN]).toBeNull()
    expect(fields[STATUS]).toBeUndefined()
    expect(entries).toMatchObject([
      { by: 'Bryce Example', did: 'undo', undid: 'later' },
    ])
  })

  it('names who fixed a field after the decision, and which', async () => {
    await fixItem(
      change({ status: 'Applied' }),
      { Description: 'Fresh words' },
      'Rob Example'
    )
    expect(written().entries).toMatchObject([
      { by: 'Rob Example', did: 'fix', fields: ['Description'] },
    ])
  })

  it('names who deleted an item, and who reopened a declined one', async () => {
    await deleteItem(change(), 'Rob Example')
    expect(written().fields[ERROR]).toBe(DELETED_NOTE)
    expect(written().entries).toMatchObject([
      { by: 'Rob Example', did: 'delete' },
    ])
    patches = []
    await reopenItem(
      item({ status: 'Rejected', declined: true }),
      'Bryce Example'
    )
    expect(written().entries).toMatchObject([
      { by: 'Bryce Example', did: 'reopen' },
    ])
  })
})

describe('the token the page shows the Mac agent', () => {
  it('carries the admin’s name, for the history of what Fable changes', async () => {
    const { sealToken } = await import('./session')
    const { agentInfo } = await import('./queue')
    const sealed = vi.mocked(sealToken)
    sealed.mockReset()
    process.env.QUEUE_AGENT_SECRET = 'test-secret'
    try {
      agentInfo('a@example.org', '  Rob Example ')
      expect(sealed.mock.calls[0][0]).toMatchObject({
        kind: 'queue-agent',
        email: 'a@example.org',
        name: 'Rob Example',
      })
      // No name to give: the token is as it was before, with none.
      agentInfo('a@example.org')
      agentInfo('a@example.org', '   ')
      expect(sealed.mock.calls[1][0]).not.toHaveProperty('name')
      expect(sealed.mock.calls[2][0]).not.toHaveProperty('name')
    } finally {
      delete process.env.QUEUE_AGENT_SECRET
    }
  })
})

describe("Broom's own value on a field Fable's review changed", () => {
  const ID = rid('concordia')
  const PROPOSAL = 'fldgl9Ny2jnu8T0Da'
  const change = (c: Record<string, unknown>) => ({
    table: 'tblvzbGL9q9dOO9Nc',
    record: rid('org'),
    from: ['Governance'],
    ...c,
  })
  const read = async (changes: Record<string, unknown>[]) => {
    mocks.airtableRequest.mockReset()
    mocks.airtableRequest.mockImplementation(
      async () =>
        new Response(
          JSON.stringify({
            id: ID,
            createdTime: '2026-11-27T00:00:00.000Z',
            fields: {
              fldeRsOE3DM3R2vbX: 'Concordia AI: Category is thin',
              fldBc9YIDhjmu58f3: 'Change',
              fldTXGYOoXcUApaI2: 'Pending',
              [PROPOSAL]: JSON.stringify({
                kind: 'change',
                page: '/map',
                changes,
              }),
            },
          }),
          { status: 200 }
        )
    )
    const i = await getQueueItem(ID)
    if (!i) throw new Error('row gone')
    return i.changes
  }

  it('keeps what Broom asked for when the review set something else', async () => {
    const [c] = await read([
      change({
        field: 'Category',
        to: ['Governance', 'Empirical research'],
        asked: ['Governance', 'Empirical research', 'Newsletter'],
      }),
    ])
    expect(c.asked).toEqual(['Governance', 'Empirical research', 'Newsletter'])
  })

  it('has none when the value is what Broom asked for, or Broom named none', async () => {
    const out = await read([
      change({ field: 'Name', to: 'B', asked: 'B' }),
      change({ field: 'Link', to: 'https://b.org' }),
      change({ field: 'Category', to: ['Governance'], asked: [] }),
    ])
    expect(out.map(c => 'asked' in c)).toEqual([false, false, false])
  })
})
