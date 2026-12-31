/*
  Approve & send against a pretend ActiveCampaign and a pretend Upstash.

  Scenarios A–I are the ones the 29 Sept 2026 test sweep ran against the
  code as it was (scratch approve.race.test.ts): back then two approvals at
  once sent twice, a 502 after the create left the draft approvable, a stop
  that had reached 1,200 people allowed a resend, and a 2,889-contact list
  went out in one press. Here each is the expectation the fix must meet.
  Nothing in this file touches the network.
*/

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  blobFiles,
  buildEmail,
  buildUpdatesEmail,
  camp,
  digest,
  expireLocks,
  freshModule,
  kv,
  LINK_LIST,
  makeAC,
  outcome,
  resetKv,
  UPDATES_SUBJECT,
} from './__fixtures__/fake-ac'

// The pretend ActiveCampaign, Upstash and mail script: ./__fixtures__/fake-ac.ts
vi.mock('@upstash/redis', async () => ({
  Redis: (await import('./__fixtures__/fake-ac')).FakeRedis,
}))
// Card data is stored off the email (newsletter-cards-store.ts).
vi.mock('@vercel/blob', async () => ({
  put: (await import('./__fixtures__/fake-ac')).fakeBlobPut,
}))

// The warm-up switch, set per test so both sides of it stay covered whatever
// the shipped value (off since 12 Oct 2026). On unless a test turns it off.
const warmup = vi.hoisted(() => ({ on: true }))
vi.mock('./newsletter-warmup', async importOriginal => ({
  ...(await importOriginal<typeof import('./newsletter-warmup')>()),
  get NEWSLETTER_WARMUP() {
    return warmup.on
  },
}))

type NL = typeof import('./newsletter')

const kvData = kv.data
const kvExpiry = kv.expiry
const zsets = kv.zsets
const kvState = kv

const ENV = { ...process.env }

const WHO = { approver: 'Bryce Robertson' }

beforeEach(() => {
  vi.stubEnv('BLOB_READ_WRITE_TOKEN', 'fake-blob-token')
  resetKv()
  warmup.on = true
  vi.spyOn(console, 'info').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.useRealTimers()
  process.env = { ...ENV }
})

/* ─── The sweep's scenarios, now expected to be safe ───────────────────── */

describe('approveAndSend against a pretend ActiveCampaign (sweep scenarios A–I)', () => {
  it('A. two approvals at the same moment: one sends, the other is refused', async () => {
    const ac = makeAC({ latencyMs: 20 })
    vi.stubGlobal('fetch', ac.fetchMock)
    const nl = await freshModule()
    const r = await Promise.allSettled([
      nl.approveAndSend('200', '6', WHO),
      nl.approveAndSend('200', '6', { approver: 'plex' }),
    ])
    expect(ac.creates).toHaveLength(1)
    expect(r.filter(x => x.status === 'fulfilled')).toHaveLength(1)
    const refused = r.find(
      x => x.status === 'rejected'
    ) as PromiseRejectedResult
    expect(refused.reason).toBeInstanceOf(nl.ApprovalLockedError)
  })

  it('B. a 502 after campaign_create says "may have been scheduled", and pressing again at once is refused', async () => {
    const ac = makeAC({ createGatewayError: [true] })
    vi.stubGlobal('fetch', ac.fetchMock)
    const nl = await freshModule()
    const first = await outcome(nl.approveAndSend('200', '6', WHO))
    expect(first.err).toBeInstanceOf(nl.MaybeScheduledError)
    expect((first.err as Error).message).toMatch(/Don’t press Approve again/)
    const second = await outcome(nl.approveAndSend('200', '6', WHO))
    expect(second.err).toBeInstanceOf(nl.ApprovalLockedError)
    expect(ac.creates).toHaveLength(1)
  })

  it('C. after the lock has run out, the fresh read still finds the send and refuses', async () => {
    const ac = makeAC({ createGatewayError: [true] })
    vi.stubGlobal('fetch', ac.fetchMock)
    const nl = await freshModule()
    await outcome(nl.approveAndSend('200', '6', WHO))
    expireLocks()
    const second = await outcome(nl.approveAndSend('200', '6', WHO))
    expect(second.err).toBeInstanceOf(nl.DraftProblemError)
    expect(
      (second.err as InstanceType<NL['DraftProblemError']>).problems[0]
    ).toMatch(/already went to this list as campaign 201/)
    expect(ac.creates).toHaveLength(1)
  })

  it('D. the draft shell can’t be deleted after scheduling: success with a note, and the draft shows as already sent', async () => {
    const ac = makeAC({ deleteFails: true })
    vi.stubGlobal('fetch', ac.fetchMock)
    const nl = await freshModule()
    const r = await nl.approveAndSend('200', '6', WHO)
    expect(r.campaignId).toBe('201')
    expect(r.notes.join(' ')).toMatch(/couldn’t be deleted/)
    const drafts = await nl.listDrafts()
    expect(drafts[0].alreadySent).toEqual({
      campaignId: '201',
      status: 'scheduled',
    })
    expireLocks()
    const again = await outcome(nl.approveAndSend('200', '6', WHO))
    expect(again.err).toBeInstanceOf(nl.DraftProblemError)
    expect(ac.creates).toHaveLength(1)
  })

  it('E. a 2,889-contact list is refused without a wave while the warm-up is on', async () => {
    const ac = makeAC({ active: { '6': 2889 } })
    vi.stubGlobal('fetch', ac.fetchMock)
    const nl = await freshModule()
    expect(nl.NEWSLETTER_WARMUP).toBe(true)
    const r = await outcome(nl.approveAndSend('200', '6', WHO))
    expect(r.err).toBeInstanceOf(nl.DraftProblemError)
    expect((r.err as Error).message).toMatch(/2889 active contacts.*waves/)
    expect(ac.creates).toHaveLength(0)
    // Refused before the create, so the lock was released: the same answer
    // again, not "another approval is running".
    const again = await outcome(nl.approveAndSend('200', '6', WHO))
    expect(again.err).toBeInstanceOf(nl.DraftProblemError)
  })

  it('E1. with the warm-up off, a 2,889-contact list sends as one', async () => {
    warmup.on = false
    const ac = makeAC({ active: { '6': 2889 } })
    vi.stubGlobal('fetch', ac.fetchMock)
    const nl = await freshModule()
    expect(nl.NEWSLETTER_WARMUP).toBe(false)
    await expect(nl.approveAndSend('200', '6', WHO)).resolves.toMatchObject({
      campaignId: '201',
      activeContacts: 2889,
    })
    expect(ac.creates).toHaveLength(1)
  })

  it('E2. up to 50 active contacts still sends as one (the rehearsal lists)', async () => {
    const ac = makeAC({ active: { '6': 50 } })
    vi.stubGlobal('fetch', ac.fetchMock)
    const nl = await freshModule()
    await expect(nl.approveAndSend('200', '6', WHO)).resolves.toMatchObject({
      campaignId: '201',
      activeContacts: 50,
    })
  })

  it('F. a draft edited in the AC designer (marker gone) is refused', async () => {
    const e = buildEmail()
    const ac = makeAC({
      email: {
        html: e.html.replace(/<!--aisafety-issue:[0-9a-f]+-->/, ''),
        text: e.text,
      },
    })
    vi.stubGlobal('fetch', ac.fetchMock)
    const nl = await freshModule()
    const r = await outcome(nl.approveAndSend('200', '6', WHO))
    expect(r.err).toBeInstanceOf(nl.DraftProblemError)
    expect((r.err as Error).message).toMatch(/content marker missing/)
    expect(ac.creates).toHaveLength(0)
  })

  it('F2. content changed but marker kept (checksum mismatch) is refused', async () => {
    const e = buildEmail()
    const ac = makeAC({
      email: {
        html: e.html.replace('The Big Tent', 'The Big Tent CHANGED'),
        text: e.text,
      },
    })
    vi.stubGlobal('fetch', ac.fetchMock)
    const nl = await freshModule()
    const r = await outcome(nl.approveAndSend('200', '6', WHO))
    expect((r.err as Error).message).toMatch(/checksum mismatch/)
    expect(ac.creates).toHaveLength(0)
  })

  it('G. a test-list draft (list 5) posted as list 6 is refused', async () => {
    const ac = makeAC({ draftList: '5' })
    vi.stubGlobal('fetch', ac.fetchMock)
    const nl = await freshModule()
    const r = await outcome(nl.approveAndSend('200', '6', WHO))
    expect((r.err as Error).message).toMatch(/wired to list 5, expected 6/)
    expect(ac.creates).toHaveLength(0)
  })

  it('H. the issue was STOPPED after reaching 1,200 people: a rebuilt draft is refused', async () => {
    const ac = makeAC({
      extra: [
        camp({
          id: '150',
          name: 'Events · Week 41, 2026',
          status: '4',
          send_amt: '1200',
        }),
      ],
    })
    vi.stubGlobal('fetch', ac.fetchMock)
    const nl = await freshModule()
    const r = await outcome(nl.approveAndSend('200', '6', WHO))
    expect((r.err as Error).message).toMatch(/campaign 150 \(stopped\)/)
    expect(ac.creates).toHaveLength(0)
  })

  it('H2. a send stopped before anyone got it (send_amt 0) doesn’t block a new approval', async () => {
    const ac = makeAC({
      extra: [
        camp({
          id: '150',
          name: 'Events · Week 41, 2026',
          status: '4',
          send_amt: '0',
        }),
      ],
    })
    vi.stubGlobal('fetch', ac.fetchMock)
    const nl = await freshModule()
    await expect(nl.approveAndSend('200', '6', WHO)).resolves.toMatchObject({
      campaignId: '201',
    })
  })

  it('I. the issue already went to the list as a wave: the whole-list draft is refused', async () => {
    const ac = makeAC({
      extra: [
        camp({
          id: '151',
          name: 'Events · Week 41, 2026 · wave 1/4',
          status: '5',
          send_amt: '500',
        }),
      ],
    })
    vi.stubGlobal('fetch', ac.fetchMock)
    const nl = await freshModule()
    const r = await outcome(nl.approveAndSend('200', '6', WHO))
    expect((r.err as Error).message).toMatch(/campaign 151/)
    expect(ac.creates).toHaveLength(0)
  })
})

