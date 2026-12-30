import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

// POST /api/admin/queue for each Queue mode, with the session and the
// Queue's writes replaced: someone whose decisions Bryce checks first can
// only suggest them, the rest of the page works for them as before, and a
// decision by someone with full edit on a suggested item is checked first.
// The check itself (requireSuggestionSeen) is the real one.

const h = vi.hoisted(() => ({
  email: 'someone@example.com',
  mode: 'suggest' as 'edit' | 'suggest' | 'choose' | 'view' | null,
  item: null as Record<string, unknown> | null,
  calls: [] as { fn: string; args: unknown[]; as: string | null }[],
  // What the page sent for each check of an addition's record
  // (requireRecordShown), and whether the record has moved since.
  recordChecks: [] as unknown[],
  recordMoved: false,
  // What a read of a record for the page answers (readTarget).
  target: null as Record<string, unknown> | null,
  targetReads: [] as unknown[][],
  // Who a note may go to (queueTeammates).
  teammates: ['Rob Grayson'] as string[],
  // What was sent to the picture store (storeNotePictures).
  stored: [] as string[][],
}))

vi.mock('next/cache', () => ({
  revalidateTag: vi.fn(),
  revalidatePath: vi.fn(),
  unstable_cache: (fn: unknown) => fn,
}))
vi.mock('@/lib/admin/auth', () => ({
  queueMode: async () => h.mode,
  canViewQueue: async () => h.mode !== null,
  canWorkQueue: async () => h.mode !== null && h.mode !== 'view',
  currentAdmin: async () => ({
    name: h.mode === 'suggest' || h.mode === 'choose' ? 'Rob Grayson' : 'Bryce',
    email: h.email,
  }),
}))
vi.mock('@/lib/admin/queue-map', () => ({ mapForStrip: vi.fn() }))
vi.mock('@/lib/admin/queue-note-store', () => ({
  storeNotePictures: async (sent: string[]) => {
    if (sent.length) h.stored.push(sent)
    return sent.map(() => STORED)
  },
}))
vi.mock('@/lib/admin/users', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/admin/users')>()),
  queueTeammates: async () => h.teammates,
}))
vi.mock('@/lib/admin/queue', async importOriginal => {
  const real = await importOriginal<typeof import('@/lib/admin/queue')>()
  const { actorEmail } = await import('@/lib/admin/queue-actor')
  const spy =
    (fn: string) =>
    async (...args: unknown[]) => {
      // Whose request it runs in: the address its History entry would carry.
      h.calls.push({ fn, args, as: actorEmail() })
      // Screenshots are stored by the action once its checks pass: here,
      // as it is called.
      const last = args[args.length - 1]
      if (typeof last === 'function') {
        h.calls[h.calls.length - 1].args = [
          ...args.slice(0, -1),
          await (last as () => Promise<string[]>)(),
        ]
      }
      return fn === 'undoItem' ? [] : undefined
    }
  return {
    ...real,
    getQueueItem: async () => h.item,
    // The check of an addition's record against what the page showed: the
    // real one reads Airtable (tested in queue.test.ts); here, when the
    // route asks it and what it does with its answer.
    requireRecordShown: async (item: { type?: string }, sent: unknown) => {
      if (item.type !== 'Add') return
      h.recordChecks.push(sent)
      if (h.recordMoved) {
        throw new real.QueueError(
          'The listing was updated just before you pressed. Have another look.',
          412
        )
      }
    },
    readTarget: async (...args: unknown[]) => {
      h.targetReads.push(args)
      return h.target
    },
    acceptItem: spy('acceptItem'),
    rejectItem: spy('rejectItem'),
    deleteItem: spy('deleteItem'),
    laterItem: spy('laterItem'),
    waitItem: spy('waitItem'),
    undoItem: spy('undoItem'),
    fixItem: spy('fixItem'),
    saveEdits: spy('saveEdits'),
    suggestItem: spy('suggestItem'),
    withdrawItem: spy('withdrawItem'),
    askItem: spy('askItem'),
    answerItem: spy('answerItem'),
    sendBackItem: spy('sendBackItem'),
    keepNote: spy('keepNote'),
    noteForItem: spy('noteForItem'),
    flagItem: spy('flagItem'),
    unflagItem: spy('unflagItem'),
  }
})

