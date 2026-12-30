import { beforeEach, describe, expect, it, vi } from 'vitest'

// A listing edited where the Queue's search found it (editListing), against
// a small stand-in for Airtable: what is written, what is refused, and who
// is on its history.

const mocks = vi.hoisted(() => {
  // The history lines go to Upstash, as on the live site, whatever this
  // machine has set: a build on Vercel has the real address.
  process.env.KV_REST_API_URL = 'https://redis.example.invalid'
  process.env.KV_REST_API_TOKEN = 'test-token'
  return {
    airtableRequest: vi.fn(),
    listAll: vi.fn(),
    /** Upstash's lists, each entry as it stores it: text. */
    lists: new Map<string, string[]>(),
  }
})
vi.mock('@upstash/redis', () => ({
  Redis: class {
    async rpush(key: string, entry: unknown) {
      const list = [...(mocks.lists.get(key) ?? []), JSON.stringify(entry)]
      mocks.lists.set(key, list)
      return list.length
    }
    async ltrim(key: string, from: number) {
      mocks.lists.set(key, (mocks.lists.get(key) ?? []).slice(from))
      return 'OK'
    }
    async lrange(key: string) {
      return (mocks.lists.get(key) ?? []).map(e => JSON.parse(e) as unknown)
    }
  },
}))
vi.mock('next/cache', () => ({
  revalidateTag: vi.fn(),
  revalidatePath: vi.fn(),
  unstable_cache: (fn: unknown) => fn,
}))
vi.mock('./airtable', async importOriginal => ({
  ...(await importOriginal<typeof import('./airtable')>()),
  airtableRequest: mocks.airtableRequest,
  listAll: mocks.listAll,
}))

import { listingEdits, noteListingEdit, teamEdits } from './listing-edits'
import { afterListingPicture, editListing, getPreviewListing } from './queue'
import { actingAs } from './queue-actor'
import { ROOT_ADMINS } from './users'

const QUEUE = 'tblonlKwIFJ7Aa8QN'
const FUNDING = 'tblzMTLDZWZKqTxrq'
const TITLE = 'fldQueueTitle0001'
const ROW = {
  type: 'fldBc9YIDhjmu58f3',
  status: 'fldTXGYOoXcUApaI2',
  history: 'fldjRsqYJAwR6CXpA',
  edits: 'fldzCgKQbopgcbrwq',
  decidedAt: 'fldtt7z4lYvAR5t94',
  table: 'fld45SUjstUZROuXl',
  record: 'fldszXtLdUijgFG4l',
}

const FIELDS: [name: string, type: string][] = [
  ['Name', 'singleLineText'],
  ['Description', 'multilineText'],
  ['Location', 'singleLineText'],
  ['Deadline', 'date'],
  ['Open now?', 'checkbox'],
  ['Sort', 'number'],
  ['Logo', 'multipleAttachments'],
  ['Feedback', 'multipleRecordLinks'],
  ['Link text', 'formula'],
  ['Last modified', 'date'],
  ['Publish?', 'checkbox'],
  ['Hide?', 'checkbox'],
]
const idOf = (name: string) =>
  `fldT${name.replace(/\W/g, '')}`.padEnd(17, '0').slice(0, 17)

const rid = (n: string) => `rec${n.padStart(14, '0')}`

let records: Record<string, Record<string, unknown>>
let rows: { id: string; fields: Record<string, unknown> }[]
let patches: { path: string; fields: Record<string, unknown> }[]
/** Answers to give before the real ones: Airtable turning a request away. */
let refuse: Response[]