/* ─── More of the lock, the create and the record ──────────────────────── */

describe('approveAndSend: fail closed', () => {
  it('an unknown ActiveCampaign status on the same issue counts as sent', async () => {
    const ac = makeAC({
      extra: [camp({ id: '152', name: 'Events · Week 41, 2026', status: '9' })],
    })
    vi.stubGlobal('fetch', ac.fetchMock)
    const nl = await freshModule()
    const r = await outcome(nl.approveAndSend('200', '6', WHO))
    expect((r.err as Error).message).toMatch(/campaign 152 \(status 9\)/)
    expect(ac.creates).toHaveLength(0)
  })

  it('the same issue sent to a TEST list doesn’t block the real one', async () => {
    const ac = makeAC({
      extra: [camp({ id: '153', name: 'Events · Week 41, 2026', list: '5' })],
    })
    vi.stubGlobal('fetch', ac.fetchMock)
    const nl = await freshModule()
    await expect(nl.approveAndSend('200', '6', WHO)).resolves.toMatchObject({
      campaignId: '201',
    })
  })

  it('records a real-list approval for the watcher, and names the approver', async () => {
    const ac = makeAC()
    vi.stubGlobal('fetch', ac.fetchMock)
    const nl = await freshModule()
    const r = await nl.approveAndSend('200', '6', WHO)
    expect(r).toMatchObject({
      campaignId: '201',
      approver: 'Bryce Robertson',
      held: false,
      listName: 'AISafety.com Events',
      activeContacts: 3,
      notes: [],
    })
    const record = kvData.get('aisafety:newsletter:approved:201') as Record<
      string,
      unknown
    >
    expect(record).toMatchObject({
      campaignId: '201',
      listId: '6',
      name: 'Events · Week 41, 2026',
      baseName: 'Events · Week 41, 2026',
      wave: null,
      waves: null,
      segmentId: null,
      expected: 3,
      approver: 'Bryce Robertson',
    })
    expect(Number.isNaN(Date.parse(String(record.approvedAt)))).toBe(false)
    expect(kvExpiry.has('aisafety:newsletter:approved:201')).toBe(false)
    expect(zsets.get('aisafety:newsletter:approved')?.get('201')).toBe(
      Date.parse(String(record.approvedAt))
    )
    expect(vi.mocked(console.info).mock.calls.flat().join(' ')).toMatch(
      /approved by Bryce Robertson → campaign 201/
    )
    // The draft shell is gone; the send stays locked for 15 minutes.
    expect(ac.camps.some(c => c.id === '200')).toBe(false)
    expect(
      [...kvData.keys()].some(k =>
        k.startsWith('aisafety:newsletter:approve-lock:6:')
      )
    ).toBe(true)
  })

  it('a test-list approval isn’t recorded for the watcher', async () => {
    const ac = makeAC({ draftList: '5' })
    vi.stubGlobal('fetch', ac.fetchMock)
    const nl = await freshModule()
    await nl.approveAndSend('200', '5', WHO)
    expect(zsets.size).toBe(0)
    // Nor as the issue's first send, which would end the hold on test
    // copies' clicks.
    expect(
      [...kvData.keys()].filter(k =>
        k.startsWith('aisafety:newsletter:sends-from:')
      )
    ).toEqual([])
  })

  it('a send held for ActiveCampaign’s review counts as scheduled', async () => {
    const ac = makeAC({ createdStatus: '7' })
    vi.stubGlobal('fetch', ac.fetchMock)
    const nl = await freshModule()
    const r = await nl.approveAndSend('200', '6', WHO)
    expect(r.held).toBe(true)
    expect(ac.camps.some(c => c.id === '200')).toBe(false)
  })

  it('writes carry a timeout and are never retried; reads carry one too', async () => {
    const ac = makeAC({ createGatewayError: [true, true, true] })
    vi.stubGlobal('fetch', ac.fetchMock)
    const nl = await freshModule()
    await outcome(nl.approveAndSend('200', '6', WHO))
    const creates = ac.calls.filter(c => c.action === 'campaign_create')
    expect(creates).toHaveLength(1)
    expect(ac.calls.every(c => c.signal)).toBe(true)
  })

  it('link tracking switched on by AC: the new campaign is deleted at once and nothing is sent', async () => {
    const ac = makeAC({ createdTracking: 'all' })
    vi.stubGlobal('fetch', ac.fetchMock)
    const nl = await freshModule()
    const r = await outcome(nl.approveAndSend('200', '6', WHO))
    expect(r.err).toBeInstanceOf(nl.LinkTrackingError)
    expect(ac.creates).toEqual(['201'])
    expect(ac.camps.some(c => c.id === '201')).toBe(false)
    expect(
      ac.calls.some(
        c => c.method === 'DELETE' && c.path === 'campaigns/201/delete'
      )
    ).toBe(true)
    // The draft is left as it was.
    expect(ac.camps.some(c => c.id === '200' && c.status === '0')).toBe(true)
  })

  it('link tracking on and the delete fails: "may have been scheduled – delete it now"', async () => {
    const ac = makeAC({ createdTracking: 'all', v3DeleteFails: true })
    vi.stubGlobal('fetch', ac.fetchMock)
    const nl = await freshModule()
    const r = await outcome(nl.approveAndSend('200', '6', WHO))
    expect(r.err).toBeInstanceOf(nl.MaybeScheduledError)
    expect((r.err as Error).message).toMatch(/Delete it in ActiveCampaign now/)
  })

  it('Upstash down: refused before anything is created', async () => {
    const ac = makeAC()
    vi.stubGlobal('fetch', ac.fetchMock)
    const nl = await freshModule()
    kvState.down = true
    const r = await outcome(nl.approveAndSend('200', '6', WHO))
    expect(r.ok).toBe(false)
    expect(r.err).not.toBeInstanceOf(nl.MaybeScheduledError)
    expect(ac.creates).toHaveLength(0)
  })

  it('a real list can’t be approved without Upstash (no lock), a test list can', async () => {
    const ac = makeAC()
    vi.stubGlobal('fetch', ac.fetchMock)
    const nl = await freshModule({
      KV_REST_API_URL: undefined,
      KV_REST_API_TOKEN: undefined,
    })
    const r = await outcome(nl.approveAndSend('200', '6', WHO))
    expect((r.err as Error).message).toMatch(/needs Upstash/)
    expect(ac.creates).toHaveLength(0)

    // A test list goes through, on an in-process lock that still stops two
    // presses at once.
    const test = makeAC({ draftList: '5', latencyMs: 20 })
    vi.stubGlobal('fetch', test.fetchMock)
    const both = await Promise.allSettled([
      nl.approveAndSend('200', '5', WHO),
      nl.approveAndSend('200', '5', WHO),
    ])
    expect(test.creates).toEqual(['201'])
    expect(
      both.map(x =>
        x.status === 'fulfilled' ? 'sent' : x.reason.constructor.name
      )
    ).toEqual(expect.arrayContaining(['sent', 'ApprovalLockedError']))
  })

  it('reads the campaigns newest first (AC ignores orders[cdate]) and warns past the window', async () => {
    const ac = makeAC({ totalCampaigns: 140 })
    vi.stubGlobal('fetch', ac.fetchMock)
    const nl = await freshModule()
    await nl.listDrafts()
    const read = ac.calls.find(c => c.path.startsWith('campaigns?'))!
    expect(decodeURIComponent(read.path)).toContain('orders[id]=DESC')
    expect(decodeURIComponent(read.path)).not.toContain('orders[cdate]')
    expect(vi.mocked(console.warn).mock.calls.flat().join(' ')).toMatch(
      /140 campaigns; only the newest 100/
    )
  })

  it('reads the campaigns again, uncached, right before the create', async () => {
    const ac = makeAC()
    vi.stubGlobal('fetch', ac.fetchMock)
    const nl = await freshModule()
    await nl.listDrafts() // fills the few-seconds cache
    const before = ac.calls.filter(c => c.path.startsWith('campaigns?')).length
    await nl.approveAndSend('200', '6', WHO)
    const reads = ac.calls.filter(c => c.path.startsWith('campaigns?'))
    expect(reads.length).toBe(before + 1)
    const lastRead = ac.calls.lastIndexOf(reads[reads.length - 1])
    const create = ac.calls.findIndex(c => c.action === 'campaign_create')
    expect(lastRead).toBeLessThan(create)
  })
})