import { GET, POST } from './route'
import { ROOT_ADMINS } from '@/lib/admin/users'
import { makePrint } from '@/lib/admin/queue-suggest'
import { RULE_CHAT_BY } from '@/lib/admin/queue-rule-edits'

const PRINT = makePrint({
  verdict: 'Publish',
  changes: null,
  table: 'tblXbN9swwldwq8f7',
  record: 'recLISTING0000001',
  edits: null,
  reply: null,
})
const AT = '2026-11-30T03:00:00.000Z'
// A screenshot as the page sends it, and its link once stored.
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47]).toString('base64')
const STORED = `https://abc123.public.blob.vercel-storage.com/queue/notes/${'a'.repeat(32)}.png`

async function post(
  body: Record<string, unknown>,
  // As the page sends it.
  headers: Record<string, string> = { 'Content-Type': 'application/json' }
) {
  const res = await POST(
    new NextRequest('http://localhost/api/admin/queue', {
      method: 'POST',
      headers,
      body: JSON.stringify({ id: 'recQUEUEROW000001', ...body }),
    })
  )
  return {
    status: res.status,
    body: (await res.json()) as { error?: string },
  }
}
const called = () => h.calls.map(c => c.fn)

beforeEach(() => {
  h.calls = []
  h.stored = []
  h.recordChecks = []
  h.recordMoved = false
  h.target = null
  h.targetReads = []
  h.email = 'someone@example.com'
  h.mode = 'suggest'
  h.item = {
    id: 'recQUEUEROW000001',
    title: 'AI Safety Forum',
    type: 'Add',
    status: 'Pending',
    forBryce: null,
    print: PRINT,
  }
})

describe('with "Bryce checks first"', () => {
  it('refuses every decision sent as itself, and writes nothing', async () => {
    for (const action of [
      'accept',
      'reject',
      'delete',
      'later',
      'answer',
      'sendBack',
      'note',
    ]) {
      const r = await post({ action })
      expect(r.status).toBe(403)
    }
    // A note kept on the item too: Ask Bryce is theirs.
    expect(
      (await post({ action: 'note', note: 'Mine', keep: true })).status
    ).toBe(403)
    expect(called()).toEqual([])
    // Saying plainly that nothing happened: an old tab must not read it as
    // a suggestion saved.
    expect((await post({ action: 'accept' })).body.error).toBe(
      'Bryce checks your decisions first, so nothing was decided. Reload the page, then send it as a suggestion.'
    )
  })

  it('saves a suggestion, with what the decision would take', async () => {
    const r = await post({
      action: 'suggest',
      did: 'reject',
      reason: 'Not about AI safety',
      rejectReply: 'Sorry',
      edits: { Name: 'X' },
    })
    expect(r.status).toBe(200)
    expect(called()).toEqual(['suggestItem'])
    expect(h.calls[0].args[1]).toMatchObject({
      did: 'reject',
      reason: 'Not about AI safety',
      rejectReply: 'Sorry',
      edits: { Name: 'X' },
    })
    expect(h.calls[0].args[2]).toBe('Rob Grayson')
    expect((await post({ action: 'suggest', did: 'publish' })).status).toBe(400)
  })

  it('works the rest of the page as before', async () => {
    await post({ action: 'wait', on: true })
    await post({ action: 'undo' })
    await post({ action: 'fix', edits: { Name: 'Y' } })
    await post({ action: 'edit', edits: { Name: 'Z' }, keys: ['Name'] })
    await post({ action: 'withdraw' })
    await post({ action: 'ask', question: 'In scope?' })
    expect(called()).toEqual([
      'waitItem',
      'undoItem',
      'fixItem',
      'saveEdits',
      'withdrawItem',
      'askItem',
    ])
    // Edits say who is saving, so their own suggestion can lock the item.
    expect(h.calls[3].args[4]).toEqual({ by: 'Rob Grayson', checkFirst: true })
    // Taking back: only their own.
    expect(h.calls[4].args[2]).toBe(false)
  })

  it('asks with screenshots too', async () => {
    const r = await post({
      action: 'ask',
      question: 'This logo?',
      pictures: [{ data: PNG }, { data: PNG }],
    })
    expect(r.status).toBe(200)
    expect(h.stored).toEqual([[PNG, PNG]])
    expect(h.calls[0]).toMatchObject({ fn: 'askItem' })
    expect(h.calls[0].args.slice(1)).toEqual([
      'This logo?',
      'Rob Grayson',
      [STORED, STORED],
    ])
  })
})

