import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  buildEmail,
  digest,
  freshModule,
  kv,
  makeAC,
  outcome,
  resetKv,
} from './__fixtures__/fake-ac'

// Two people on /admin/newsletter at once (newsletter-live.ts), against the
// pretend ActiveCampaign and Upstash. Nothing here touches the network.
vi.mock('@upstash/redis', async () => ({
  Redis: (await import('./__fixtures__/fake-ac')).FakeRedis,
}))
vi.mock('@vercel/blob', async () => ({
  put: (await import('./__fixtures__/fake-ac')).fakeBlobPut,
}))
vi.mock('@/lib/admin/auth', () => ({ canViewNewsletter: async () => true }))

const A = 'recAAAAAAAAAAAAAA'
const B = 'recBBBBBBBBBBBBBB'
const C = 'recCCCCCCCCCCCCCC'

function threeCards() {
  const card = (key: string, title: string) => ({
    key,
    title,
    fields: [
      ['title', '', title],
      ['desc', '', `${title}, described.`],
    ] as Array<[string, string, string]>,
  })
  const ac = makeAC({
    email: buildEmail({
      cards: [card(A, 'One'), card(B, 'Two'), card(C, 'Three')],
    }),
  })
  vi.stubGlobal('fetch', ac.fetchMock)
  return ac
}

const stamped = (html: string) => {
  const body = html.replace(/<!--aisafety-issue:[0-9a-f]{16}-->/, '')
  return `<!--aisafety-issue:${digest(body)}-->${body}`
}

const env = { ...process.env }
beforeEach(() => {
  resetKv()
  vi.stubEnv('BLOB_READ_WRITE_TOKEN', 'fake-blob-token')
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  process.env = { ...env }
})

describe('edits to one draft take turns', () => {
  it('keeps both of two edits made at the same moment', async () => {
    const ac = threeCards()
    const nl = await freshModule()
    await Promise.all([
      nl.editDraftCard('200', 'g0', A, { title: 'Edited by one' }),
      nl.editDraftCard('200', 'g0', B, { title: 'Edited by the other' }),
      nl.reorderDraft('200', { g0: [C, A, B] }),
    ])
    const [d] = await nl.listDrafts()
    expect(d.cards![0].cards.map(c => c.title)).toEqual([
      'Three',
      'Edited by one',
      'Edited by the other',
    ])
    expect(d.problems).toEqual([])
    expect(d.version).toBe(digest(ac.msgs.get('300')!.html ?? ''))
    // Nobody is left holding the draft.
    expect([...kv.data.keys()].filter(k => k.includes('edit-lock'))).toEqual([])
  })

  it('leaves the sections a reorder doesn’t name as they are, in the text too', async () => {
    const fixture = JSON.parse(
      readFileSync(
        'src/lib/admin/__fixtures__/newsletter-section-remove.json',
        'utf8'
      )
    ) as { input: string }
    const ac = makeAC({ email: { html: stamped(fixture.input), text: '' } })
    vi.stubGlobal('fetch', ac.fetchMock)
    const nl = await freshModule()
    const [d] = await nl.listDrafts()
    const [one, two] = d.cards!.filter(g => g.cards.length > 1)
    const turned = (g: typeof one) => g.cards.map(c => c.key).reverse()
    await nl.reorderDraft('200', { [one.id]: turned(one) })
    const { cards } = await nl.reorderDraft('200', { [two.id]: turned(two) })
    const keysIn = (id: string) =>
      cards.find(g => g.id === id)!.cards.map(c => c.key)
    expect(keysIn(one.id)).toEqual(turned(one))
    expect(keysIn(two.id)).toEqual(turned(two))
    const text = ac.msgs.get('300')!.text ?? ''
    for (const g of [one, two]) {
      const at = [...g.cards].reverse().map(c => text.indexOf(c.title))
      expect(at.every(i => i >= 0)).toBe(true)
      expect(at).toEqual([...at].sort((a, b) => a - b))
    }
  })

  it('lets go after an edit that fails', async () => {
    threeCards()
    const nl = await freshModule()
    const r = await outcome(nl.reorderDraft('200', { g0: [A] }))
    expect(r.err).toBeInstanceOf(nl.ReorderError)
    await nl.reorderDraft('200', { g0: [B, A, C] })
  })

  it('gives up with EditBusyError when its turn doesn’t come', async () => {
    threeCards()
    await freshModule()
    const { EditBusyError, inTurn } = await import('./newsletter-live')
    kv.data.set('aisafety:newsletter:edit-lock:200', 'someone else')
    const r = await outcome(inTurn('200', async () => 'done', 10))
    expect(r.err).toBeInstanceOf(EditBusyError)
    // Another draft isn't held up, and the other edit keeps its turn.
    expect(await inTurn('201', async () => 'done', 10)).toBe('done')
    expect(kv.data.get('aisafety:newsletter:edit-lock:200')).toBe(
      'someone else'
    )
  })
})

describe('GET /api/admin/newsletter/live', () => {
  async function ask(q: Record<string, string>) {
    const { NextRequest } = await import('next/server')
    const { GET } = await import('@/app/api/admin/newsletter/live/route')
    const res = await GET(
      new NextRequest(
        `https://aisafety.com/api/admin/newsletter/live?${new URLSearchParams(q)}`
      )
    )
    return { status: res.status, body: await res.json() }
  }

  it('says nothing changed without reading ActiveCampaign, then hands over an edit made elsewhere', async () => {
    const ac = threeCards()
    const nl = await freshModule()
    const [before] = await nl.listDrafts()
    const mine = { draft: '200', m: '300', have: before.version }

    ac.calls.length = 0
    expect((await ask(mine)).body).toEqual({ changed: false })
    expect(ac.calls).toEqual([])

    const edit = await nl.reorderDraft('200', { g0: [C, A, B] })
    ac.calls.length = 0
    const { body } = await ask(mine)
    expect(body.changed).toBe(true)
    expect(body.noted).toBe(edit.version)
    expect(body.content.version).toBe(edit.version)
    expect(body.content.cards).toEqual(edit.cards)
    expect(ac.calls).toHaveLength(1)

    // Up to date again, so ActiveCampaign is left alone.
    ac.calls.length = 0
    expect((await ask({ ...mine, have: edit.version })).body).toEqual({
      changed: false,
    })
    expect(ac.calls).toEqual([])
  })

  it('reads a draft rebuilt outside the page once, not every few seconds', async () => {
    const ac = threeCards()
    const nl = await freshModule()
    const edit = await nl.reorderDraft('200', { g0: [C, A, B] })
    // The page has the rebuild's version, which no edit on the page noted.
    const page = { draft: '200', m: '300', have: 'f'.repeat(16) }
    const { body } = await ask(page)
    expect(body).toMatchObject({ changed: true, noted: edit.version })
    ac.calls.length = 0
    expect((await ask({ ...page, seen: body.noted })).body).toEqual({
      changed: false,
    })
    expect(ac.calls).toEqual([])
  })

  it('refuses a question it can’t read', async () => {
    await freshModule()
    expect((await ask({ draft: '200', m: '300', have: 'x' })).status).toBe(400)
    expect(
      (await ask({ draft: 'x', m: '300', have: 'f'.repeat(16) })).status
    ).toBe(400)
  })
})