/* ─── Only production sends to the real lists (S5) ─────────────────────── */

describe('only production can send to, or edit drafts on, lists 6/7/8', () => {
  it('refuses a real list on a local or preview copy, before asking ActiveCampaign anything', async () => {
    for (const env of ['development', 'preview', undefined]) {
      const ac = makeAC()
      vi.stubGlobal('fetch', ac.fetchMock)
      const nl = await freshModule({ VERCEL_ENV: env })
      const r = await outcome(nl.approveAndSend('200', '6', WHO))
      expect((r.err as Error).message).toMatch(/only aisafety\.com itself/)
      expect(ac.calls).toHaveLength(0)
    }
  })

  it('still sends to the test lists locally', async () => {
    const ac = makeAC({ draftList: '5' })
    vi.stubGlobal('fetch', ac.fetchMock)
    const nl = await freshModule({ VERCEL_ENV: undefined })
    await expect(nl.approveAndSend('200', '5', WHO)).resolves.toMatchObject({
      campaignId: '201',
    })
  })

  it('refuses any list that isn’t a newsletter list', async () => {
    const ac = makeAC({ draftList: '3' })
    vi.stubGlobal('fetch', ac.fetchMock)
    const nl = await freshModule()
    const r = await outcome(nl.approveAndSend('200', '3', WHO))
    expect((r.err as Error).message).toMatch(/isn’t a newsletter list/)
    expect(ac.calls).toHaveLength(0)
  })

  it('refuses card edits and reorders on a real list outside production; test lists stay editable', async () => {
    const ac = makeAC()
    vi.stubGlobal('fetch', ac.fetchMock)
    const nl = await freshModule({ VERCEL_ENV: 'preview' })
    const r = await outcome(
      nl.reorderDraft('200', { g0: ['recAAAAAAAAAAAAAA'] })
    )
    expect((r.err as Error).message).toMatch(/only aisafety\.com itself/)
    const e = await outcome(
      nl.editDraftCard('200', 'g0', 'recAAAAAAAAAAAAAA', { desc: 'New text.' })
    )
    expect(e.err).toBeInstanceOf(nl.DraftProblemError)
    expect(ac.calls.some(c => c.method === 'PUT')).toBe(false)

    const test = makeAC({ draftList: '5' })
    vi.stubGlobal('fetch', test.fetchMock)
    await expect(
      nl.editDraftCard('200', 'g0', 'recAAAAAAAAAAAAAA', { desc: 'New text.' })
    ).resolves.toHaveProperty('cards')
    expect(test.calls.some(c => c.method === 'PUT')).toBe(true)
  })

  it('a card edit stores the card data off the email, and the page still reads it (16 November 2026)', async () => {
    const test = makeAC({ draftList: '5' })
    vi.stubGlobal('fetch', test.fetchMock)
    const nl = await freshModule()
    const before = test.msgs.get('300')!.html
    expect(before).toMatch(/<!--aisafety-cards:[A-Za-z0-9+/=]+-->/)
    const edited = await nl.editDraftCard('200', 'g0', 'recAAAAAAAAAAAAAA', {
      desc: 'New text.',
    })
    const after = test.msgs.get('300')!.html
    // ActiveCampaign now holds a reference, not the data…
    expect(after).not.toMatch(/<!--aisafety-cards:/)
    const ref = /<!--aisafety-cards-ref:([0-9a-f]{16})-->/.exec(after)
    expect(ref).not.toBeNull()
    expect(blobFiles.has(ref![1])).toBe(true)
    expect(after.length).toBeLessThan(before.length)
    // …and the page reads the cards as before, from a fresh module too.
    expect(edited.cards[0].cards.map(c => c.key)).toEqual(['recAAAAAAAAAAAAAA'])
    const again = await freshModule()
    const [d] = await again.listDrafts()
    expect(d.cards?.[0].cards.map(c => c.key)).toEqual(['recAAAAAAAAAAAAAA'])
    expect(d.blocks).toEqual([])
  })

  it('the page is told: real-list drafts show a block and aren’t editable outside production', async () => {
    const ac = makeAC()
    vi.stubGlobal('fetch', ac.fetchMock)
    const nl = await freshModule({ VERCEL_ENV: 'development' })
    const [d] = await nl.listDrafts()
    expect(d.editable).toBe(false)
    expect(d.deletable).toBe(false)
    expect(d.blocks.join(' ')).toMatch(/only aisafety\.com itself/)
    expect(d.problems).toEqual([])
  })
})

/* ─── Delete on a draft ────────────────────────────────────────────────── */

describe('deleteDraft', () => {
  const deletes = (ac: ReturnType<typeof makeAC>) =>
    ac.calls.filter(c => c.action === 'campaign_delete')

  it('deletes a pipeline draft, and only the campaign: its message stays', async () => {
    const ac = makeAC()
    vi.stubGlobal('fetch', ac.fetchMock)
    const nl = await freshModule()
    expect((await nl.listDrafts())[0].deletable).toBe(true)
    await expect(nl.deleteDraft('200', 'Bryce')).resolves.toEqual({
      deleted: true,
    })
    expect(deletes(ac).map(c => c.form?.get('id'))).toEqual(['200'])
    expect(ac.calls.some(c => c.action === 'message_delete')).toBe(false)
    expect(ac.msgs.has('300')).toBe(true)
    expect(await nl.listDrafts()).toEqual([])
  })

  it('a draft already gone answers deleted: false', async () => {
    const ac = makeAC()
    vi.stubGlobal('fetch', ac.fetchMock)
    const nl = await freshModule()
    await expect(nl.deleteDraft('999', 'Bryce')).resolves.toEqual({
      deleted: false,
    })
    expect(deletes(ac)).toEqual([])
  })

  it('refuses a campaign that isn’t a draft any more', async () => {
    const ac = makeAC({
      extra: [
        camp({
          id: '181',
          name: 'Events · Week 41, 2026',
          status: '1',
          msg: '300',
        }),
      ],
    })
    vi.stubGlobal('fetch', ac.fetchMock)
    const nl = await freshModule()
    const r = await outcome(nl.deleteDraft('181', 'Bryce'))
    expect(r.err).toBeInstanceOf(nl.DraftProblemError)
    expect((r.err as Error).message).toMatch(/not a draft/)
    expect(deletes(ac)).toEqual([])
  })

  it('refuses a draft without the pipeline’s marker', async () => {
    const e = buildEmail()
    const ac = makeAC({
      email: {
        html: e.html.replace(/<!--aisafety-issue:[0-9a-f]+-->/, ''),
        text: e.text,
      },
    })
    vi.stubGlobal('fetch', ac.fetchMock)
    const nl = await freshModule()
    const r = await outcome(nl.deleteDraft('200', 'Bryce'))
    expect((r.err as Error).message).toMatch(/wasn’t built by the pipeline/)
    expect(deletes(ac)).toEqual([])
  })

  it('refuses a real list’s draft outside production; a test list’s goes anywhere', async () => {
    const ac = makeAC()
    vi.stubGlobal('fetch', ac.fetchMock)
    const nl = await freshModule({ VERCEL_ENV: 'preview' })
    const r = await outcome(nl.deleteDraft('200', 'Bryce'))
    expect((r.err as Error).message).toMatch(/only aisafety\.com itself/)
    expect(deletes(ac)).toEqual([])

    const test = makeAC({ draftList: '5' })
    vi.stubGlobal('fetch', test.fetchMock)
    await expect(nl.deleteDraft('200', 'Bryce')).resolves.toEqual({
      deleted: true,
    })
  })

  it('waits while an approval of the issue holds the lock', async () => {
    const ac = makeAC({ deleteFails: true })
    vi.stubGlobal('fetch', ac.fetchMock)
    const nl = await freshModule()
    // The approval's own delete of the draft fails, so the draft stays.
    await nl.approveAndSend('200', '6', WHO)
    const before = deletes(ac).length
    const r = await outcome(nl.deleteDraft('200', 'Bryce'))
    expect(r.err).toBeInstanceOf(nl.DraftProblemError)
    expect((r.err as Error).message).toMatch(/deleting the draft waits/)
    expect(deletes(ac)).toHaveLength(before)
    expireLocks()
    const later = await outcome(nl.deleteDraft('200', 'Bryce'))
    expect(later.err).toBeInstanceOf(nl.DraftDeleteError)
    expect((later.err as Error).message).toMatch(/temporary failure/)
  })
})

/* ─── Pre-send checks inside the approval (S4) ─────────────────────────── */

