import { beforeEach, describe, expect, it, vi } from 'vitest'

// The newsletter's Fix button on a Broom item, run against a stand-in for
// Airtable (the listing, the Queue row and the table's columns) with the
// email's cards and the site's card previews stubbed out: what it writes,
// and what it tells the admin.
const mocks = vi.hoisted(() => ({
  airtableRequest: vi.fn(),
  draftCardGroups: vi.fn(),
}))
vi.mock('./airtable', () => ({
  airtableRequest: mocks.airtableRequest,
  listAll: vi.fn(async () => []),
  isRecordId: (id: string) => /^rec[A-Za-z0-9]{14}$/.test(id),
}))
vi.mock('next/cache', () => ({
  revalidateTag: vi.fn(),
  revalidatePath: vi.fn(),
  unstable_cache: (fn: unknown) => fn,
}))
vi.mock('./session', () => ({ sealToken: vi.fn() }))
vi.mock('@/lib/assistant/catalog', () => ({ getCatalog: vi.fn() }))
vi.mock('./newsletter', async importOriginal => ({
  ...(await importOriginal<typeof import('./newsletter')>()),
  draftCardGroups: mocks.draftCardGroups,
}))
vi.mock('./queue', async importOriginal => ({
  ...(await importOriginal<typeof import('./queue')>()),
  listQueue: vi.fn(async () => []),
  getPreviewListings: vi.fn(async () => []),
}))

import { listAll } from './airtable'
import {
  draftListingAlerts,
  fixListing,
  listingAlerts,
} from './newsletter-changes'
import { getQueueItem } from './queue'
import { actingAs } from './queue-actor'
import { GONE_KEY } from './queue-retired'
import { shownOf } from './queue-shown'
import { makePrint } from './queue-suggest'

const QUEUE = 'tblonlKwIFJ7Aa8QN'
const FUNDING = 'tblzMTLDZWZKqTxrq'
const F = {
  type: 'fldBc9YIDhjmu58f3',
  source: 'flddKkVy62MAZ8M0J',
  status: 'fldTXGYOoXcUApaI2',
  proposal: 'fldgl9Ny2jnu8T0Da',
  edits: 'fldzCgKQbopgcbrwq',
  targetTable: 'fld45SUjstUZROuXl',
  targetRecord: 'fldszXtLdUijgFG4l',
  history: 'fldjRsqYJAwR6CXpA',
  forBryce: 'fldWFnmC0u06GNC6B',
}
const rid = (n: string) => `rec${n.padStart(14, '0')}`
const ID = rid('broom')
const FUND = rid('fund')
const OLD = 'Accepting applications?'
const NEW_COLUMNS = [
  { id: 'fldsFpgVduYnNuYkN', name: 'Name', type: 'singleLineText' },
  { id: 'fldD8GVcdVy4Vonaa', name: 'Application status', type: 'singleSelect' },
  { id: 'fldv6IKA9WMDJNTbT', name: 'Deadline', type: 'date' },
]
const OLD_COLUMN = {
  id: 'fld398tQjtRGz0Pk1',
  name: OLD,
  type: 'singleLineText',
}