describe('with "Bryce checks when asked"', () => {
  beforeEach(() => {
    h.mode = 'choose'
  })
  const suggestion = {
    kind: 'suggest',
    by: 'Rob Grayson',
    at: AT,
    did: 'accept',
    print: PRINT,
  }

  it('decides, in their own name', async () => {
    for (const action of ['accept', 'reject', 'delete', 'later']) {
      expect((await post({ action })).status).toBe(200)
    }
    expect(called()).toEqual([
      'acceptItem',
      'rejectItem',
      'deleteItem',
      'laterItem',
    ])
    expect(h.calls[1].args).toContain('Rob Grayson')
  })

  it('has one checked first by suggesting it', async () => {
    const r = await post({
      action: 'suggest',
      did: 'accept',
      reason: 'Is it x-risk enough?',
    })
    expect(r.status).toBe(200)
    expect(called()).toEqual(['suggestItem'])
    expect(h.calls[0].args[1]).toMatchObject({
      did: 'accept',
      reason: 'Is it x-risk enough?',
    })
    expect(h.calls[0].args[2]).toBe('Rob Grayson')
  })

  it('decides nothing that waits for Bryce, until it is taken back', async () => {
    // Whoever suggested it: another teammate's is not theirs to settle.
    for (const by of ['Rob Grayson', 'Mel Hart']) {
      h.item = { ...h.item, forBryce: { ...suggestion, by } }
      for (const action of ['accept', 'reject', 'delete', 'later']) {
        const r = await post({ action, suggested: AT })
        expect(r.status).toBe(409)
        expect(r.body.error).toContain('waiting for Bryce to check')
      }
    }
    expect(called()).toEqual([])
    // Taking back, and the lock on edits, are a teammate's.
    await post({ action: 'withdraw' })
    await post({ action: 'edit', edits: { Name: 'Z' }, keys: ['Name'] })
    expect(h.calls[0].args[2]).toBe(false)
    expect(h.calls[1].args[4]).toEqual({ by: 'Rob Grayson', checkFirst: true })
  })

  it('decides one with their own question or a note for them on it', async () => {
    for (const forBryce of [
      { kind: 'ask', by: 'Rob Grayson', at: AT, question: 'Ok?', answer: null },
      {
        kind: 'back',
        by: 'Rob Grayson',
        at: AT,
        note: 'Logo',
        suggested: null,
      },
    ]) {
      h.item = { ...h.item, forBryce }
      expect((await post({ action: 'accept' })).status).toBe(200)
    }
    expect(called()).toEqual(['acceptItem', 'acceptItem'])
  })

  it('answers, sends back and leaves notes for nobody', async () => {
    for (const action of ['answer', 'sendBack', 'note']) {
      expect((await post({ action })).status).toBe(403)
    }
    expect(called()).toEqual([])
  })

  it('leaves a rule to Bryce, one their own chat drafted too', async () => {
    const SHOWN = 'ab'.repeat(32)
    h.email = 'rob@example.org'
    h.item = {
      ...h.item,
      type: 'Rule',
      shown: SHOWN,
      ruleMark: { chat: true, name: 'Mel Hart' },
      [RULE_CHAT_BY]: 'mel@example.org',
    }
    for (const action of ['accept', 'reject', 'delete', 'later']) {
      const r = await post({ action, shown: SHOWN })
      expect(r.status).toBe(403)
      expect(r.body.error).toContain('Bryce checks rules first')
    }
    expect(called()).toEqual([])
    const r = await post({ action: 'suggest', did: 'accept', shown: SHOWN })
    expect(r.status).toBe(200)
    h.item = { ...h.item, [RULE_CHAT_BY]: 'rob@example.org' }
    expect((await post({ action: 'accept', shown: SHOWN })).status).toBe(403)
    expect(called()).toEqual(['suggestItem'])
    // Dropping what their own chat proposed is still theirs.
    expect((await post({ action: 'reject', shown: SHOWN })).status).toBe(200)
    expect(called()).toEqual(['suggestItem', 'rejectItem'])
  })
})

