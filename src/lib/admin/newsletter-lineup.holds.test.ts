import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'
import { HOLD_FIELD } from './newsletter-hold'

// The lined-up counts from raw Airtable records: the hold and the tick come
// from their own fields, and the listings the public pages use never carry
// the hold.
const mocks = vi.hoisted(() => ({ rows: new Map<string, unknown[]>() }))

vi.mock('@/lib/data/airtable', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/data/airtable')>()),
  fetchAirtableRecords: async ({ tableId }: { tableId: string }) =>
    mocks.rows.get(tableId) ?? [],
}))
vi.mock('@/lib/data/funding', () => ({ getFunders: async () => [] }))
vi.mock('@/lib/admin/newsletter', () => ({
  cardGroups: () => [{ cards: [{ key: 'sent' }] }],
  sentIssuesOn: async () => [
    { name: 'Events · Week 51, 2026', readers: 1000, sentAt: '2026-12-17' },
  ],
}))
vi.mock('@/lib/newsletter-web-copy', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/newsletter-web-copy')>()),
  sentEmail: async () => 'an email with cards',
}))
vi.mock('@/lib/newsletter-archive', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/newsletter-archive')>()),
  issueSlug: () => 'week-51-2026',
}))

const TABLES = [
  {
    table: 'tblXbN9swwldwq8f7',
    name: 'fldHDwWtiBFYN9fgf',
    publish: 'flddgpgNm090Uftsq',
    mode: 'fldDGWhpZDJQEGf8Q',
    tick: 'fldRdDbcWhCsoLrQj',
    hold: HOLD_FIELD.events,
  },
  {
    table: 'tbli1YSCpIuNY2DvL',
    name: 'fldNq08J2QqQ8SreD',
    publish: 'fldqlN36P6BVFP151',
    mode: 'fldh2n93X7R478mDW',
    tick: 'fldirVkgSCVk726Di',
    hold: HOLD_FIELD.training,
  },
]
const LONG_AGO = '2026-10-05T00:00:00.000Z'

beforeAll(() => {
  vi.useFakeTimers({ now: new Date('2026-12-24T09:00:00Z') })
  // Without a token the data modules read the live site's public API.
  vi.stubEnv('AIRTABLE_TOKEN', 'fake')
  vi.stubEnv('AIRTABLE_BASE_ID', 'fake')
})
afterAll(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
})
beforeEach(() => {
  for (const t of TABLES) {
    const row = (
      id: string,
      { hold = '', ticked = false, created = '2026-12-20T00:00:00.000Z' } = {}
    ) => ({
      id,
      createdTime: created,
      fields: {
        [t.name]: id,
        [t.publish]: true,
        [t.mode]: 'Online',
        ...(hold ? { [t.hold]: hold } : {}),
        ...(ticked ? { [t.tick]: true } : {}),
      },
    })
    mocks.rows.set(t.table, [
      row('new'),
      // Held for two months, then emptied: it still gets its issue.
      row('released', { created: LONG_AGO }),
      row('held', { hold: 'Until details are out' }),
      row('siteOnly', { hold: 'Site only' }),
      row('unknown', { hold: 'Not before May' }),
      row('sent', { ticked: true }),
      row('sentLongAgo', { ticked: true, created: LONG_AGO }),
      // Ticks no issue explains: the check finds the first, and never
      // brings in a held one.
      row('stray', { ticked: true }),
      row('strayHeld', { ticked: true, hold: 'Until details are out' }),
    ])
  }
})

describe('readLineup with Newsletter holds', () => {
  it('counts what isn’t held and names what waits, on both pages', async () => {
    const { readLineup } = await import('./newsletter-lineup')
    const lineup = await readLineup()
    for (const section of [lineup.events, lineup.training]) {
      if ('error' in section) throw new Error(section.error)
      expect(section.items.map(i => i.id)).toEqual(['new', 'released', 'stray'])
      expect(section.held?.map(i => i.id)).toEqual([
        'held',
        'unknown',
        'strayHeld',
      ])
    }
  })

  it('never hands the hold to the public listings', async () => {
    const { getEvents } = await import('@/lib/data/events')
    const { getTrainingPrograms } = await import('@/lib/data/training')
    for (const list of [await getEvents(), await getTrainingPrograms()]) {
      expect(list.map(l => l.id)).toContain('siteOnly')
      expect(JSON.stringify(list)).not.toMatch(
        /Site only|Until details are out|Not before May/
      )
    }
  })
})
