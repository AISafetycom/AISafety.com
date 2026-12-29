import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.hoisted(() => {
  // The Vercel build has Upstash set, and newsletter-never.ts would then
  // write its notes to the real one; without it they stay in this process.
  for (const key of [
    'KV_REST_API_URL',
    'KV_REST_API_TOKEN',
    'UPSTASH_REDIS_REST_URL',
    'UPSTASH_REDIS_REST_TOKEN',
  ])
    delete process.env[key]
})

/** A stand-in for the base: records by id, each in one table, with only its
 *  filled fields (as Airtable answers with returnFieldsByFieldId). */
interface FakeRecord {
  table: string
  fields: Record<string, unknown>
  comments: string[]
}
const base = new Map<string, FakeRecord>()
const writes: string[] = []
let refuseWrites: number | null = null

vi.mock('@/lib/admin/airtable', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/admin/airtable')>()),
  airtableRequest: async (path: string, init: RequestInit = {}) => {
    const [table, id, rest] = path.split('?')[0].split('/')
    const record = base.get(id)
    const method = init.method ?? 'GET'
    if (method === 'GET') {
      // Airtable reads a record through ANY table of the base.
      return record
        ? Response.json({ id, fields: record.fields })
        : new Response('not found', { status: 404 })
    }
    writes.push(`${method} ${path}`)
    if (!record || record.table !== table)
      return new Response('wrong table', { status: 422 })
    if (refuseWrites) return new Response('refused', { status: refuseWrites })
    const body = JSON.parse(String(init.body)) as {
      fields?: Record<string, unknown>
      text?: string
    }
    if (rest === 'comments') record.comments.push(body.text ?? '')
    else
      for (const [k, v] of Object.entries(body.fields ?? {}))
        if (v === false || v === '' || v === null) delete record.fields[k]
        else record.fields[k] = v
    return Response.json({ id })
  },
}))

const {
  retickNewsletter,
  untickNewsletter,
  updateListingDescription,
  updateListingName,
  updateListingRow,
} = await import('./newsletter-listing')

const EVENTS = 'tblXbN9swwldwq8f7'
const TRAINING = 'tbli1YSCpIuNY2DvL'
const FUNDING = 'tblzMTLDZWZKqTxrq'
const MAP = 'tblvzbGL9q9dOO9Nc'

function add(id: string, table: string, fields: Record<string, unknown>) {
  base.set(id, { table, fields, comments: [] })
}

beforeEach(() => {
  base.clear()
  writes.length = 0
  refuseWrites = null
  add('recEventTicked001', EVENTS, {
    fldHDwWtiBFYN9fgf: 'Spillover Prediction Challenge',
    fldRdDbcWhCsoLrQj: true,
  })
  add('recTrainingClear1', TRAINING, { fldNq08J2QqQ8SreD: 'A course' })
  add('recTrainingTick01', TRAINING, {
    fldNq08J2QqQ8SreD: 'Another course',
    fldirVkgSCVk726Di: true,
  })
  add('recFundingRecord1', FUNDING, { fldsFpgVduYnNuYkN: 'A fund' })
  add('recMapOrganizat01', MAP, { fldIL5rLAwlbvdhtg: 'CBT Lab' })
})

describe('untickNewsletter (a card removed from a draft)', () => {
  it('clears the tick of an Events listing and says so on the record', async () => {
    expect(await untickNewsletter('recEventTicked001')).toEqual({
      status: 'unticked',
    })
    const record = base.get('recEventTicked001')!
    expect(record.fields.fldRdDbcWhCsoLrQj).toBeUndefined()
    expect(record.comments).toEqual([
      'Newsletter unticked: its card was removed from a newsletter draft',
    ])
    expect(writes).toEqual([
      `PATCH ${EVENTS}/recEventTicked001`,
      `POST ${EVENTS}/recEventTicked001/comments`,
    ])
  })
  it('writes through the listing’s own table (a Training one here)', async () => {
    expect(await untickNewsletter('recTrainingTick01')).toEqual({
      status: 'unticked',
    })
    expect(writes[0]).toBe(`PATCH ${TRAINING}/recTrainingTick01`)
  })
  it('leaves a listing alone when there is nothing to clear', async () => {
    for (const id of [
      'recTrainingClear1', // not ticked
      'recFundingRecord1', // Funding has no tick
      'recMapOrganizat01', // a callout card's /map organization
      'u1a2b3c4d5e', // a card with no record id
    ])
      expect((await untickNewsletter(id)).status).toBe('none')
    expect(writes).toEqual([])
  })
  it('reports a listing it can’t find or can’t write', async () => {
    expect(await untickNewsletter('recMissingRecord1')).toEqual({
      status: 'failed',
      reason: 'the listing wasn’t found in Airtable',
    })
    refuseWrites = 429
    const refused = await untickNewsletter('recEventTicked001')
    expect(refused.status).toBe('failed')
    expect(base.get('recEventTicked001')!.fields.fldRdDbcWhCsoLrQj).toBe(true)
  })
})