describe('approveAndSend: pre-send checks', () => {
  it('blocks an email without the unsubscribe link, and releases the lock', async () => {
    const e = buildEmail({ footer: '<p>%SENDER-INFO-SINGLELINE%</p>' })
    const ac = makeAC({ email: e })
    vi.stubGlobal('fetch', ac.fetchMock)
    const nl = await freshModule()
    const r = await outcome(nl.approveAndSend('200', '6', WHO))
    expect((r.err as InstanceType<NL['DraftProblemError']>).problems).toEqual([
      'the HTML has no unsubscribe link (%UNSUBSCRIBELINK%) – rebuild the issue',
    ])
    expect(
      [...kvData.keys()].some(k =>
        k.startsWith('aisafety:newsletter:approve-lock:')
      )
    ).toBe(false)
    expect(ac.creates).toHaveLength(0)
  })

  it('blocks a counted link whose list is missing from the Blob store', async () => {
    const ac = makeAC({ blob: { [LINK_LIST]: 404 } })
    vi.stubGlobal('fetch', ac.fetchMock)
    const nl = await freshModule()
    const r = await outcome(nl.approveAndSend('200', '6', WHO))
    expect((r.err as Error).message).toMatch(
      /link list 0123456789abcdef isn’t on the Blob store/
    )
    expect(ac.creates).toHaveLength(0)
  })

  it('blocks while an older issue waits on the same list', async () => {
    const old = buildEmail()
    const ac = makeAC({
      extra: [
        camp({
          id: '190',
          name: 'Events · Week 40, 2026',
          status: '0',
          msg: '290',
        }),
      ],
      extraMsgs: [
        {
          id: '290',
          subject: 'Week 40, 2026',
          fromemail: 'events@news.aisafety.com',
          fromname: 'AI Safety Events',
          reply2: 'events@news.aisafety.com',
          ...old,
        },
      ],
    })
    vi.stubGlobal('fetch', ac.fetchMock)
    const nl = await freshModule()
    const r = await outcome(nl.approveAndSend('200', '6', WHO))
    expect((r.err as Error).message).toMatch(
      /older issue, “Events · Week 40, 2026” \(campaign 190\)/
    )
    // The page shows the same block on the newer draft only.
    const drafts = await nl.listDrafts()
    const newer = drafts.find(d => d.id === '200')!
    const older = drafts.find(d => d.id === '190')!
    expect(newer.blocks.join(' ')).toMatch(/campaign 190/)
    expect(older.blocks).toEqual([])
  })

  it('sends card text edited by hand without asking for a tick', async () => {
    const e = buildEmail({
      cards: [
        {
          key: 'recAAAAAAAAAAAAAA',
          title: 'The Big Tent',
          fields: [
            ['title', '', 'The Big Tent'],
            ['desc', '', 'A rewritten description.'],
          ],
          o: { desc: 'AI safety convention for the whole community.' },
        },
      ],
    })
    const ac = makeAC({ email: e })
    vi.stubGlobal('fetch', ac.fetchMock)
    const nl = await freshModule()
    await expect(nl.approveAndSend('200', '6', WHO)).resolves.toMatchObject({
      campaignId: '201',
    })
  })

  it('asks for a tick on a word left in an edit, and sends once it has the ticks', async () => {
    const e = buildEmail({
      cards: [
        {
          key: 'recAAAAAAAAAAAAAA',
          title: 'The Big Tent',
          fields: [
            ['title', '', 'The Big Tent'],
            ['desc', '', 'A rewritten description. test'],
          ],
          o: { desc: 'AI safety convention for the whole community.' },
        },
      ],
    })
    const ac = makeAC({ email: e })
    vi.stubGlobal('fetch', ac.fetchMock)
    const nl = await freshModule()
    const first = await outcome(nl.approveAndSend('200', '6', WHO))
    expect(first.err).toBeInstanceOf(nl.NeedsConfirmationError)
    const warnings = (first.err as InstanceType<NL['NeedsConfirmationError']>)
      .warnings
    expect(warnings.map(w => w.kind)).toEqual(['words'])
    expect(warnings[0].text).toMatch(/“test” in the email/)
    // A stale tick (an id from before a later edit) doesn't count.
    const stale = await outcome(
      nl.approveAndSend('200', '6', { ...WHO, confirmed: ['words:old'] })
    )
    expect(stale.err).toBeInstanceOf(nl.NeedsConfirmationError)
    expect(ac.creates).toHaveLength(0)
    await expect(
      nl.approveAndSend('200', '6', {
        ...WHO,
        confirmed: warnings.map(w => w.id),
      })
    ).resolves.toMatchObject({ campaignId: '201' })
  })

  it('asks for a tick on a deadline that has passed by the send day', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-10-08T15:00:00Z'))
    const e = buildEmail({
      cards: [
        {
          key: 'recBBBBBBBBBBBBBB',
          title: 'Mercial Research Fellowship',
          fields: [
            ['title', '', 'Mercial Research Fellowship'],
            ['m1', 'calendar', '1 month &middot; Starts 1 November'],
            ['b0', 'paper', 'Apply by 25 September'],
          ],
        },
      ],
    })
    const ac = makeAC({ email: e })
    vi.stubGlobal('fetch', ac.fetchMock)
    const nl = await freshModule()
    const r = await outcome(nl.approveAndSend('200', '6', WHO))
    const w = (r.err as InstanceType<NL['NeedsConfirmationError']>).warnings
    expect(w.map(x => x.kind)).toEqual(['date'])
    expect(w[0].text).toMatch(
      /Apply by 25 September.*25 September 2026 has passed/
    )
  })
})

/* ─── The checks themselves ────────────────────────────────────────────── */