describe('with full edit', () => {
  beforeEach(() => {
    h.mode = 'edit'
  })

  it('has no suggestion to make, and may answer and dismiss', async () => {
    expect((await post({ action: 'suggest', did: 'accept' })).status).toBe(400)
    await post({ action: 'answer', answer: 'Yes' })
    await post({ action: 'withdraw' })
    expect(called()).toEqual(['answerItem', 'withdrawItem'])
    expect(h.calls[1].args[2]).toBe(true)
  })

  it('sends a suggestion back with the note and the suggestion it saw', async () => {
    const r = await post({
      action: 'sendBack',
      note: 'Use the green text logo',
      suggested: AT,
    })
    expect(r.status).toBe(200)
    expect(called()).toEqual(['sendBackItem'])
    expect(h.calls[0].args.slice(1)).toEqual([
      'Use the green text logo',
      AT,
      'Bryce',
    ])
  })

  it('hands an item to a teammate with a note, checked against who may get one', async () => {
    const r = await post({
      action: 'note',
      note: 'Ask them about their x-risk work',
      to: 'Rob Grayson',
    })
    expect(r.status).toBe(200)
    expect(called()).toEqual(['noteForItem'])
    expect(h.calls[0].args.slice(1)).toEqual([
      'Ask them about their x-risk work',
      'Rob Grayson',
      ['Rob Grayson'],
      'Bryce',
      [],
    ])
  })

  it('keeps a note on the item, handed to nobody, with keep', async () => {
    const r = await post({
      action: 'note',
      note: 'I’ll do this one',
      keep: true,
    })
    expect(r.status).toBe(200)
    expect(called()).toEqual(['keepNote'])
    expect(h.calls[0].args.slice(1)).toEqual(['I’ll do this one', 'Bryce', []])
  })

  it('stores the screenshots sent with a note, then passes their links on', async () => {
    const r = await post({
      action: 'note',
      note: 'See the logo',
      to: 'Rob Grayson',
      pictures: [{ data: PNG }],
    })
    expect(r.status).toBe(200)
    expect(h.stored).toEqual([[PNG]])
    expect(called()).toEqual(['noteForItem'])
    expect(h.calls[0].args[5]).toEqual([STORED])
    await post({
      action: 'note',
      note: 'Mine',
      keep: true,
      pictures: [{ data: PNG }],
    })
    expect(h.calls[1]).toMatchObject({ fn: 'keepNote' })
    expect(h.calls[1].args[3]).toEqual([STORED])
  })

  it('stores the screenshots sent with an answer', async () => {
    h.item = {
      ...h.item,
      forBryce: {
        kind: 'ask',
        by: 'Rob Grayson',
        at: AT,
        question: 'This logo?',
        answer: null,
        answeredBy: null,
        answeredAt: null,
      },
    }
    const r = await post({
      action: 'answer',
      answer: 'Yes',
      pictures: [{ data: PNG }],
    })
    expect(r.status).toBe(200)
    expect(h.calls[0]).toMatchObject({ fn: 'answerItem' })
    expect(h.calls[0].args.slice(1)).toEqual(['Yes', 'Bryce', [STORED]])
  })

  it('refuses screenshots over the limits, storing and writing nothing', async () => {
    const five = Array.from({ length: 5 }, () => ({ data: PNG }))
    const r = await post({
      action: 'note',
      note: 'See these',
      to: 'Rob Grayson',
      pictures: five,
    })
    expect(r.status).toBe(400)
    expect(r.body.error).toBe('At most 4 screenshots go with one note.')
    expect(h.stored).toEqual([])
    expect(called()).toEqual([])
    expect(
      (await post({ action: 'note', note: 'x', keep: true, pictures: 'nope' }))
        .status
    ).toBe(400)
    expect(called()).toEqual([])
  })

  it('takes no screenshots with any other action', async () => {
    await post({ action: 'accept', pictures: [{ data: PNG }] })
    expect(h.stored).toEqual([])
    expect(called()).toEqual(['acceptItem'])
  })

  it('decides an item with no suggestion as before', async () => {
    expect((await post({ action: 'accept' })).status).toBe(200)
    expect(called()).toEqual(['acceptItem'])
  })

  it('sets aside for as many weeks as were picked, 1 to 52', async () => {
    expect((await post({ action: 'later', weeks: 6 })).status).toBe(200)
    // A tab from before there was a choice sends none: a week.
    expect((await post({ action: 'later' })).status).toBe(200)
    expect(h.calls.map(c => c.args[3])).toEqual([6, 1])
    h.calls = []
    for (const weeks of [0, 53, 2.5, '3', null]) {
      expect((await post({ action: 'later', weeks })).status).toBe(400)
    }
    expect(called()).toEqual([])
    // Nothing to do with the other decisions.
    expect((await post({ action: 'reject', weeks: 99 })).status).toBe(200)
  })

  it('passes a note for the suggester on to each decision', async () => {
    const note = 'Commas between a name and a year, please.'
    await post({ action: 'accept', note })
    await post({ action: 'reject', reason: 'Not in scope', note })
    await post({ action: 'later', note })
    await post({ action: 'delete', note })
    expect(called()).toEqual([
      'acceptItem',
      'rejectItem',
      'laterItem',
      'deleteItem',
    ])
    expect(h.calls[0].args[6]).toBe(note)
    expect(h.calls[1].args[4]).toBe(note)
    expect(h.calls[2].args[2]).toBe(note)
    expect(h.calls[3].args[2]).toBe(note)
    // None sent: none passed.
    h.calls = []
    await post({ action: 'accept' })
    expect(h.calls[0].args[6]).toBeNull()
  })

  it('confirms a suggestion only as the page showed it', async () => {
    h.item = {
      ...h.item,
      forBryce: {
        kind: 'suggest',
        by: 'Rob Grayson',
        at: AT,
        did: 'accept',
        reason: null,
        rejectReply: null,
        keep: [],
        publicChoice: null,
        edited: [],
        print: PRINT,
        asked: null,
      },
    }
    const stale = await post({ action: 'accept' })
    expect(stale.status).toBe(412)
    expect(stale.body.error).toContain('Rob suggested Publish')
    expect(called()).toEqual([])
    expect((await post({ action: 'reject', suggested: AT })).status).toBe(200)
    expect(called()).toEqual(['rejectItem'])
    // A Delete can't be undone, so it waits too; a Reject or a week's wait
    // goes, on a page that had not shown the suggestion yet as well.
    h.calls = []
    expect((await post({ action: 'delete' })).status).toBe(412)
    expect((await post({ action: 'reject' })).status).toBe(200)
    expect((await post({ action: 'later' })).status).toBe(200)
    expect(called()).toEqual(['rejectItem', 'laterItem'])
    // The item was updated since: the page shows it as it is, so it goes.
    h.calls = []
    h.item = { ...h.item, print: { ...PRINT, verdict: 'deadbeef' } }
    for (const action of ['accept', 'reject', 'later', 'delete']) {
      expect((await post({ action, suggested: AT })).status).toBe(200)
    }
    expect(called()).toHaveLength(4)
  })
})