beforeEach(() => {
  process.env.AIRTABLE_TOKEN = 'test-token'
  process.env.AIRTABLE_BASE_ID = 'appTest'
  mocks.lists.clear()
  patches = []
  rows = []
  refuse = []
  records = {
    [rid('prize')]: {
      Name: 'Inspection Prize',
      Description: 'A prize.',
      Sort: 20,
      'Publish?': true,
    },
    [rid('next')]: { Name: 'Next on the page', Sort: 10, 'Publish?': true },
    [rid('old')]: { Name: 'Old fund', Sort: 20, 'Hide?': true },
  }
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json({
        tables: [
          {
            id: FUNDING,
            primaryFieldId: idOf('Name'),
            fields: FIELDS.map(([name, type]) => ({
              id: idOf(name),
              name,
              type,
            })),
          },
          {
            id: QUEUE,
            primaryFieldId: TITLE,
            fields: [{ id: TITLE, name: 'Title', type: 'singleLineText' }],
          },
        ],
      })
    )
  )
  mocks.airtableRequest.mockReset()
  mocks.airtableRequest.mockImplementation(
    async (path: string, init?: RequestInit) => {
      const turnedAway = refuse.shift()
      if (turnedAway) return turnedAway
      const id = path.split('/')[1]?.split('?')[0] ?? ''
      if (init?.method === 'PATCH') {
        const body = JSON.parse(String(init.body)) as {
          fields?: Record<string, unknown>
          records?: { id: string; fields: Record<string, unknown> }[]
        }
        for (const w of body.records ?? [{ id, fields: body.fields ?? {} }]) {
          patches.push({
            path: `${path.split('/')[0]}/${w.id}`,
            fields: w.fields,
          })
          if (records[w.id]) Object.assign(records[w.id], w.fields)
        }
        return Response.json({ records: [] })
      }
      const row = rows.find(r => r.id === id)
      if (row) return Response.json(row)
      const rec = records[id]
      if (!rec) return Response.json({ error: 'NOT_FOUND' }, { status: 404 })
      const byId = path.includes('returnFieldsByFieldId=true')
      return Response.json({
        id,
        fields: Object.fromEntries(
          Object.entries(rec)
            .filter(([, v]) => v !== null && v !== false)
            .map(([k, v]) => [byId ? idOf(k) : k, v])
        ),
      })
    }
  )
  mocks.listAll.mockReset()
  mocks.listAll.mockImplementation(async (table: string) =>
    table === QUEUE
      ? rows.map(r => ({ ...r, createdTime: '' }))
      : Object.entries(records)
          .filter(([, f]) => f['Publish?'] && !f['Hide?'])
          .map(([id, fields]) => ({ id, createdTime: '', fields }))
  )
})

/** Every write to the listing itself. */
const written = (record: string) =>
  patches.filter(p => p.path === `${FUNDING}/${record}`).map(p => p.fields)