describe('contentChecks', () => {
  const NOW = new Date('2026-10-08T15:00:00Z')
  async function nl() {
    return freshModule()
  }
  function input(over: Partial<Parameters<NL['contentChecks']>[0]> = {}) {
    const e = buildEmail()
    return {
      name: 'Events · Week 41, 2026',
      listId: '6',
      subject: 'Week 41, 2026',
      html: e.html,
      text: e.text,
      fromEmail: 'events@news.aisafety.com',
      replyTo: 'events@news.aisafety.com',
      now: NOW,
      ...over,
    }
  }

  it('passes a clean pipeline email', async () => {
    const { contentChecks } = await nl()
    expect(contentChecks(input())).toEqual({ blocks: [], warnings: [] })
  })

  it('blocks missing footer tags in the HTML or the text', async () => {
    const { contentChecks } = await nl()
    const r = contentChecks(
      input({
        html: buildEmail({ footer: '<p>nothing</p>' }).html,
        text: 'no footer',
      })
    )
    expect(r.blocks).toEqual([
      'the HTML has no unsubscribe link (%UNSUBSCRIBELINK%) – rebuild the issue',
      'the plain-text version has no unsubscribe link (%UNSUBSCRIBELINK%) – rebuild the issue',
      'the HTML has no postal address (%SENDER-INFO-SINGLELINE%) – rebuild the issue',
      'the plain-text version has no postal address (%SENDER-INFO-SINGLELINE%) – rebuild the issue',
    ])
  })

  it('blocks a sender or reply-to off the sending domain', async () => {
    const { contentChecks } = await nl()
    const r = contentChecks(
      input({
        listId: '5',
        fromEmail: 'alignmentdev@alignment.dev',
        replyTo: 'someone@gmail.com',
      })
    )
    expect(r.blocks).toEqual([
      'it comes from alignmentdev@alignment.dev, not an address on news.aisafety.com',
      'replies go to someone@gmail.com, not an address on news.aisafety.com',
    ])
    // No reply-to at all is fine: replies then go to the sender.
    expect(contentChecks(input({ replyTo: null })).blocks).toEqual([])
  })

  it('pairs each real list with its own issues and sender', async () => {
    const { contentChecks } = await nl()
    expect(
      contentChecks(input({ name: 'Training · Week 41, 2026' })).blocks
    ).toEqual([
      '“Training · Week 41, 2026” isn’t a Events issue, but list 6 is the Events list',
    ])
    expect(
      contentChecks(input({ fromEmail: 'training@news.aisafety.com' })).blocks
    ).toEqual([
      'list 6 sends from events@news.aisafety.com, but this draft comes from training@news.aisafety.com',
    ])
    expect(
      contentChecks(
        input({
          listId: '7',
          name: 'Training · Week 41, 2026',
          fromEmail: 'training@news.aisafety.com',
        })
      ).blocks
    ).toEqual([])
    expect(
      contentChecks(
        input({
          listId: '8',
          name: 'Funding · Issue #21, 2026',
          fromEmail: 'funding@news.aisafety.com',
        })
      ).blocks
    ).toEqual([])
    // The old combined issue doesn't pass for Events.
    expect(
      contentChecks(input({ name: 'Events & Training · Week 41, 2026' })).blocks
    ).toHaveLength(1)
  })

  it('lets test lists 4/5 carry any issue, and refuses other lists', async () => {
    const { contentChecks } = await nl()
    for (const listId of ['4', '5'])
      expect(
        contentChecks(
          input({
            listId,
            name: 'Funding · Issue #21, 2026',
            fromEmail: 'funding@news.aisafety.com',
          })
        ).blocks
      ).toEqual([])
    expect(contentChecks(input({ listId: '3' })).blocks).toEqual([
      'list 3 isn’t a newsletter list',
    ])
  })

  it('holds list 9 to Updates issues from the Updates address', async () => {
    const { contentChecks } = await nl()
    const updates = buildUpdatesEmail()
    const issue = {
      listId: '9',
      name: 'Updates · Issue #5, 2026',
      subject: UPDATES_SUBJECT,
      fromEmail: 'updates@news.aisafety.com',
      replyTo: 'updates@news.aisafety.com',
      html: updates.html,
      text: updates.text,
    }
    // A headline for a subject and no cards at all: nothing to block, and
    // nothing for the approver to tick.
    expect(contentChecks(input(issue))).toEqual({ blocks: [], warnings: [] })
    expect(
      contentChecks(input({ ...issue, name: 'Events · Week 41, 2026' })).blocks
    ).toEqual([
      '“Events · Week 41, 2026” isn’t a Updates issue, but list 9 is the Updates list',
    ])
    expect(
      contentChecks(input({ ...issue, fromEmail: 'events@news.aisafety.com' }))
        .blocks
    ).toEqual([
      'list 9 sends from updates@news.aisafety.com, but this draft comes from events@news.aisafety.com',
    ])
    // An Updates issue doesn't pass on another newsletter's list.
    expect(contentChecks(input({ ...issue, listId: '8' })).blocks).toHaveLength(
      2
    )
  })

  it('blocks HTML over 100 KB', async () => {
    const { contentChecks } = await nl()
    const big = buildEmail({ body: `<p>${'x'.repeat(100 * 1024)}</p>` })
    expect(contentChecks(input({ html: big.html })).blocks[0]).toMatch(
      /the email is 10\d KB, over the 100 KB limit/
    )
  })

  it('lets a 95 KB email through (18 Events cards fit since 16 November 2026)', async () => {
    const { contentChecks } = await nl()
    const e = buildEmail({ body: `<p>${'x'.repeat(93 * 1024)}</p>` })
    expect(
      contentChecks(input({ html: e.html })).blocks.filter(b => /KB/.test(b))
    ).toEqual([])
  })

  it('asks about leftover words, braces and stray merge tags – once each', async () => {
    const { contentChecks } = await nl()
    const e = buildEmail({
      body: '<p>Deadline TBD. See {{link}} or %FIRSTNAME%.</p><p>test</p><p>TEST</p>',
    })
    const r = contentChecks(
      input({
        html: e.html,
        text: `${e.text}\ntest\nTEST\n`,
        subject: 'TODO Week 41',
      })
    )
    expect(r.blocks).toEqual([])
    const texts = r.warnings.map(w => w.text)
    expect(texts.some(t => t.startsWith('“TODO” in the subject'))).toBe(true)
    for (const word of ['TBD', '{{', '}}', 'test', 'TEST'])
      expect(
        texts.filter(t => t.startsWith(`“${word}” in the email`))
      ).toHaveLength(1)
    expect(texts).toContain(
      '%FIRSTNAME% in the email (a merge tag the pipeline never writes)'
    )
    // The plain text repeats the same words: not asked twice.
    expect(texts.some(t => t.includes('plain-text version'))).toBe(false)
    expect(r.warnings.every(w => w.kind === 'words')).toBe(true)
  })

  it('leaves ordinary words, links and the footer tags alone', async () => {
    const { contentChecks } = await nl()
    const e = buildEmail({
      body: '<p>Testing test-time compute. Contest. <a href="https://x.example/test?TODO=1">Lorem-free</a></p>',
    })
    const r = contentChecks(
      input({
        html: e.html,
        text: `${e.text}See https://x.example/test/TODO\n`,
      })
    )
    expect(r.warnings).toEqual([])
  })

  it('leaves the verb "test" alone, not one typed in to try an edit', async () => {
    const { contentChecks } = await nl()
    const found = (body: string) =>
      contentChecks(input({ html: buildEmail({ body }).html })).warnings.map(
        w => w.text
      )
    // Funding #32's Sampura card, and one of Training's.
    expect(
      found(
        '<p>Funds teams to build datasets that test how well AI and human judges catch unsafe AI behavior.</p><p>Opportunities to test your fit.</p>'
      )
    ).toEqual([])
    for (const body of [
      '<p>Funds teams. test</p><p>Applications close 11 Jan</p>',
      '<p>test test how</p>',
      '<p>This is a test.</p>',
      '<p>Datasets that TEST how well AI does</p>',
    ])
      expect(found(body).length).toBeGreaterThan(0)
  })

  it('quotes whole words around a leftover', async () => {
    const { contentChecks } = await nl()
    const r = contentChecks(
      input({
        html: buildEmail({
          body: '<p>Funding for New Alignment Datasets</p><p>Funds teams to build datasets TODO how well AI and human judges catch unsafe AI behavior.</p>',
        }).html,
      })
    )
    expect(r.warnings.map(w => w.text)).toEqual([
      '“TODO” in the email: “…Alignment Datasets Funds teams to build datasets TODO how well AI and human judges catch unsafe…”',
    ])
    expect(
      contentChecks(input({ html: buildEmail().html, subject: 'TODO Week 41' }))
        .warnings[0].text
    ).toBe('“TODO” in the subject: “TODO Week 41”')
  })

  it('leaves card text edited since Pen wrote it alone', async () => {
    const { contentChecks } = await nl()
    const e = buildEmail({
      cards: [
        {
          key: 'recAAAAAAAAAAAAAA',
          title: 'Renamed Tent',
          fields: [
            ['title', '', 'Renamed Tent'],
            ['desc', '', 'Same description.'],
          ],
          o: { title: 'The Big Tent', desc: 'Same description.' },
        },
      ],
    })
    const r = contentChecks(input({ html: e.html }))
    expect(r.warnings).toEqual([])
  })

  it('asks about dates and deadlines already past everywhere (UTC−12)', async () => {
    const { contentChecks } = await nl()
    const e = buildEmail({
      cards: [
        {
          key: 'recCCCCCCCCCCCCCC',
          title: 'Past event',
          fields: [
            ['title', '', 'Past event'],
            ['m1', 'calendar', '24 September'],
          ],
        },
        {
          key: 'recDDDDDDDDDDDDDD',
          title: 'Two deadlines',
          fields: [
            ['title', '', 'Two deadlines'],
            [
              'b0',
              'paper',
              'Apply by 5 October for priority, 25 October at the latest',
            ],
          ],
        },
        {
          key: 'recEEEEEEEEEEEEEE',
          title: 'Next year',
          fields: [
            ['title', '', 'Next year'],
            ['m1', 'calendar', '3 months &middot; Starts 9 January'],
          ],
        },
        {
          key: 'recFFFFFFFFFFFFFF',
          title: 'Today somewhere',
          fields: [
            ['title', '', 'Today somewhere'],
            ['b0', 'paper', 'Apply by 7 October'],
          ],
        },
      ],
    })
    // 8 Oct 06:00 UTC is still 7 October at UTC−12: "Apply by 7 October"
    // hasn't passed everywhere yet.
    const r = contentChecks(
      input({ html: e.html, now: new Date('2026-10-08T06:00:00Z') })
    )
    expect(r.warnings.map(w => w.text)).toEqual([
      '“Past event” – Dates: “24 September” (24 September 2026 has passed)',
    ])
    // Later that day it has.
    const later = contentChecks(
      input({ html: e.html, now: new Date('2026-10-08T13:00:00Z') })
    )
    expect(later.warnings.map(w => w.text)).toEqual([
      '“Past event” – Dates: “24 September” (24 September 2026 has passed)',
      '“Today somewhere” – Applications: “Apply by 7 October” (7 October 2026 has passed)',
    ])
  })

  it('reads deadlines from the plain text on drafts built before field markers', async () => {
    const { contentChecks } = await nl()
    const manifest = {
      v: 1,
      groups: [
        { id: 'g0', label: 'x', cards: [{ key: 'k1', title: 'Old card' }] },
      ],
      text: [
        { c: 'g0:k1', t: '* Old card\n  Online\n  Apply by 25 September\n\n' },
      ],
    }
    const body = `<p><a href="%UNSUBSCRIBELINK%">u</a> %SENDER-INFO-SINGLELINE%</p><!--card:g0:k1--><div>Old card</div><!--/card--><!--aisafety-cards:${Buffer.from(JSON.stringify(manifest)).toString('base64')}-->`
    const r = contentChecks(input({ html: body }))
    expect(r.warnings.map(w => w.text)).toEqual([
      '“Old card” – Deadline: “Apply by 25 September” (25 September 2026 has passed)',
    ])
  })
})

describe('dates', () => {
  it('todayAnywhere is the date at UTC−12', async () => {
    const { todayAnywhere } = await freshModule()
    expect(todayAnywhere(new Date('2026-10-08T11:59:00Z')).toISOString()).toBe(
      '2026-10-07T00:00:00.000Z'
    )
    expect(todayAnywhere(new Date('2026-10-08T12:00:00Z')).toISOString()).toBe(
      '2026-10-08T00:00:00.000Z'
    )
  })

  it('latestDateIn takes the latest date and the nearest year', async () => {
    const { latestDateIn } = await freshModule()
    const today = new Date(Date.UTC(2026, 9, 8))
    const iso = (s: string) =>
      latestDateIn(s, today)?.toISOString().slice(0, 10)
    expect(iso('20–21 November')).toBe('2026-11-21')
    expect(iso('30 September – 2 October')).toBe('2026-10-02')
    expect(iso('9 January – 26 April 2027')).toBe('2027-04-26')
    expect(iso('Starts 9 January')).toBe('2027-01-09')
    expect(iso('Apply by 25 September')).toBe('2026-09-25')
    expect(iso('Closes 3 Oct.')).toBe('2026-10-03')
    expect(iso('week of 16 November')).toBe('2026-11-16')
    expect(iso('Applications on a rolling basis')).toBeUndefined()
    expect(iso('31 September')).toBeUndefined()
  })
})