describe('view only', () => {
  it('writes nothing at all', async () => {
    h.mode = 'view'
    for (const action of ['suggest', 'ask', 'accept', 'withdraw']) {
      expect((await post({ action })).status).toBe(401)
    }
    expect(called()).toEqual([])
  })
})

describe('where a write may come from', () => {
  it('takes the page’s own JSON, and refuses a form or plain text', async () => {
    h.mode = 'edit'
    expect((await post({ action: 'wait', on: true })).status).toBe(200)
    for (const type of [
      'text/plain',
      'application/x-www-form-urlencoded',
      'multipart/form-data; boundary=x',
    ]) {
      const r = await post({ action: 'accept' }, { 'Content-Type': type })
      expect(r.status).toBe(403)
    }
    expect((await post({ action: 'accept' }, {})).status).toBe(403)
    // Only the first got through.
    expect(called()).toEqual(['waitItem'])
  })

  it('refuses another site, and another host under the same domain', async () => {
    h.mode = 'edit'
    const json = { 'Content-Type': 'application/json' }
    const elsewhere: Record<string, string>[] = [
      { 'Sec-Fetch-Site': 'cross-site' },
      { 'Sec-Fetch-Site': 'same-site' },
      { Origin: 'https://evil.example' },
      { Origin: 'http://preview.localhost' },
    ]
    for (const headers of elsewhere) {
      const r = await post({ action: 'accept' }, { ...json, ...headers })
      expect(r.status).toBe(403)
    }
    expect(called()).toEqual([])
    expect(
      (
        await post(
          { action: 'wait', on: true },
          {
            ...json,
            'Sec-Fetch-Site': 'same-origin',
            Origin: 'http://localhost',
          }
        )
      ).status
    ).toBe(200)
  })
})