describe('editListing', () => {
  it('writes the fields onto the listing and answers with it as it is now', async () => {
    const { listing, row } = await editListing(
      rid('prize'),
      { Deadline: '2027-01-31', 'Open now?': true },
      { Deadline: null, 'Open now?': null },
      'Rob Grayson'
    )
    expect(written(rid('prize'))).toEqual([
      { Deadline: '2027-01-31', 'Open now?': true },
    ])
    expect(listing).toMatchObject({
      table: FUNDING,
      state: 'published',
      fields: { Name: 'Inspection Prize', Deadline: '2027-01-31' },
    })
    expect(row).toBeNull()
  })

  it('keeps who edited which fields on the listing’s history', async () => {
    const record = rid('old')
    await editListing(record, { Location: 'Online' }, {}, 'Rob Grayson')
    await editListing(
      record,
      { Location: null },
      { Location: 'Online' },
      'Bryce'
    )
    expect(await listingEdits(record)).toMatchObject([
      { by: 'Rob Grayson', did: 'fix', fields: ['Location'] },
      { by: 'Bryce', did: 'fix', fields: ['Location'] },
    ])
  })

  it('refuses a field someone changed since the page read it, and says to what', async () => {
    records[rid('prize')].Description = 'A bigger prize.'
    await expect(
      editListing(
        rid('prize'),
        { Description: 'My words.' },
        { Description: 'A prize.' },
        'Bryce'
      )
    ).rejects.toMatchObject({
      status: 409,
      message:
        'Description was changed since you opened this. It now says “A bigger prize.”',
    })
    records[rid('prize')].Description = null
    await expect(
      editListing(
        rid('prize'),
        { Description: 'My words.' },
        { Description: 'A prize.' },
        'Bryce'
      )
    ).rejects.toThrow('and is now empty')
    expect(patches).toEqual([])
  })

  it('takes a listing off its page and puts it back with Hide?', async () => {
    const record = rid('prize')
    const { listing } = await editListing(
      record,
      { 'Hide?': true },
      { 'Hide?': null },
      'Bryce'
    )
    expect(written(record)).toEqual([{ 'Hide?': true }])
    expect(listing).toMatchObject({
      state: 'hidden',
      fields: { 'Hide?': true },
    })
    const back = await editListing(
      record,
      { 'Hide?': false },
      { 'Hide?': true },
      'Bryce'
    )
    expect(back.listing.state).toBe('published')
    expect(await listingEdits(record)).toMatchObject([
      { by: 'Bryce', did: 'fix', fields: ['Hide?'] },
      { by: 'Bryce', did: 'fix', fields: ['Hide?'] },
    ])
  })

  it('never writes Publish?, words in Hide?, a picture, a link, or a column Airtable fills', async () => {
    for (const k of [
      'Publish?',
      'Hide?',
      'Logo',
      'Feedback',
      'Link text',
      'Last modified',
      'No such column',
    ]) {
      await expect(
        editListing(rid('prize'), { [k]: 'x' }, {}, 'Bryce')
      ).rejects.toMatchObject({ status: 400 })
    }
    expect(patches).toEqual([])
  })

  it('makes room at a listing’s new place, only for one on the page', async () => {
    await editListing(rid('prize'), { Sort: 10 }, { Sort: 20 }, 'Bryce')
    expect(written(rid('next'))).toEqual([{ Sort: 11 }])
    expect(written(rid('prize'))).toEqual([{ Sort: 10 }])
    patches = []
    await editListing(rid('old'), { Sort: 10 }, { Sort: 20 }, 'Bryce')
    expect(patches).toHaveLength(1)
  })

  describe('one the Queue published', () => {
    const row = (over: Record<string, unknown> = {}) => ({
      id: rid('row'),
      fields: {
        [ROW.type]: 'Add',
        [ROW.status]: 'Applied',
        [ROW.table]: FUNDING,
        [ROW.record]: rid('prize'),
        [ROW.decidedAt]: '2026-12-01T00:00:00.000Z',
        [ROW.edits]: JSON.stringify({ Description: 'A prize.' }),
        ...over,
      },
    })

    it('goes through that row, whose own copy of the field follows', async () => {
      rows = [row()]
      const answer = await editListing(
        rid('prize'),
        { Description: 'A yearly prize.' },
        { Description: 'A prize.' },
        'Rob Grayson'
      )
      expect(answer.row).toBe(rid('row'))
      expect(written(rid('prize'))).toEqual([
        { Description: 'A yearly prize.' },
      ])
      const onRow = patches.find(p => p.path === `${QUEUE}/${rid('row')}`)
      expect(JSON.parse(String(onRow?.fields[ROW.edits]))).toEqual({
        Description: 'A yearly prize.',
      })
      expect(JSON.parse(String(onRow?.fields[ROW.history]))).toMatchObject([
        { by: 'Rob Grayson', did: 'fix', fields: ['Description'] },
      ])
    })

    it('hides it with a line on that row, whose edits stay what went out', async () => {
      rows = [row()]
      const answer = await editListing(
        rid('prize'),
        { 'Hide?': true },
        {},
        'Bryce'
      )
      expect(answer.listing.state).toBe('hidden')
      expect(written(rid('prize'))).toEqual([{ 'Hide?': true }])
      const onRow = patches.find(p => p.path === `${QUEUE}/${rid('row')}`)
      // Left there, it would wait unseen on the addition once undone.
      expect(JSON.parse(String(onRow?.fields[ROW.edits]))).toEqual({
        Description: 'A prize.',
      })
      expect(JSON.parse(String(onRow?.fields[ROW.history]))).toMatchObject([
        { by: 'Bryce', did: 'fix', fields: ['Hide?'] },
      ])
    })

    it('leaves a row this person may not see alone', async () => {
      rows = [row()]
      const answer = await editListing(
        rid('prize'),
        { Description: 'A yearly prize.' },
        { Description: 'A prize.' },
        'Rob Grayson',
        () => false
      )
      expect(answer.row).toBeNull()
      expect(patches.map(p => p.path)).toEqual([`${FUNDING}/${rid('prize')}`])
    })

    it('leaves a declined row alone', async () => {
      rows = [row({ [ROW.status]: 'Rejected' })]
      const answer = await editListing(
        rid('prize'),
        { Location: 'Online' },
        {},
        'Bryce'
      )
      expect(answer.row).toBeNull()
    })
  })

  it('says so when the listing is gone', async () => {
    await expect(
      editListing(rid('nowhere'), { Name: 'x' }, {}, 'Bryce')
    ).rejects.toMatchObject({ status: 404 })
  })

  it('answers 502 when Airtable refuses the write, with nothing on its history', async () => {
    const record = rid('refused')
    records[record] = { Name: 'Refused fund', 'Publish?': true }
    const real = mocks.airtableRequest.getMockImplementation()!
    mocks.airtableRequest.mockImplementation(
      async (path: string, init?: RequestInit) =>
        init?.method === 'PATCH'
          ? new Response('INVALID_VALUE', { status: 422 })
          : real(path, init)
    )
    await expect(
      editListing(record, { Sort: 5 }, {}, 'Bryce')
    ).rejects.toMatchObject({ status: 502 })
    expect(await listingEdits(record)).toEqual([])
  })
})