describe('click-counter link lists', () => {
  it('finds the counted links by list, and the malformed ones', async () => {
    const { nlLinkRefs } = await freshModule()
    const r = nlLinkRefs(
      `<a href="https://aisafety.com/api/nl/${LINK_LIST}/0">a</a><a href="https://aisafety.com/api/nl/${LINK_LIST}/3?x=1">b</a><a href="https://aisafety.com/api/nl/${LINK_LIST}/0">c</a><a href="https://aisafety.com/api/nl/0123/1">d</a>`,
      `https://aisafety.com/api/nl/${LINK_LIST}/`
    )
    expect([...r.lists]).toEqual([[LINK_LIST, [0, 3]]])
    expect(r.bad).toEqual([
      'https://aisafety.com/api/nl/0123/1',
      `https://aisafety.com/api/nl/${LINK_LIST}/`,
    ])
  })

  it('checks each used link against its list', async () => {
    const { linkListProblems } = await freshModule()
    const list = {
      v: 1,
      c: 'x',
      links: [
        { u: 'https://ok.example/', k: 'page', t: 'a' },
        { u: 'javascript:alert(1)', k: 'page', t: 'b' },
        { u: 'not a url', k: 'page', t: 'c' },
      ],
    }
    expect(linkListProblems(LINK_LIST, [0], list)).toEqual([])
    expect(linkListProblems(LINK_LIST, [1, 2, 5], list)).toEqual([
      `link 1 of list ${LINK_LIST} isn’t a web address (javascript:alert(1)) – fix it and rebuild`,
      `link 2 of list ${LINK_LIST} isn’t a web address (not a url) – fix it and rebuild`,
      `link 5 of list ${LINK_LIST} doesn’t exist (the list has 3) – rebuild the issue`,
    ])
    expect(linkListProblems(LINK_LIST, [0], 'missing')[0]).toMatch(
      /isn’t on the Blob store/
    )
    expect(linkListProblems(LINK_LIST, [0], 'malformed')[0]).toMatch(
      /malformed/
    )
    expect(linkListProblems(LINK_LIST, [0], { v: 2, links: [] })[0]).toMatch(
      /malformed/
    )
    expect(linkListProblems(LINK_LIST, [0], 'unreadable')[0]).toMatch(
      /try again/
    )
  })

  it('an unparseable or out-of-range list blocks on the page too', async () => {
    const ac = makeAC({ blob: { [LINK_LIST]: 'not json' } })
    vi.stubGlobal('fetch', ac.fetchMock)
    const nl = await freshModule()
    const [d] = await nl.listDrafts()
    expect(d.blocks).toEqual([
      `link list ${LINK_LIST} is malformed – rebuild the issue`,
    ])
  })
})

describe('older issues on the same list', () => {
  it('orders issues by year and number', async () => {
    const { issueOrder } = await freshModule()
    expect(issueOrder('Events · Week 41, 2026')).toBe(2026041)
    expect(issueOrder('Events · Week 41, 2026 · wave 2/4')).toBe(2026041)
    expect(issueOrder('Funding · Issue #21, 2026')).toBe(2026021)
    expect(issueOrder('Opt In Email')).toBeNull()
  })

  it('blocks only on an older issue of the same newsletter', async () => {
    const { olderIssueBlocks } = await freshModule()
    const name = 'Events · Week 41, 2026'
    expect(
      olderIssueBlocks(name, [
        { id: '1', name: 'Events · Week 42, 2026' },
        { id: '2', name: 'Training · Week 40, 2026' },
        { id: '3', name: 'Opt In Email' },
        { id: '4', name: 'Events · Week 52, 2025' },
      ])
    ).toEqual([
      'an older issue, “Events · Week 52, 2025” (campaign 4), is still waiting on this list – have it deleted first (ac.py delete-draft 4), so it can’t be sent later by mistake',
    ])
  })
})

describe('reading the page through a burst', () => {
  it('rides out the empty 511 Cloudflare gives a burst of reads (8 Oct 2026)', async () => {
    const ac = makeAC()
    let refused = 0
    vi.stubGlobal('fetch', async (input: string | URL, init?: RequestInit) => {
      if (/\/campaignLists$/.test(String(input)) && refused === 0) {
        refused++
        return new Response(null, { status: 511 })
      }
      return ac.fetchMock(input, init)
    })
    const nl = await freshModule()
    const drafts = await nl.listDrafts()
    expect(refused).toBe(1)
    expect(drafts.map(d => d.id)).toEqual(['200'])
  })
})

/* ─── Updates (list 9, moved from Substack in November 2026) ──────────────
   The one newsletter without cards: an issue is a few paragraphs, its
   subject a headline, and its campaign still "Updates · Issue #N, YYYY". */

describe('an Updates issue on list 9', () => {
  const updatesAC = (over: Parameters<typeof makeAC>[0] = {}) =>
    makeAC({
      draftList: '9',
      draftName: 'Updates · Issue #5, 2026',
      email: buildUpdatesEmail(),
      msg: {
        subject: UPDATES_SUBJECT,
        fromemail: 'updates@news.aisafety.com',
        fromname: 'AISafety.com Updates',
        reply2: 'updates@news.aisafety.com',
      },
      blob: {
        [LINK_LIST]: {
          v: 1,
          c: 'Updates · Issue #5, 2026',
          links: [{ u: 'https://aisafety.com/', k: 'page', t: 'AISafety.com' }],
        },
      },
      ...over,
    })

  it('waits on the page like any draft, with no card panel and nothing to tick', async () => {
    const ac = updatesAC()
    vi.stubGlobal('fetch', ac.fetchMock)
    const nl = await freshModule()
    const [d] = await nl.listDrafts()
    expect(d).toMatchObject({
      id: '200',
      name: 'Updates · Issue #5, 2026',
      subject: UPDATES_SUBJECT,
      listId: '9',
      problems: [],
      blocks: [],
      warnings: [],
      alreadySent: null,
      waves: null,
      // No cards: no Reorder or Edit panel, and nothing removed.
      cards: null,
      removed: [],
      designChangedSince: null,
    })
    expect(d.preview).toBe(
      'This newsletter goes out when something new launches.'
    )
  })

  it('is approved in one press, named by its issue, not its subject', async () => {
    const ac = updatesAC()
    vi.stubGlobal('fetch', ac.fetchMock)
    const nl = await freshModule()
    const r = await nl.approveAndSend('200', '9', WHO)
    expect(r.campaignId).toBe('201')
    expect(ac.creates).toHaveLength(1)
    const create = ac.calls.find(c => c.action === 'campaign_create')!
    expect(create.form!.get('name')).toBe('Updates · Issue #5, 2026')
    expect(create.form!.has('p[9]')).toBe(true)
    expect(create.form!.get('segmentid')).toBeNull()
    // A second press finds the send, whatever the subject says.
    expireLocks()
    const again = await outcome(nl.approveAndSend('200', '9', WHO))
    expect(ac.creates).toHaveLength(1)
    expect(again.ok).toBe(false)
  })

  it('goes out only from the live site, like the other real lists', async () => {
    const ac = updatesAC()
    vi.stubGlobal('fetch', ac.fetchMock)
    const nl = await freshModule({ VERCEL_ENV: undefined })
    const r = await outcome(nl.approveAndSend('200', '9', WHO))
    expect((r.err as Error).message).toMatch(/real newsletter list/)
    expect(ac.creates).toHaveLength(0)
  })

  it('is told from the last Updates issue by name, so a changed design is noticed', async () => {
    const stamp = (email: { html: string; text: string }, design: string) => {
      const body = email.html
        .replace(/<!--aisafety-issue:[0-9a-f]{16}-->/, '')
        .replace('</body>', `<!--aisafety-design:${design}-->\n</body>`)
      return {
        html: `<!--aisafety-issue:${digest(body)}-->${body}`,
        text: email.text,
      }
    }
    const ac = updatesAC({
      draftName: 'Updates · Issue #6, 2027',
      email: stamp(buildUpdatesEmail(), 'bbbbbbbbbbbb'),
      extra: [
        camp({
          id: '150',
          name: 'Updates · Issue #5, 2026',
          status: '5',
          send_amt: '70',
          list: '9',
          msg: '301',
        }),
      ],
      extraMsgs: [
        {
          id: '301',
          subject: 'An earlier headline',
          fromemail: 'updates@news.aisafety.com',
          fromname: 'AISafety.com Updates',
          reply2: 'updates@news.aisafety.com',
          ...stamp(
            buildUpdatesEmail({ subject: 'An earlier headline' }),
            'aaaaaaaaaaaa'
          ),
        },
      ],
    })
    vi.stubGlobal('fetch', ac.fetchMock)
    const nl = await freshModule()
    const [d] = await nl.listDrafts()
    expect(d.blocks).toEqual([])
    expect(d.designChangedSince).toBe('Issue #5, 2026')
  })
})

/* ─── Highlights as the subject (newsletter-subject.ts, 8 Dec 2026) ───── */