describe('retickNewsletter (a removed card put back into a draft)', () => {
  it('ticks an Events listing again and says so on the record', async () => {
    await untickNewsletter('recEventTicked001')
    writes.length = 0
    expect(await retickNewsletter('recEventTicked001')).toEqual({
      status: 'ticked',
    })
    const record = base.get('recEventTicked001')!
    expect(record.fields.fldRdDbcWhCsoLrQj).toBe(true)
    expect(record.comments.at(-1)).toBe(
      'Newsletter ticked again: its card was put back into a newsletter draft'
    )
    expect(writes).toEqual([
      `PATCH ${EVENTS}/recEventTicked001`,
      `POST ${EVENTS}/recEventTicked001/comments`,
    ])
  })
  it('writes through the listing’s own table (a Training one here)', async () => {
    expect(await retickNewsletter('recTrainingClear1')).toEqual({
      status: 'ticked',
    })
    expect(writes[0]).toBe(`PATCH ${TRAINING}/recTrainingClear1`)
  })
  it('leaves a listing alone when there is nothing to set', async () => {
    for (const id of [
      'recTrainingTick01', // ticked already
      'recFundingRecord1', // Funding has no tick
      'recMapOrganizat01', // a callout card's /map organization
      'u1a2b3c4d5e', // a card with no record id
    ])
      expect((await retickNewsletter(id)).status).toBe('none')
    expect(writes).toEqual([])
  })
  it('reports a listing it can’t find or can’t write', async () => {
    expect((await retickNewsletter('recMissingRecord1')).status).toBe('failed')
    refuseWrites = 422
    expect((await retickNewsletter('recTrainingClear1')).status).toBe('failed')
    expect(
      base.get('recTrainingClear1')!.fields.fldirVkgSCVk726Di
    ).toBeUndefined()
  })
})