describe('a flag written from a reply in the chat', () => {
  const flag = { verdict: 'Unsure', reasons: ['The page is gone.'] }

  it('is named on the item’s history when the chat is a teammate’s', async () => {
    expect((await post({ action: 'flag', flag })).status).toBe(200)
    expect(called()).toEqual(['flagItem'])
    expect(h.calls[0].args[1]).toMatchObject(flag)
    // Whose chat: the name the History line carries.
    expect(h.calls[0].args[2]).toBe('Rob Grayson')
    await post({ action: 'flag', undo: true })
    expect(h.calls[1]).toMatchObject({ fn: 'unflagItem' })
    expect(h.calls[1].args[1]).toBe('Rob Grayson')
  })

  it('is named for a teammate who decides for themselves too', async () => {
    h.mode = 'edit'
    await post({ action: 'flag', flag })
    expect(h.calls[0].args[2]).toBe('Bryce')
  })

  it('leaves no line for the owner’s own chat, as before', async () => {
    h.mode = 'edit'
    h.email = ROOT_ADMINS[0].email
    await post({ action: 'flag', flag })
    await post({ action: 'flag', undo: true })
    expect(called()).toEqual(['flagItem', 'unflagItem'])
    expect(h.calls[0].args[2]).toBeUndefined()
    expect(h.calls[1].args[1]).toBeUndefined()
  })
})

describe('a decision on a change or a rule is made on what the page showed', () => {
  const SHOWN = 'ab'.repeat(32)
  const changeItem = () => ({
    id: 'recQUEUEROW000001',
    title: 'Careers Evening: deadline',
    type: 'Change',
    status: 'Pending',
    forBryce: null,
    print: PRINT,
    // The fingerprint of the row as the site reads it now.
    shown: SHOWN,
  })

  beforeEach(() => {
    h.mode = 'edit'
    h.item = changeItem()
  })

  it('goes through when the page sends the fingerprint the row has now', async () => {
    for (const action of ['accept', 'reject', 'later', 'delete']) {
      expect((await post({ action, shown: SHOWN })).status).toBe(200)
    }
    expect(called()).toEqual([
      'acceptItem',
      'rejectItem',
      'laterItem',
      'deleteItem',
    ])
  })

  it('is refused, with nothing written, when the row changed just before an Apply or a Delete', async () => {
    for (const action of ['accept', 'delete']) {
      const r = await post({ action, shown: 'cd'.repeat(32) })
      expect(r.status).toBe(412)
      expect(r.body.error).toBe(
        'The changes were updated just before you pressed. Have another look.'
      )
    }
    expect(called()).toEqual([])
  })

  it('lets a Reject or a week’s wait through, which put nothing live', async () => {
    for (const action of ['reject', 'later']) {
      h.item = changeItem()
      const r = await post({ action, shown: 'cd'.repeat(32) })
      expect(r.status).toBe(200)
      // What they never saw is not noted as what they decided on.
      expect(h.item).toMatchObject({ shown: null })
    }
    expect(called()).toEqual(['rejectItem', 'laterItem'])
    h.item = changeItem()
    await post({ action: 'reject', shown: SHOWN })
    expect(h.item).toMatchObject({ shown: SHOWN })
  })

  it('is refused when the page says nothing of what it showed', async () => {
    const r = await post({ action: 'accept' })
    expect(r.status).toBe(412)
    expect(r.body.error).toContain('Reload the page')
    expect((await post({ action: 'accept', shown: 7 })).status).toBe(412)
    expect(called()).toEqual([])
  })

  it('holds for a rule, by its edits', async () => {
    h.item = { ...changeItem(), type: 'Rule' }
    const refused = await post({ action: 'accept', shown: 'cd'.repeat(32) })
    expect(refused.status).toBe(412)
    expect(refused.body.error).toContain('rule’s edits')
    expect((await post({ action: 'accept', shown: SHOWN })).status).toBe(200)
    expect(called()).toEqual(['acceptItem'])
  })

  it('holds for a suggestion too', async () => {
    h.mode = 'suggest'
    expect(
      (await post({ action: 'suggest', did: 'accept', shown: 'cd'.repeat(32) }))
        .status
    ).toBe(412)
    expect((await post({ action: 'suggest', did: 'accept' })).status).toBe(412)
    expect(called()).toEqual([])
    expect(
      (await post({ action: 'suggest', did: 'accept', shown: SHOWN })).status
    ).toBe(200)
    expect(called()).toEqual(['suggestItem'])
  })

  it('asks nothing of an addition, or of what is not a decision', async () => {
    h.item = { ...changeItem(), type: 'Add', shown: undefined }
    expect((await post({ action: 'accept' })).status).toBe(200)
    h.item = changeItem()
    expect((await post({ action: 'wait', on: true })).status).toBe(200)
    expect((await post({ action: 'undo' })).status).toBe(200)
    expect(called()).toEqual(['acceptItem', 'waitItem', 'undoItem'])
  })
})