describe('fixListing on a Broom item that names a deleted column', () => {
  let columns: typeof NEW_COLUMNS
  let listing: Record<string, unknown>
  let row: Record<string, unknown>
  let writes: { path: string; fields: Record<string, unknown> }[]

  beforeEach(() => {
    columns = NEW_COLUMNS
    listing = { Name: 'A fund', 'Application status': 'Applications open' }
    // Broom's usual proposal: both values filled in.
    row = {
      [F.type]: 'Change',
      [F.source]: 'Broom',
      [F.status]: 'Pending',
      [F.proposal]: JSON.stringify({
        kind: 'change',
        table: FUNDING,
        record: FUND,
        page: '/funding',
        changes: [
          {
            field: OLD,
            from: 'Applications close 23 October 2026',
            to: 'Not accepting applications',
          },
          {
            field: 'Application status',
            from: 'Applications open',
            to: 'Not currently accepting applications',
          },
        ],
      }),
      [F.targetTable]: FUNDING,
      [F.targetRecord]: FUND,
    }
    writes = []
    mocks.draftCardGroups.mockResolvedValue([
      {
        id: 'g0',
        label: 'Closing soon',
        cards: [
          {
            key: FUND,
            title: 'A fund',
            logo: null,
            fit: null,
            pipelineFit: null,
            fields: [],
            site: false,
          },
        ],
      },
    ])
    process.env.AIRTABLE_TOKEN = 'test-token'
    process.env.AIRTABLE_BASE_ID = 'appTest'
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({
          tables: [
            { id: FUNDING, primaryFieldId: NEW_COLUMNS[0].id, fields: columns },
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
          if (path.startsWith(`${QUEUE}/${ID}`)) {
            for (const [k, v] of Object.entries(fields)) {
              if (v === null) delete row[k]
              else row[k] = v
            }
            return new Response('{}', { status: 200 })
          }
          // Airtable itself: a field it does not have fails the whole write.
          const unknown = Object.keys(fields).find(
            k => !columns.some(c => c.name === k)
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
        // The listing as it is now: a deleted column is simply absent.
        return Response.json({ id: FUND, fields: listing })
      }
    )
  })

  const saved = () => JSON.parse(String(row[F.edits])) as unknown
  /** The fingerprint the page was given with this row's changes. */
  const shown = () =>
    shownOf({
      type: 'Change',
      proposal: JSON.parse(String(row[F.proposal])),
      targetTable: FUNDING,
      targetRecord: FUND,
    })
  const fix = () => fixListing('draft1', FUND, ID, undefined, null, shown())

  it('says the field was left out because its column is gone, and applies the rest', async () => {
    const res = await fix()
    expect(res.applied).toBe(true)
    expect(res.note).toBe(
      'Accepting applications? was left out: that column is no longer in Airtable. Use Application status and Deadline instead.'
    )
    expect(res.note).not.toContain('someone changed it')
    expect(writes).toEqual([
      {
        path: `${FUNDING}/${FUND}`,
        fields: {
          'Application status': 'Not currently accepting applications',
        },
      },
    ])
    expect(row[F.status]).toBe('Applied')
    expect(saved()).toEqual({ [GONE_KEY]: [OLD] })
  })

  it('writes it as before while the column is still there', async () => {
    columns = [...NEW_COLUMNS, OLD_COLUMN]
    listing = { ...listing, [OLD]: 'Applications close 23 October 2026' }
    const res = await fix()
    expect(res.note).toBeNull()
    expect(writes).toEqual([
      {
        path: `${FUNDING}/${FUND}`,
        fields: {
          [OLD]: 'Not accepting applications',
          'Application status': 'Not currently accepting applications',
        },
      },
    ])
  })

  it('still leaves a field someone changed by hand while its column is there', async () => {
    columns = [...NEW_COLUMNS, OLD_COLUMN]
    listing = { ...listing, [OLD]: 'Applications on a rolling basis' }
    const res = await fix()
    expect(res.note).toBe(
      'Left Accepting applications? as it is: someone changed it on the listing since this fix was suggested.'
    )
    expect(writes).toEqual([
      {
        path: `${FUNDING}/${FUND}`,
        fields: {
          'Application status': 'Not currently accepting applications',
        },
      },
    ])
    expect(saved()).toEqual({ '(kept by Fable)': [OLD] })
  })

  // A Fix is a Queue decision: it goes on what the page listed, as one made
  // on the Queue page does (queue-shown.ts).
  describe('on what the page showed', () => {
    const history = () =>
      JSON.parse(String(row[F.history] ?? '[]')) as Record<string, unknown>[]
    /** The Broom item as the page is handed it, in the draft's alerts. */
    const listed = async () => {
      const item = await getQueueItem(ID)
      const [alert] = listingAlerts(
        await mocks.draftCardGroups(),
        item ? [item] : [],
        {}
      )
      return alert.broom[0]
    }
    const rewrite = (to: string) => {
      const proposal = JSON.parse(String(row[F.proposal])) as {
        changes: { to: unknown }[]
      }
      proposal.changes[1].to = to
      row[F.proposal] = JSON.stringify(proposal)
    }

    it('hands the page the row’s own fingerprint with the changes it lists', async () => {
      const broom = await listed()
      // Every change of the row is listed, and the fingerprint is the row's
      // (its whole Proposal `changes` and its target), so a Fix pressed on
      // an unchanged row is never refused.
      expect(broom.changes.map(c => c.field)).toEqual([
        OLD,
        'Application status',
      ])
      expect(broom.shown).toBe(shown())
      expect(broom.shown).toMatch(/^[0-9a-f]{64}$/)
    })

    it('applies it, and the history says what it was made on and by whom', async () => {
      const broom = await listed()
      const res = await actingAs('Bryce@Example.org', () =>
        fixListing('draft1', FUND, ID, undefined, 'Bryce', broom.shown)
      )
      expect(res.applied).toBe(true)
      expect(row[F.status]).toBe('Applied')
      const entry = history().at(-1)
      expect(entry).toMatchObject({
        by: 'Bryce',
        email: 'bryce@example.org',
        did: 'accept',
        shown: broom.shown,
      })
    })

    it('refuses a row whose changes were rewritten after the page read them', async () => {
      const broom = await listed()
      rewrite('Something nobody looked at')
      await expect(
        fixListing('draft1', FUND, ID, undefined, 'Bryce', broom.shown)
      ).rejects.toMatchObject({
        status: 412,
        message: expect.stringContaining('updated just before you pressed'),
      })
      // Nothing written: not the listing, not the row.
      expect(writes).toEqual([])
      expect(row[F.status]).toBe('Pending')
      expect(row[F.history]).toBeUndefined()
      // Read again, the page has the new changes and their fingerprint, and
      // the next press goes through on those.
      const again = await listed()
      expect(again.shown).not.toBe(broom.shown)
      expect(again.changes[1].to).toBe('Something nobody looked at')
      await fixListing('draft1', FUND, ID, undefined, 'Bryce', again.shown)
      expect(writes.at(-1)?.fields).toMatchObject({
        'Application status': 'Something nobody looked at',
      })
      expect(history().at(-1)).toMatchObject({ shown: again.shown })
    })

    it('refuses a row pointed at another listing meanwhile', async () => {
      const broom = await listed()
      // Same changes, another record: the route's own check (the item is
      // about this card's listing) answers first, and nothing is written.
      row[F.targetRecord] = rid('other')
      await expect(
        fixListing('draft1', FUND, ID, undefined, 'Bryce', broom.shown)
      ).rejects.toMatchObject({ status: 409 })
      expect(writes).toEqual([])
    })

    it('refuses a page that says nothing of what it showed', async () => {
      for (const sent of [undefined, null, '', 42, { shown: shown() }]) {
        await expect(
          fixListing('draft1', FUND, ID, undefined, 'Bryce', sent)
        ).rejects.toMatchObject({ status: 412 })
      }
      expect(writes).toEqual([])
      expect(row[F.status]).toBe('Pending')
    })

    it('needs none for a card rewritten from the listing, with no Broom item', async () => {
      const res = await fixListing('draft1', FUND, null)
      expect(res.applied).toBe(false)
      expect(row[F.status]).toBe('Pending')
    })
  })

  // A row that holds more than the panel lists is decided in the Queue,
  // where all of it shows (newsletter-queue-only.ts).
  describe('on a row that holds more than the page lists', () => {
    const AT = '2026-11-28T03:00:00.000Z'
    const listed = async () => {
      const item = await getQueueItem(ID)
      const [alert] = listingAlerts(
        await mocks.draftCardGroups(),
        item ? [item] : [],
        {}
      )
      return alert.broom[0]
    }
    const suggestion = () =>
      JSON.stringify({
        kind: 'suggest',
        by: 'Rob Grayson',
        at: AT,
        did: 'accept',
        edited: [],
        print: makePrint({
          verdict: null,
          changes: null,
          table: FUNDING,
          record: FUND,
          edits: null,
          reply: null,
        }),
      })
    const question = (answer: string | null) =>
      JSON.stringify({
        kind: 'ask',
        by: 'Rob Grayson',
        at: AT,
        question: 'Is this the right status?',
        ...(answer ? { answer, answeredBy: 'Bryce', answeredAt: AT } : {}),
      })
    /** Fix pressed all the same (an old tab, say): refused, nothing written. */
    const refused = async (why: string) => {
      const before = { ...row }
      const broom = await listed()
      await expect(
        fixListing('draft1', FUND, ID, undefined, 'Bryce', broom.shown)
      ).rejects.toMatchObject({
        status: 409,
        message: `This item has ${why} in the Queue, so it’s decided there: open it in the Queue.`,
      })
      expect(writes).toEqual([])
      expect(row).toEqual(before)
    }

    it('marks a row with nothing but Broom’s changes as Fix’s to apply', async () => {
      expect((await listed()).queueOnly).toBeNull()
    })

    it('leaves a row with a value saved over Broom’s to the Queue', async () => {
      row[F.edits] = JSON.stringify({
        'Application status': 'Applications open',
      })
      expect((await listed()).queueOnly).toBe('edits')
      await refused('edits saved')
    })

    it('leaves a row with another field edited in the Queue to it', async () => {
      row[F.edits] = JSON.stringify({ Deadline: '2026-12-12' })
      expect((await listed()).queueOnly).toBe('edits')
      await refused('edits saved')
    })

    it('leaves a row with a proposed field left out in the Queue to it', async () => {
      row[F.edits] = JSON.stringify({ '(left out)': ['Application status'] })
      expect((await listed()).queueOnly).toBe('edits')
      await refused('edits saved')
    })

    it('leaves a row a teammate’s suggestion waits on to the Queue', async () => {
      row[F.forBryce] = suggestion()
      expect((await listed()).queueOnly).toBe('suggestion')
      // The suggestion is not settled from here: it is still on the row.
      await refused('a suggestion waiting')
    })

    it('leaves a row a teammate’s question waits on to the Queue', async () => {
      row[F.forBryce] = question(null)
      expect((await listed()).queueOnly).toBe('question')
      await refused('a question waiting')
    })

    it('says so whatever the page showed, before the fingerprint is looked at', async () => {
      row[F.edits] = JSON.stringify({ Deadline: '2026-12-12' })
      for (const sent of [undefined, 'f'.repeat(64)]) {
        await expect(
          fixListing('draft1', FUND, ID, undefined, 'Bryce', sent)
        ).rejects.toMatchObject({ status: 409 })
      }
      expect(writes).toEqual([])
    })

    it('applies a row whose question was answered, and one that only keeps notes of an earlier try', async () => {
      // An answered question waits on nobody; the notes an earlier Apply
      // left (a column since deleted, a field Fable had changed) are no
      // one's edits.
      row[F.forBryce] = question('Yes.')
      row[F.edits] = JSON.stringify({
        [GONE_KEY]: [OLD],
        '(kept by Fable)': [OLD],
      })
      const broom = await listed()
      expect(broom.queueOnly).toBeNull()
      const res = await fixListing(
        'draft1',
        FUND,
        ID,
        undefined,
        'Bryce',
        broom.shown
      )
      expect(res.applied).toBe(true)
      expect(row[F.status]).toBe('Applied')
      expect(writes).toEqual([
        {
          path: `${FUNDING}/${FUND}`,
          fields: {
            'Application status': 'Not currently accepting applications',
          },
        },
      ])
    })
  })
})

describe('draftListingAlerts on a listing held since the issue was drafted', () => {
  const EVENTS = 'tblXbN9swwldwq8f7'
  const HELD = rid('held')
  const card = (key: string) => ({
    key,
    title: key,
    logo: null,
    fit: null,
    pipelineFit: null,
    fields: [],
    slots: [],
    site: false,
    link: null,
  })

  it('reads the hold of the draft’s own listings, and names the held one', async () => {
    mocks.draftCardGroups.mockResolvedValue([
      {
        id: 'g0',
        label: 'New events',
        cards: [card(HELD), card(rid('free')), card('manual-callout')],
      },
    ])
    const read = vi.mocked(listAll)
    read.mockClear()
    read.mockImplementation(async table =>
      table === EVENTS
        ? [
            {
              id: HELD,
              createdTime: '2026-12-20T00:00:00.000Z',
              fields: { fldXBpUPTKDrPWBkc: 'Until details are out' },
            },
            {
              id: rid('free'),
              createdTime: '2026-12-20T00:00:00.000Z',
              fields: {},
            },
          ]
        : []
    )
    const alerts = await draftListingAlerts('draft1')
    expect(alerts.map(a => [a.key, a.hold])).toEqual([
      [HELD, 'Until details are out'],
    ])
    const params = read.mock.calls.map(([, p]) => p!)
    expect(params.map(p => p.getAll('fields[]'))).toEqual([
      ['fldXBpUPTKDrPWBkc'],
      ['fld2GM0Ka6CtwipVb'],
    ])
    // The hand-made card's key is no record and never reaches the formula.
    expect(params[0].get('filterByFormula')).toBe(
      `OR(RECORD_ID()='${HELD}',RECORD_ID()='${rid('free')}')`
    )
    read.mockImplementation(async () => [])
  })
})