describe('the Newsletter hold (24 Dec 2026)', () => {
  const HOLD = { events: 'fldXBpUPTKDrPWBkc', training: 'fld2GM0Ka6CtwipVb' }
  const event = () => base.get('recEventTicked001')!
  const training = () => base.get('recTrainingClear1')!

  it('is left alone by a plain removal, which says what still holds it', async () => {
    event().fields[HOLD.events] = 'Until details are out'
    expect(await untickNewsletter('recEventTicked001')).toEqual({
      status: 'unticked',
      hold: 'Until details are out',
    })
    expect(event().fields).toEqual({
      fldHDwWtiBFYN9fgf: 'Spillover Prediction Challenge',
      [HOLD.events]: 'Until details are out',
    })
  })
  it('becomes Site only with Never, in one write with the tick', async () => {
    expect(
      await untickNewsletter('recEventTicked001', { never: true })
    ).toEqual({ status: 'unticked', hold: 'Site only' })
    expect(event().fields).toEqual({
      fldHDwWtiBFYN9fgf: 'Spillover Prediction Challenge',
      [HOLD.events]: 'Site only',
    })
    expect(event().comments).toEqual([
      'Newsletter unticked and Newsletter hold set to Site only: its card was removed from a newsletter draft',
    ])
    expect(writes).toHaveLength(2)
  })
  it('is set on a listing that wasn’t ticked, and written once only', async () => {
    const never = () => untickNewsletter('recTrainingClear1', { never: true })
    expect(await never()).toEqual({ status: 'unticked', hold: 'Site only' })
    expect(training().fields[HOLD.training]).toBe('Site only')
    writes.length = 0
    expect(await never()).toEqual({ status: 'unticked', hold: 'Site only' })
    expect(writes).toEqual([])
  })
  it('is never set on a record that has none, and a refused write is reported', async () => {
    for (const id of ['recFundingRecord1', 'recMapOrganizat01', 'u1a2b3c4d5e'])
      expect((await untickNewsletter(id, { never: true })).status).toBe('none')
    expect(writes).toEqual([])
    refuseWrites = 422
    expect(
      (await untickNewsletter('recEventTicked001', { never: true })).status
    ).toBe('failed')
    expect(event().fields[HOLD.events]).toBeUndefined()
  })
  it('is as it was once the card is put back, whatever it was', async () => {
    const was = [undefined, 'Until details are out', 'Not before May']
    for (const hold of was) {
      if (hold) event().fields[HOLD.events] = hold
      const before = { ...event().fields }
      await untickNewsletter('recEventTicked001', { never: true })
      expect(event().fields[HOLD.events]).toBe('Site only')
      expect(await retickNewsletter('recEventTicked001')).toEqual({
        status: 'ticked',
        undone: 'Site only',
        ...(hold ? { hold } : {}),
      })
      expect(event().fields).toEqual(before)
    }
    expect(event().comments.filter((_, i) => i % 2)).toEqual([
      'Newsletter ticked again and Newsletter hold emptied (it was Site only): its card was put back into a newsletter draft',
      ...was
        .slice(1)
        .map(
          h =>
            `Newsletter ticked again and Newsletter hold back to ${h} (it was Site only): its card was put back into a newsletter draft`
        ),
    ])
  })
  it('stays on Put back when that removal didn’t set it, a Never too', async () => {
    for (const hold of ['Site only', 'Until details are out'])
      for (const never of [false, true]) {
        if (never && hold !== 'Site only') continue
        event().fields[HOLD.events] = hold
        const before = { ...event().fields }
        await untickNewsletter('recEventTicked001', { never })
        expect(await retickNewsletter('recEventTicked001')).toEqual({
          status: 'ticked',
          hold,
        })
        expect(event().fields).toEqual(before)
      }
  })
  it('goes by the latest removal: an older Never isn’t undone by it', async () => {
    await untickNewsletter('recEventTicked001', { never: true })
    // In a later issue all the same, and only left out of that one.
    event().fields.fldRdDbcWhCsoLrQj = true
    await untickNewsletter('recEventTicked001')
    await retickNewsletter('recEventTicked001')
    expect(event().fields[HOLD.events]).toBe('Site only')
  })
  it('is somebody else’s once they changed it after the removal', async () => {
    await untickNewsletter('recEventTicked001', { never: true })
    event().fields[HOLD.events] = 'Until details are out'
    expect(await retickNewsletter('recEventTicked001')).toEqual({
      status: 'ticked',
      hold: 'Until details are out',
    })
    expect(event().fields[HOLD.events]).toBe('Until details are out')
  })
  it('is undone once: a later Site only stays', async () => {
    await untickNewsletter('recEventTicked001', { never: true })
    await retickNewsletter('recEventTicked001')
    event().fields[HOLD.events] = 'Site only'
    delete event().fields.fldRdDbcWhCsoLrQj
    await retickNewsletter('recEventTicked001')
    expect(event().fields[HOLD.events]).toBe('Site only')
  })
})

describe('updateListingDescription (still the same after the shared lookup)', () => {
  it('writes the Description through the listing’s own table', async () => {
    expect(
      await updateListingDescription('recTrainingClear1', 'New text')
    ).toEqual({ ok: true, table: TRAINING })
    expect(base.get('recTrainingClear1')!.fields.fldIRngvk0vjSwjh8).toBe(
      'New text'
    )
    expect(base.get('recTrainingClear1')!.comments).toEqual([
      'Description updated from the newsletter editor',
    ])
  })
  it('refuses cards that aren’t a newsletter listing', async () => {
    expect(await updateListingDescription('u1a2b3c4d5e', 'x')).toEqual({
      ok: false,
      reason: 'this card isn’t linked to a listing',
    })
    expect(await updateListingDescription('recMapOrganizat01', 'x')).toEqual({
      ok: false,
      reason: 'the listing isn’t in the Events, Training or Funding table',
    })
    expect(writes).toEqual([])
  })
})