describe('an addition is published on the record the page showed', () => {
  const SHOWN = 'ef'.repeat(32)
  beforeEach(() => {
    h.mode = 'edit'
  })

  it('checks the record against what the page sent, before anything is written', async () => {
    expect((await post({ action: 'accept', shown: SHOWN })).status).toBe(200)
    expect(h.recordChecks).toEqual([SHOWN])
    expect(called()).toEqual(['acceptItem'])
  })

  it('refuses the Publish, with nothing written, when the record moved', async () => {
    h.recordMoved = true
    const r = await post({ action: 'accept', shown: SHOWN })
    expect(r.status).toBe(412)
    expect(r.body.error).toContain('updated just before you pressed')
    expect(called()).toEqual([])
  })

  it('holds for a suggestion to publish, and for no other suggestion', async () => {
    h.mode = 'suggest'
    h.recordMoved = true
    expect(
      (await post({ action: 'suggest', did: 'accept', shown: SHOWN })).status
    ).toBe(412)
    expect(called()).toEqual([])
    // Rejecting, setting aside or deleting publishes nothing.
    for (const did of ['reject', 'later', 'delete']) {
      expect((await post({ action: 'suggest', did })).status).toBe(200)
    }
    expect(h.recordChecks).toEqual([SHOWN])
  })

  it('asks nothing of the other decisions on an addition, or of the rest', async () => {
    h.recordMoved = true
    for (const body of [
      { action: 'reject', reason: 'x' },
      { action: 'later' },
      { action: 'delete' },
      { action: 'wait', on: true },
      { action: 'edit', edits: { Name: 'Z' }, keys: ['Name'] },
      { action: 'undo' },
    ]) {
      expect((await post(body)).status).toBe(200)
    }
    expect(h.recordChecks).toEqual([])
  })

  it('hands the page the record’s fingerprint with each read of it', async () => {
    const read = (query: string) =>
      GET(new NextRequest(`http://localhost/api/admin/queue?${query}`))
    h.target = {
      fields: { Name: 'A listing' },
      attachments: {},
      schema: [{ id: 'fldN', name: 'Name', type: 'singleLineText' }],
      shown: SHOWN,
    }
    const res = await read('target=tblXbN9swwldwq8f7/recLISTING0000001')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual(h.target)
    // After a refusal the page asks for the table's field list anew.
    await read('target=tblXbN9swwldwq8f7/recLISTING0000001&fresh=1')
    expect(h.targetReads).toEqual([
      ['tblXbN9swwldwq8f7', 'recLISTING0000001', false],
      ['tblXbN9swwldwq8f7', 'recLISTING0000001', true],
    ])
    h.target = null
    expect(
      (await read('target=tblXbN9swwldwq8f7/recLISTING0000001')).status
    ).toBe(404)
  })
})