describe('the edits kept for a listing', () => {
  it('are its own, and the latest hundred', async () => {
    for (let i = 0; i < 103; i++) {
      await noteListingEdit(rid('busy'), 'Bryce', [`Field ${i}`])
    }
    const kept = await listingEdits(rid('busy'))
    expect(kept).toHaveLength(100)
    expect(kept[0].fields).toEqual(['Field 3'])
    expect(await listingEdits(rid('quiet'))).toEqual([])
  })

  it('never fail a save that has gone through', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const set = vi.spyOn(mocks.lists, 'set').mockImplementation(() => {
      throw new Error('store down')
    })
    const { listing } = await editListing(
      rid('prize'),
      { Location: 'Online' },
      {},
      'Bryce'
    )
    expect(listing.fields.Location).toBe('Online')
    expect(warn).toHaveBeenCalled()
    set.mockRestore()
    warn.mockRestore()
  })
})

describe('a picture dropped on a found listing', () => {
  it('is on its history', async () => {
    const record = rid('pictured')
    records[record] = { Name: 'Pictured fund', 'Publish?': true }
    await afterListingPicture(
      { table: FUNDING, record, name: 'Pictured fund', page: '/funding' },
      'Logo',
      'Bryce'
    )
    expect(await listingEdits(record)).toMatchObject([
      { by: 'Bryce', did: 'fix', fields: ['Logo'] },
    ])
  })
})

// 30 Dec 2026: Rob's edits go live unchecked, and Bryce looks through them
// afterwards (queue-team-done.ts).
describe("an edit kept for the owner's look back", () => {
  const edit = (email: string, by: string) =>
    actingAs(email, () =>
      editListing(rid('looked'), { Location: 'Online' }, {}, by)
    )
  beforeEach(() => {
    records[rid('looked')] = { Name: 'Looked fund', 'Publish?': true }
  })

  it('is one by anyone else, with the listing it was made on', async () => {
    await edit('rob.demo@example.org', 'Rob Demo')
    expect(await teamEdits()).toMatchObject([
      {
        table: FUNDING,
        record: rid('looked'),
        name: 'Looked fund',
        by: 'Rob Demo',
        fields: ['Location'],
      },
    ])
  })

  it('goes by the name the edit gave it', async () => {
    await actingAs('rob.demo@example.org', () =>
      editListing(
        rid('looked'),
        { Name: 'Renamed fund' },
        { Name: 'Looked fund' },
        'Rob Demo'
      )
    )
    expect(await teamEdits()).toMatchObject([{ name: 'Renamed fund' }])
  })

  it('is never his own', async () => {
    await edit(ROOT_ADMINS[0].email, 'Bryce')
    expect(await listingEdits(rid('looked'))).toHaveLength(1)
    expect(await teamEdits()).toEqual([])
  })
})

// 22 Dec 2026: the ISPA Inspection Prize, live on /funding, was said to be
// one "the site would skip", because a read Airtable had turned away was
// taken for a record the site leaves out.
describe('getPreviewListing when Airtable turns the read away', () => {
  it('waits out a rate limit once', async () => {
    vi.useFakeTimers()
    refuse = [new Response('slow down', { status: 429 })]
    const card = getPreviewListing(FUNDING, rid('prize'), {})
    await vi.advanceTimersByTimeAsync(1000)
    await card
    expect(mocks.airtableRequest).toHaveBeenCalledTimes(2)
    vi.useRealTimers()
  })

  it('fails rather than calling the listing skipped', async () => {
    refuse = [new Response('down', { status: 500 })]
    await expect(
      getPreviewListing(FUNDING, rid('prize'), {})
    ).rejects.toMatchObject({ status: 502 })
  })

  it('is null for a record that is gone', async () => {
    expect(await getPreviewListing(FUNDING, rid('nowhere'), {})).toBeNull()
  })
})