describe('updateListingName (a card title passed on to the site, 6 Nov 2026)', () => {
  it('writes the Name through the listing’s own table and says so on the record', async () => {
    expect(
      await updateListingName('recTrainingClear1', 'AGI Strategy')
    ).toEqual({ ok: true, table: TRAINING })
    const record = base.get('recTrainingClear1')!
    expect(record.fields.fldNq08J2QqQ8SreD).toBe('AGI Strategy')
    expect(record.fields.fldIRngvk0vjSwjh8).toBeUndefined()
    expect(record.comments).toEqual(['Name updated from the newsletter editor'])
    expect(writes).toEqual([
      `PATCH ${TRAINING}/recTrainingClear1`,
      `POST ${TRAINING}/recTrainingClear1/comments`,
    ])
  })
  it('uses each table’s own Name field (Events and Funding here)', async () => {
    await updateListingName('recEventTicked001', 'New event name')
    await updateListingName('recFundingRecord1', 'New fund name')
    expect(base.get('recEventTicked001')!.fields.fldHDwWtiBFYN9fgf).toBe(
      'New event name'
    )
    expect(base.get('recFundingRecord1')!.fields.fldsFpgVduYnNuYkN).toBe(
      'New fund name'
    )
  })
  it('refuses cards that aren’t a newsletter listing, and reports a refused write', async () => {
    expect((await updateListingName('recMapOrganizat01', 'x')).ok).toBe(false)
    expect(writes).toEqual([])
    refuseWrites = 422
    const refused = await updateListingName('recTrainingClear1', 'x')
    expect(refused.ok).toBe(false)
    expect(base.get('recTrainingClear1')!.fields.fldNq08J2QqQ8SreD).toBe(
      'A course'
    )
  })
})

describe('updateListingRow (every line the site shows, 9 Dec 2026)', () => {
  it('reads a funder’s status line back into its two fields, in one write', async () => {
    expect(
      await updateListingRow(
        'recFundingRecord1',
        'status',
        'Applications close 31 Jan 2027'
      )
    ).toEqual({ ok: true, table: FUNDING })
    const record = base.get('recFundingRecord1')!
    expect(record.fields.fldD8GVcdVy4Vonaa).toBe('Applications open')
    expect(record.fields.fldv6IKA9WMDJNTbT).toBe('2027-01-31')
    expect(record.comments).toEqual([
      'Application status updated from the newsletter editor',
    ])
    expect(writes).toEqual([
      `PATCH ${FUNDING}/recFundingRecord1`,
      `POST ${FUNDING}/recFundingRecord1/comments`,
    ])
  })
  it('passes on what the write left alone', async () => {
    const r = await updateListingRow(
      'recFundingRecord1',
      'grant',
      'Grant size: Up to $50k'
    )
    expect(r.ok && r.note).toMatch(/Grant min/)
    expect(base.get('recFundingRecord1')!.fields.flddVCzyFr56x9NLs).toBe(
      'Up to $50k'
    )
  })
  it('writes an event’s dates and a clean link', async () => {
    await updateListingRow('recEventTicked001', 'dates', '4 – 6 Dec 2026')
    await updateListingRow(
      'recEventTicked001',
      'link',
      'https://example.org/event?utm_source=aisafety.com&utm_medium=email'
    )
    const f = base.get('recEventTicked001')!.fields
    expect(f.fldsDuvoXahPLGYEN).toBe('2026-12-04')
    expect(f.fldAAtwTu3POfROpi).toBe('2026-12-06')
    expect(f.fldvCJ4pBXAxxSWRo).toBe('https://example.org/event')
  })
  it('refuses, without writing, a line the site couldn’t show', async () => {
    const wrongTable = await updateListingRow(
      'recEventTicked001',
      'grant',
      'Up to $5k'
    )
    expect(wrongTable.ok).toBe(false)
    const notAnOption = await updateListingRow(
      'recTrainingClear1',
      'stipend',
      '$2,000 a month'
    )
    expect(!notAnOption.ok && notAnOption.reason).toMatch(
      /stipend line is one of/
    )
    expect(writes).toEqual([])
  })
})