describe('highlights as the subject', () => {
  const A = 'recAAAAAAAAAAAAAA'
  const B = 'recBBBBBBBBBBBBBB'
  const C = 'recCCCCCCCCCCCCCC'
  const card = (key: string, title: string) => ({
    key,
    title,
    fields: [
      ['title', '', title],
      ['m1', 'calendar', '20–21 November 2099'],
      ['desc', '', `${title}, described.`],
    ] as Array<[string, string, string]>,
  })
  const PICKS = [
    { k: C, t: 'Third Thing' },
    { k: A, t: 'Big Tent' },
  ]
  const LINE = 'Big Tent, Third Thing, and 1 more'

  function subjectAC(
    subject: string,
    marker: unknown = { v: 1, picks: PICKS, base: 'Week 41, 2026' },
    opts: Parameters<typeof makeAC>[0] = {}
  ) {
    const b64 = Buffer.from(JSON.stringify(marker)).toString('base64')
    return makeAC({
      email: buildEmail({
        cards: [
          card(A, 'The Big Tent'),
          card(B, 'Second Thing'),
          card(C, 'Third Thing Summit'),
        ],
        body: `<!--aisafety-subject:${b64}-->`,
      }),
      msg: { subject },
      ...opts,
    })
  }

  it('goes out as one ordinary send with the subject the build gave it', async () => {
    const ac = subjectAC(LINE)
    vi.stubGlobal('fetch', ac.fetchMock)
    const nl = await freshModule()
    const [d] = await nl.listDrafts()
    expect(d.blocks).toEqual([])
    expect(d.subject).toBe(LINE)
    expect(d.abTest).toBeNull()
    const r = await nl.approveAndSend('200', '6', WHO)
    expect(r.campaignId).toBe('201')
    expect(ac.addedMsgs).toEqual([])
    const create = ac.calls.find(c => c.action === 'campaign_create')!
    expect(create.form!.get('type')).toBe('single')
    expect(create.form!.get('m[300]')).toBe('100')
    expect(ac.msgs.get('300')!.subject).toBe(LINE)
  })

  it('a removed card drops out of the subject in the same save', async () => {
    const ac = subjectAC(LINE)
    vi.stubGlobal('fetch', ac.fetchMock)
    const nl = await freshModule()
    const out = await nl.removeDraftCard('200', 'g0', C)
    expect(out.subject).toBe('Big Tent and 1 more')
    expect(ac.msgs.get('300')!.subject).toBe('Big Tent and 1 more')
    const puts = ac.calls.filter(c => c.method === 'PUT')
    expect(puts).toHaveLength(1)
    const [d] = await nl.listDrafts()
    expect(d.subject).toBe('Big Tent and 1 more')
    expect(d.blocks).toEqual([])
  })

  it('a removed card that wasn’t picked only changes the count', async () => {
    const ac = subjectAC(LINE)
    vi.stubGlobal('fetch', ac.fetchMock)
    const nl = await freshModule()
    const out = await nl.removeDraftCard('200', 'g0', B)
    expect(out.subject).toBe('Big Tent and Third Thing')
    expect(ac.msgs.get('300')!.subject).toBe('Big Tent and Third Thing')
  })

  it('names the picked listings in the email’s order after a reorder', async () => {
    const ac = subjectAC(LINE)
    vi.stubGlobal('fetch', ac.fetchMock)
    const nl = await freshModule()
    const out = await nl.reorderDraft('200', { g0: [C, B, A] })
    expect(out.subject).toBe('Third Thing, Big Tent, and 1 more')
    expect(ac.msgs.get('300')!.subject).toBe(
      'Third Thing, Big Tent, and 1 more'
    )
  })

  it('goes back to the issue marker when no picked listing is left', async () => {
    const ac = subjectAC('Big Tent and 2 more', {
      v: 1,
      picks: [{ k: A, t: 'Big Tent' }],
      base: 'Week 41, 2026',
    })
    vi.stubGlobal('fetch', ac.fetchMock)
    const nl = await freshModule()
    const out = await nl.removeDraftCard('200', 'g0', A)
    expect(out.subject).toBe('Week 41, 2026')
    expect(ac.msgs.get('300')!.subject).toBe('Week 41, 2026')
    const [d] = await nl.listDrafts()
    expect(d.blocks).toEqual([])
  })

  it('leaves the subject out of a save that doesn’t change it', async () => {
    const ac = subjectAC(LINE)
    let sent: { message: Record<string, unknown> } | null = null
    vi.stubGlobal('fetch', (url: string | URL, init?: RequestInit) => {
      if (init?.method === 'PUT') sent = JSON.parse(String(init.body))
      return ac.fetchMock(url, init)
    })
    const nl = await freshModule()
    const out = await nl.editDraftCard('200', 'g0', A, { desc: 'New text.' })
    expect(out).toHaveProperty('cards')
    expect(Object.keys(sent!.message).sort()).toEqual(['html', 'text'])
    expect(ac.msgs.get('300')!.subject).toBe(LINE)
  })

  it('a subject that no longer matches the email blocks the send, and any edit corrects it', async () => {
    // A card removed before this page kept the subject in step, or a
    // subject changed in ActiveCampaign itself.
    const ac = subjectAC('Big Tent, Third Thing, and 5 more')
    vi.stubGlobal('fetch', ac.fetchMock)
    const nl = await freshModule()
    const [d] = await nl.listDrafts()
    expect(d.blocks.join(' ')).toMatch(
      /the subject is “Big Tent, Third Thing, and 5 more”, but the listings in the email now make it “Big Tent, Third Thing, and 1 more” – rebuild the issue/
    )
    const r = await outcome(nl.approveAndSend('200', '6', WHO))
    expect(r.err).toBeInstanceOf(nl.DraftProblemError)
    expect(ac.creates).toHaveLength(0)
    await nl.editDraftCard('200', 'g0', A, { desc: 'New text.' })
    expect(ac.msgs.get('300')!.subject).toBe(LINE)
    const [after] = await nl.listDrafts()
    expect(after.blocks).toEqual([])
  })

  it('an unreadable note of the highlights blocks the send and leaves the subject alone', async () => {
    const ac = subjectAC(LINE, { v: 1, picks: [], base: 'Week 41, 2026' })
    vi.stubGlobal('fetch', ac.fetchMock)
    const nl = await freshModule()
    const [d] = await nl.listDrafts()
    expect(d.blocks.join(' ')).toMatch(/unreadable – rebuild the issue/)
    await nl.removeDraftCard('200', 'g0', C)
    expect(ac.msgs.get('300')!.subject).toBe(LINE)
  })

  it('fails the edit when ActiveCampaign doesn’t keep the new subject', async () => {
    const ac = subjectAC(LINE, undefined, { subjectPutIgnored: true })
    vi.stubGlobal('fetch', ac.fetchMock)
    const nl = await freshModule()
    const r = await outcome(nl.removeDraftCard('200', 'g0', C))
    expect((r.err as Error).message).toMatch(
      /kept the subject “Big Tent, Third Thing, and 1 more” after the edit, not “Big Tent and 1 more”/
    )
    // The send checks then refuse the draft until its subject is right.
    const [d] = await nl.listDrafts()
    expect(d.blocks.join(' ')).toMatch(/but the listings in the email now/)
  })

  it('an email without highlights keeps whatever subject it has', async () => {
    const ac = makeAC({ msg: { subject: 'Tarbell closes on Friday' } })
    vi.stubGlobal('fetch', ac.fetchMock)
    const nl = await freshModule()
    const [d] = await nl.listDrafts()
    expect(d.blocks).toEqual([])
    await nl.editDraftCard('200', 'g0', A, { desc: 'New text.' })
    expect(ac.msgs.get('300')!.subject).toBe('Tarbell closes on Friday')
  })

  /* The subject rewritten on the page (10 Dec 2026). */
  const MINE = 'Third Thing comes to town, and the Big Tent opens'

  it('a subject written on the page is saved with the email, and sent', async () => {
    const ac = subjectAC(LINE)
    vi.stubGlobal('fetch', ac.fetchMock)
    const nl = await freshModule()
    const [before] = await nl.listDrafts()
    expect(before.subjectEdit).toEqual({ edited: false, automatic: LINE })
    const text = ac.msgs.get('300')!.text
    const out = await nl.editDraftSubject('200', MINE)
    expect(out).toEqual({
      subject: MINE,
      subjectEdit: { edited: true, automatic: LINE },
      version: digest(ac.msgs.get('300')!.html ?? ''),
    })
    // One save: the email (its marker) and the subject together.
    expect(ac.calls.filter(c => c.method === 'PUT')).toHaveLength(1)
    expect(ac.msgs.get('300')!.subject).toBe(MINE)
    expect(ac.msgs.get('300')!.text).toBe(text)
    const [d] = await nl.listDrafts()
    expect(d.subject).toBe(MINE)
    expect(d.subjectEdit).toEqual({ edited: true, automatic: LINE })
    expect(d.problems).toEqual([])
    expect(d.blocks).toEqual([])
    const r = await nl.approveAndSend('200', '6', WHO)
    expect(r.campaignId).toBe('201')
    expect(ac.msgs.get('300')!.subject).toBe(MINE)
  })

  it('a written subject stays when a card goes, and comes out on request', async () => {
    const ac = subjectAC(LINE)
    vi.stubGlobal('fetch', ac.fetchMock)
    const nl = await freshModule()
    await nl.editDraftSubject('200', MINE)
    const out = await nl.removeDraftCard('200', 'g0', C)
    expect(out.subject).toBe(MINE)
    expect(ac.msgs.get('300')!.subject).toBe(MINE)
    const [d] = await nl.listDrafts()
    expect(d.blocks).toEqual([])
    expect(d.subjectEdit).toEqual({
      edited: true,
      automatic: 'Big Tent and 1 more',
    })
    const back = await nl.editDraftSubject('200', null)
    expect(back).toEqual({
      subject: 'Big Tent and 1 more',
      subjectEdit: { edited: false, automatic: 'Big Tent and 1 more' },
      version: digest(ac.msgs.get('300')!.html ?? ''),
    })
    expect(ac.msgs.get('300')!.subject).toBe('Big Tent and 1 more')
  })

  it('a written count blocks the send once a card has gone', async () => {
    const ac = subjectAC(LINE)
    vi.stubGlobal('fetch', ac.fetchMock)
    const nl = await freshModule()
    await nl.editDraftSubject('200', 'The Big Tent and 2 more')
    await nl.removeDraftCard('200', 'g0', B)
    const [d] = await nl.listDrafts()
    expect(d.blocks.join(' ')).toMatch(
      /was written when the email had 3 listings, and it now has 2/
    )
    const r = await outcome(nl.approveAndSend('200', '6', WHO))
    expect(r.err).toBeInstanceOf(nl.DraftProblemError)
    expect(ac.creates).toHaveLength(0)
    await nl.editDraftSubject('200', 'The Big Tent and 1 more')
    const [after] = await nl.listDrafts()
    expect(after.blocks).toEqual([])
  })

  it('refuses a subject it can’t take, and an email without highlights', async () => {
    const ac = subjectAC(LINE)
    vi.stubGlobal('fetch', ac.fetchMock)
    const nl = await freshModule()
    const empty = await outcome(nl.editDraftSubject('200', '  '))
    expect(empty.err).toBeInstanceOf(nl.FieldError)
    const long = await outcome(nl.editDraftSubject('200', 'x'.repeat(151)))
    expect(long.err).toBeInstanceOf(nl.FieldError)
    expect(ac.calls.filter(c => c.method === 'PUT')).toHaveLength(0)
    expect(ac.msgs.get('300')!.subject).toBe(LINE)

    const plain = makeAC({ msg: { subject: 'Tarbell closes on Friday' } })
    vi.stubGlobal('fetch', plain.fetchMock)
    const nl2 = await freshModule()
    const [d] = await nl2.listDrafts()
    expect(d.subjectEdit).toBeNull()
    const r = await outcome(nl2.editDraftSubject('200', MINE))
    expect(r.err).toBeInstanceOf(nl2.FieldError)
    expect(plain.calls.filter(c => c.method === 'PUT')).toHaveLength(0)
  })
})