describe('whose address a History entry carries', () => {
  it('is the signed-in admin’s, for everything the request writes', async () => {
    h.mode = 'edit'
    h.email = 'Mel@Example.org'
    await post({ action: 'wait', on: true })
    await post({ action: 'accept' })
    expect(h.calls.map(c => c.as)).toEqual([
      'mel@example.org',
      'mel@example.org',
    ])
  })
})

describe('a rule the person’s own Fable chat drafted', () => {
  const SHOWN = 'ab'.repeat(32)
  const ruleItem = (by: string | null) => ({
    id: 'recQUEUEROW000001',
    title: 'Comb: keep the event’s own title',
    type: 'Rule',
    status: 'Pending',
    forBryce: null,
    print: PRINT,
    shown: SHOWN,
    ruleMark: { chat: true, name: 'Rob Grayson' },
    // The address the wall stamped on the rule's mark, as the site read it.
    [RULE_CHAT_BY]: by,
  })
  const read = async () => {
    const res = await GET(
      new NextRequest('http://localhost/api/admin/queue?id=recQUEUEROW000001')
    )
    return ((await res.json()) as { item: Record<string, unknown> }).item
  }

  beforeEach(() => {
    h.mode = 'suggest'
    h.email = 'Rob@Example.org'
  })

  it('is Bryce’s to apply and theirs to turn down, on either grant', async () => {
    for (const mode of ['suggest', 'choose'] as const) {
      h.mode = mode
      h.calls.length = 0
      h.item = ruleItem('rob@example.org')
      const r = await post({ action: 'accept', shown: SHOWN })
      expect(r.status).toBe(403)
      expect(r.body.error).toContain('Bryce checks rules first')
      for (const action of ['reject', 'later', 'delete']) {
        expect((await post({ action, shown: SHOWN })).status).toBe(200)
      }
      const s = await post({ action: 'suggest', did: 'accept', shown: SHOWN })
      expect(s.status).toBe(200)
      expect(called()).toEqual([
        'rejectItem',
        'laterItem',
        'deleteItem',
        'suggestItem',
      ])
    }
  })

  it('takes no suggestion while Bryce’s page doesn’t list it yet', async () => {
    h.mode = 'choose'
    for (const waits of [{ ruleHeld: true }, { ruleTesting: 'hidden' }]) {
      h.item = { ...ruleItem('rob@example.org'), ...waits }
      for (const did of ['accept', 'reject', 'delete', 'later']) {
        const r = await post({ action: 'suggest', did, shown: SHOWN })
        expect(r.status).toBe(409)
      }
    }
    expect(called()).toEqual([])
    expect((await post({ action: 'reject', shown: SHOWN })).status).toBe(200)
    expect(called()).toEqual(['rejectItem'])
  })

  it('is suggested only on what the page showed', async () => {
    h.item = ruleItem('rob@example.org')
    const r = await post({
      action: 'suggest',
      did: 'accept',
      shown: 'cd'.repeat(32),
    })
    expect(r.status).toBe(412)
    expect(called()).toEqual([])
  })

  it('is not theirs to turn down when no chat of theirs drafted it', async () => {
    for (const by of ['mel@example.org', null]) {
      h.item = ruleItem(by)
      expect((await post({ action: 'reject', shown: SHOWN })).status).toBe(403)
    }
    // Only a rule: the same mark on anything else counts for nothing.
    h.item = { ...ruleItem('rob@example.org'), type: 'Change' }
    expect((await post({ action: 'reject', shown: SHOWN })).status).toBe(403)
    expect(called()).toEqual([])
  })

  it('gives them no answers to write', async () => {
    h.item = ruleItem('rob@example.org')
    expect((await post({ action: 'answer', answer: 'Yes' })).status).toBe(403)
    expect(called()).toEqual([])
  })

  it('says so to their page alone, and never hands it the address', async () => {
    h.item = ruleItem('rob@example.org')
    const mine = await read()
    expect(mine.ruleMark).toEqual({
      chat: true,
      name: 'Rob Grayson',
      own: true,
    })
    expect(JSON.stringify(mine)).not.toContain('example.org')
    h.email = 'mel@example.org'
    expect((await read()).ruleMark).toEqual({ chat: true, name: 'Rob Grayson' })
  })
})