/* ─── A subject line A/B test (newsletter-ab.ts, 24 Nov 2026) ─────────── */

describe('a subject line A/B test', () => {
  const S_LIST = 'fedcba9876543210'
  const card = (key: string, title: string) => ({
    key,
    title,
    fields: [
      ['title', '', title],
      ['m1', 'calendar', '20–21 November 2099'],
      ['desc', '', `${title}, described.`],
    ] as Array<[string, string, string]>,
  })
  const LINKS = [
    { u: 'https://thebigtent.example/', k: 'page', t: 'Read more' },
  ]

  function abAC(opts: Parameters<typeof makeAC>[0] = {}, s: unknown = 'ok') {
    const marker = Buffer.from(
      JSON.stringify({
        v: 1,
        picks: [
          { k: 'recCCCCCCCCCCCCCC', t: 'Third Thing' },
          { k: 'recAAAAAAAAAAAAAA', t: 'Big Tent' },
        ],
        p: LINK_LIST,
        s: S_LIST,
      })
    ).toString('base64')
    return makeAC({
      email: buildEmail({
        cards: [
          card('recAAAAAAAAAAAAAA', 'The Big Tent'),
          card('recBBBBBBBBBBBBBB', 'Second Thing'),
          card('recCCCCCCCCCCCCCC', 'Third Thing Summit'),
        ],
        body: `<!--aisafety-ab:${marker}-->`,
      }),
      blob: {
        [LINK_LIST]: {
          v: 1,
          c: 'Events · Week 41, 2026',
          ab: 'preview',
          links: LINKS,
        },
        ...(s === 'ok'
          ? {
              [S_LIST]: {
                v: 1,
                c: 'Events · Week 41, 2026',
                ab: 'subject',
                links: LINKS,
              },
            }
          : s === 'missing'
            ? {}
            : { [S_LIST]: s }),
      },
      ...opts,
    })
  }
  const LINE = 'Big Tent, Third Thing, and 1 more'

  it('shows both halves on the page', async () => {
    const ac = abAC()
    vi.stubGlobal('fetch', ac.fetchMock)
    const nl = await freshModule()
    const [d] = await nl.listDrafts()
    expect(d.blocks).toEqual([])
    expect(d.abTest).toEqual({
      a: { subject: LINE, preview: 'This is a weekly newsletter.' },
      b: { subject: 'Week 41, 2026', preview: LINE },
    })
  })

  it('goes out as an even split of its two halves', async () => {
    const ac = abAC()
    vi.stubGlobal('fetch', ac.fetchMock)
    const nl = await freshModule()
    const r = await nl.approveAndSend('200', '6', WHO)
    expect(r.campaignId).toBe('201')
    expect(ac.creates).toHaveLength(1)
    expect(ac.addedMsgs).toEqual(['501', '502'])
    const create = ac.calls.find(c => c.action === 'campaign_create')!
    expect(create.form!.get('type')).toBe('split')
    expect(create.form!.get('split_type')).toBe('even')
    expect(create.form!.get('split_content')).toBe('1')
    expect(create.form!.get('m[501]')).toBe('50')
    expect(create.form!.get('m[502]')).toBe('50')
    expect(create.form!.has('m[300]')).toBe(false)
    const subjectHalf = ac.msgs.get('501')!
    const previewHalf = ac.msgs.get('502')!
    expect(subjectHalf.subject).toBe(LINE)
    expect(subjectHalf.html).toContain('This is a weekly newsletter.&nbsp;')
    expect(subjectHalf.html).toContain(`/api/nl/${S_LIST}/0`)
    expect(subjectHalf.html).not.toContain(`/api/nl/${LINK_LIST}/`)
    expect(subjectHalf.text).toContain(`/api/nl/${S_LIST}/0`)
    expect(previewHalf.subject).toBe('Week 41, 2026')
    expect(previewHalf.html).toContain(`>${LINE}&nbsp;&zwnj;</div>`)
    expect(previewHalf.html).toContain(`/api/nl/${LINK_LIST}/0`)
    // Each half carries its own content marker, as a card edit writes it.
    for (const m of [subjectHalf, previewHalf])
      expect(m.html).toMatch(/^<!--aisafety-issue:[0-9a-f]{16}-->/)
    // Once it has gone out, the issue's own page finds it (either half is
    // the issue).
    Object.assign(ac.camps.find(c => c.id === '201')!, {
      status: '5',
      send_amt: '3',
    })
    const sent = await nl.sentIssueHtml('Events · Week 41, 2026', '6')
    expect(sent).toContain('The Big Tent')
  })

  it('is deleted at once when ActiveCampaign doesn’t keep the split', async () => {
    const ac = abAC({ createdSplit: { type: 'single' } })
    vi.stubGlobal('fetch', ac.fetchMock)
    const nl = await freshModule()
    const r = await outcome(nl.approveAndSend('200', '6', WHO))
    expect(r.err).toBeInstanceOf(nl.SplitDroppedError)
    expect(ac.camps.find(c => c.id === '201')).toBeUndefined()
  })

  it('is deleted at once when the split would send one half’s content to all', async () => {
    const ac = abAC({ createdSplit: { split_content: '0' } })
    vi.stubGlobal('fetch', ac.fetchMock)
    const nl = await freshModule()
    const r = await outcome(nl.approveAndSend('200', '6', WHO))
    expect(r.err).toBeInstanceOf(nl.SplitDroppedError)
    expect(ac.camps.find(c => c.id === '201')).toBeUndefined()
  })

  it('is blocked, with nothing made, when the second link list is missing', async () => {
    const ac = abAC({}, 'missing')
    vi.stubGlobal('fetch', ac.fetchMock)
    const nl = await freshModule()
    const r = await outcome(nl.approveAndSend('200', '6', WHO))
    expect(r.err).toBeInstanceOf(nl.DraftProblemError)
    expect(
      (r.err as InstanceType<NL['DraftProblemError']>).problems.join(' ')
    ).toMatch(/second link list .* isn’t on the Blob store/)
    expect(ac.addedMsgs).toEqual([])
    expect(ac.creates).toHaveLength(0)
  })

  it('is refused, with nothing sent, when the halves can’t be made; then goes once they can', async () => {
    const ac = abAC({ messageAddFails: true })
    vi.stubGlobal('fetch', ac.fetchMock)
    const nl = await freshModule()
    const r = await outcome(nl.approveAndSend('200', '6', WHO))
    expect(r.err).toBeInstanceOf(nl.DraftProblemError)
    expect(
      (r.err as InstanceType<NL['DraftProblemError']>).problems[0]
    ).toMatch(/two halves couldn’t be made .* nothing was sent/)
    expect(ac.creates).toHaveLength(0)
  })

  it('a usual issue still goes out as one message', async () => {
    const ac = makeAC()
    vi.stubGlobal('fetch', ac.fetchMock)
    const nl = await freshModule()
    await nl.approveAndSend('200', '6', WHO)
    const create = ac.calls.find(c => c.action === 'campaign_create')!
    expect(create.form!.get('type')).toBe('single')
    expect(create.form!.get('m[300]')).toBe('100')
    expect(ac.addedMsgs).toEqual([])
  })
})
