import { describe, expect, it } from 'vitest'
import {
  addDays,
  fundingAccepting,
  hasStarted,
  inAnIssue,
  issueLabel,
  monthBefore,
  closingKeys,
  pickClosingFunders,
  pickNewFunders,
  pickNewListings,
  pickNotOpenFunders,
  startOf,
  withoutWaiting,
} from './newsletter-lineup'

describe('monthBefore', () => {
  it('goes back one calendar month', () => {
    expect(monthBefore('2026-10-08')).toBe('2026-09-08')
  })
  it('crosses the year', () => {
    expect(monthBefore('2027-01-15')).toBe('2026-12-15')
  })
  it('clamps to the end of a shorter month', () => {
    expect(monthBefore('2026-03-31')).toBe('2026-02-28')
    expect(monthBefore('2028-03-30')).toBe('2028-02-29')
  })
})

describe('hasStarted', () => {
  it('counts the issue’s own day as started', () => {
    expect(hasStarted({ startDate: '2026-10-22' }, '2026-10-22')).toBe(true)
    expect(hasStarted({ startDate: '2026-10-06' }, '2026-10-22')).toBe(true)
    expect(hasStarted({ startDate: '2026-10-23' }, '2026-10-22')).toBe(false)
  })
  it('never calls rough timing or no date started', () => {
    expect(
      hasStarted(
        { startDate: '2026-10-01', startDateApprox: 'October 2026' },
        '2026-10-08'
      )
    ).toBe(false)
    expect(hasStarted({ startDate: null }, '2026-10-22')).toBe(false)
  })
  it('keeps a competition until its end date (3 Dec 2026)', () => {
    const c = {
      type: ['Competition'],
      startDate: '2026-12-01',
      endDate: '2026-12-31',
    }
    expect(hasStarted(c, '2026-12-24')).toBe(false)
    expect(hasStarted(c, '2026-12-31')).toBe(false)
    expect(hasStarted(c, '2027-01-01')).toBe(true)
    expect(hasStarted({ ...c, type: ['Conference'] }, '2026-12-24')).toBe(true)
  })
})

describe('inAnIssue', () => {
  const listings = [
    { id: 'recSent', dateAdded: '2026-10-16' },
    { id: 'recStray', dateAdded: '2026-10-16' },
    { id: 'recOlder', dateAdded: '2026-09-24' },
    { id: 'recUnticked', dateAdded: '2026-10-16' },
  ]
  const ticked = new Set(['recSent', 'recStray', 'recOlder'])
  it('looks for the issue only behind the last month’s ticks', () => {
    expect([
      ...inAnIssue(listings, ticked, new Set(['recSent']), '2026-10-01'),
    ]).toEqual(['recSent', 'recOlder'])
  })
  it('takes every tick at its word when the issues couldn’t be read', () => {
    expect([...inAnIssue(listings, ticked, null, '2026-10-01')]).toEqual([
      'recSent',
      'recStray',
      'recOlder',
    ])
  })
})

// The listings Bryce's rule was tried on, as they stood on 24 December 2026.
describe('pickNewListings', () => {
  const today = '2026-12-24'
  const UNTIL = 'Until details are out'
  const listing = (
    name: string,
    fields: Partial<Parameters<typeof pickNewListings>[0][number]> = {}
  ) => ({
    id: name,
    name,
    dateAdded: '2026-12-20',
    startDate: null,
    ...fields,
  })
  const TAIS = listing('TAIS 2027', {
    datesApprox: 'May 2027',
    applicationsClose: '2027-02-08',
  })
  const CHICAGO = listing('Chicago Symposium', {
    datesApprox: 'May 2027',
    applicationsClose: '2027-02-01',
  })
  const BARCELONA = listing('EA Summit: Barcelona 2027', {
    startDate: '2027-02-27',
    applicationsClose: '2027-02-13',
  })
  const ILIAD = listing('Iliad Fellowship: March 2027', {
    startDate: '2027-03-01',
    startDateApprox: 'March 2027',
  })
  const MARCH = listing('March to Freeze AI SF', {
    startDate: '2027-01-30',
    applicationsClose: '2027-01-30',
  })
  const SIMONS = listing('AI Risk, Evaluation, and Governance', {
    startDate: '2027-03-31',
  })
  const VISION = listing('Vision Weekend Europe 2027', {
    datesApprox: 'June 2027',
  })
  const INDIA = listing('FAST: India 2027', {
    startDate: '2027-02-01',
    applicationsClose: '2026-11-30',
  })
  const pick = (
    listings: ReturnType<typeof listing>[],
    holds: Record<string, string> = {},
    sent: string[] = []
  ) => {
    const { items, held } = pickNewListings(
      listings,
      new Set(sent),
      new Map(Object.entries(holds)),
      today
    )
    return { items: items.map(i => i.name), held }
  }

  it('counts every listing with no hold, whenever it was added', () => {
    const old = { ...TAIS, dateAdded: '2026-03-01' }
    const undated = { ...ILIAD, dateAdded: null }
    expect(pick([old, CHICAGO, BARCELONA, undated, MARCH])).toEqual({
      items: [TAIS, CHICAGO, BARCELONA, ILIAD, MARCH].map(l => l.name),
      held: [],
    })
  })
  it('names the ones held until details are out, with their start, uncounted', () => {
    expect(
      pick([TAIS, SIMONS, VISION], {
        [SIMONS.id]: UNTIL,
        [VISION.id]: UNTIL,
      })
    ).toEqual({
      items: [TAIS.name],
      held: [
        {
          id: SIMONS.id,
          name: SIMONS.name,
          starts: '31 March 2027',
          soon: false,
        },
        { id: VISION.id, name: VISION.name, starts: 'June 2027', soon: false },
      ],
    })
  })
  it('neither counts nor names one for the site only', () => {
    expect(pick([TAIS, SIMONS], { [SIMONS.id]: 'Site only' })).toEqual({
      items: [TAIS.name],
      held: [],
    })
  })
  it('holds a listing whose hold it doesn’t know', () => {
    const { items, held } = pick([TAIS], { [TAIS.id]: 'Something else' })
    expect(items).toEqual([])
    expect(held.map(h => h.name)).toEqual([TAIS.name])
  })
  it('leaves out closed applications, not the closing day itself', () => {
    const closesToday = { ...BARCELONA, applicationsClose: today }
    expect(pick([INDIA, closesToday]).items).toEqual([BARCELONA.name])
  })
  it('leaves out what was in an issue or has started, held or not', () => {
    const started = listing('Started', { startDate: today })
    expect(
      pick(
        [TAIS, SIMONS, started, { ...started, id: 'heldAndStarted' }],
        { [SIMONS.id]: UNTIL, heldAndStarted: UNTIL },
        [TAIS.id, SIMONS.id]
      )
    ).toEqual({ items: [], held: [] })
  })
  it('names a held listing whose Deadline has passed', () => {
    const { held } = pick([INDIA], { [INDIA.id]: UNTIL })
    expect(held.map(h => h.name)).toEqual([INDIA.name])
  })
})

describe('startOf', () => {
  const today = '2026-12-24'
  const start = (startDate: string | null, rough: string | null = null) =>
    startOf({ startDate, datesApprox: rough }, today)
  it('is soon up to four weeks ahead', () => {
    expect(start('2027-01-21')).toEqual({
      starts: '21 January 2027',
      soon: true,
    })
    expect(start('2027-01-22').soon).toBe(false)
  })
  it('counts rough dates from their first month', () => {
    expect(start(null, 'January 2027')).toEqual({
      starts: 'January 2027',
      soon: true,
    })
    expect(start(null, 'February 2027').soon).toBe(false)
  })
  it('reads a training program’s rough start over its stand-in date', () => {
    expect(
      startOf({ startDate: '2027-01-01', startDateApprox: 'March 2027' }, today)
    ).toEqual({ starts: 'March 2027', soon: false })
  })
  it('never calls wording vaguer than a month soon', () => {
    expect(start(null, '2027')).toEqual({ starts: '2027', soon: false })
    expect(start(null)).toEqual({ starts: null, soon: false })
  })
})

describe('fundingAccepting', () => {
  const open = 'Applications open'
  it('counts an open funder, rolling or with a Deadline still to come', () => {
    expect(
      fundingAccepting(
        { applicationStatus: open, deadline: null },
        '2026-10-28'
      )
    ).toBe(true)
    expect(
      fundingAccepting(
        { applicationStatus: open, deadline: '2026-11-30' },
        '2026-10-28'
      )
    ).toBe(true)
  })
  it('still counts the closing day itself, not the day after', () => {
    const f = { applicationStatus: open, deadline: '2026-10-31' }
    expect(fundingAccepting(f, '2026-10-31')).toBe(true)
    expect(fundingAccepting(f, '2026-11-01')).toBe(false)
  })
  it('leaves out the two closed statuses and a blank one', () => {
    for (const applicationStatus of [
      'Not currently accepting applications',
      'Invite only, no applications',
      '',
    ])
      expect(
        fundingAccepting({ applicationStatus, deadline: null }, '2026-10-28')
      ).toBe(false)
  })
})

describe('pickNewFunders', () => {
  const funders = [
    {
      id: 'recStill',
      name: 'Still open',
      applicationStatus: 'Applications open',
      deadline: null,
    },
    {
      id: 'recReopened',
      name: 'Reopened',
      applicationStatus: 'Applications open',
      deadline: '2026-12-01',
    },
    {
      id: 'recClosed',
      name: 'Closed',
      applicationStatus: 'Not currently accepting applications',
      deadline: null,
    },
    {
      id: 'recInvite',
      name: 'Invite only',
      applicationStatus: 'Invite only, no applications',
      deadline: null,
    },
    {
      id: 'recPassed',
      name: 'Deadline passed since the cache',
      applicationStatus: 'Applications open',
      deadline: '2026-10-27',
    },
  ]
  it('takes funders accepting now that were not accepting at the baseline', () => {
    expect(
      pickNewFunders(funders, new Set(['recStill']), '2026-10-28').map(
        f => f.id
      )
    ).toEqual(['recReopened'])
  })
})

describe('pickNotOpenFunders', () => {
  const funder = (
    id: string,
    applicationStatus: string,
    dateAdded: string,
    deadline: string | null = null
  ) => ({ id, name: id, applicationStatus, dateAdded, deadline })
  const closed = 'Not currently accepting applications'
  const invite = 'Invite only, no applications'
  const funders = [
    funder('recSoon', closed, '2026-12-26'),
    // An older record, published only after the issue went out.
    funder('recInvite', invite, '2024-12-03'),
    funder('recKnown', closed, '2025-03-01'),
    funder('recOpen', 'Applications open', '2026-12-26'),
    funder('recOver', closed, '2026-12-26', '2026-12-28'),
    funder('recBlank', '', '2026-12-26'),
  ]
  const takenAt = '2026-12-23T06:00:00.000Z'
  const pick = (listed?: string[]) =>
    pickNotOpenFunders(funders, { takenAt, listed }, '2026-12-30').map(
      f => f.id
    )
  it('takes funders new to the site that take no applications yet', () => {
    expect(pick(['recKnown'])).toEqual(['recSoon', 'recInvite'])
  })
  it('goes by the record’s own date when the baseline has no list', () => {
    expect(pick()).toEqual(['recSoon'])
  })
})

describe('withoutWaiting', () => {
  it('drops listings already in a waiting draft and keeps errors', () => {
    const lineup = {
      events: {
        items: [
          { id: 'recA', name: 'A' },
          { id: 'recB', name: 'B' },
        ],
        held: [
          { id: 'recF', name: 'F', starts: 'May 2027', soon: false },
          { id: 'recG', name: 'G', starts: null, soon: false },
        ],
      },
      training: { error: 'couldn’t be counted just now' },
      funding: {
        items: [{ id: 'recC', name: 'C' }],
        since: 'Issue #22, 2026',
        closing: [
          { id: 'recD', name: 'D' },
          { id: 'recE', name: 'E' },
        ],
        notOpen: [
          { id: 'recH', name: 'H' },
          { id: 'recI', name: 'I' },
        ],
      },
    }
    expect(
      withoutWaiting(lineup, new Set(['recB', 'recC', 'recE', 'recF', 'recH']))
    ).toEqual({
      events: {
        items: [{ id: 'recA', name: 'A' }],
        held: [{ id: 'recG', name: 'G', starts: null, soon: false }],
      },
      training: { error: 'couldn’t be counted just now' },
      funding: {
        items: [],
        since: 'Issue #22, 2026',
        closing: [{ id: 'recD', name: 'D' }],
        notOpen: [{ id: 'recI', name: 'I' }],
      },
    })
  })
})

describe('issueLabel', () => {
  it('drops the newsletter name', () => {
    expect(issueLabel('Funding · Issue #22, 2026')).toBe('Issue #22, 2026')
  })
})

describe('addDays', () => {
  it('crosses months and years', () => {
    expect(addDays('2026-10-08', 14)).toBe('2026-10-22')
    expect(addDays('2026-12-25', 14)).toBe('2027-01-08')
  })
})

describe('pickClosingFunders', () => {
  const open = (id: string, deadline: string | null) => ({
    id,
    name: id.slice(3),
    applicationStatus: 'Applications open',
    deadline,
  })
  const funders = [
    open('recToday', '2026-10-08'),
    open('recEdge', '2026-10-22'),
    open('recLater', '2026-10-23'),
    open('recPast', '2026-10-07'),
    open('recNew', '2026-10-10'),
    open('recRolling', null),
    // A Deadline left on a funder that isn't open doesn't make it closing.
    {
      ...open('recPaused', '2026-10-15'),
      applicationStatus: 'Not currently accepting applications',
    },
  ]
  it('takes deadlines from today to two weeks on, not the new ones', () => {
    expect(
      pickClosingFunders(funders, '2026-10-08', new Set(['recNew'])).map(
        f => f.id
      )
    ).toEqual(['recToday', 'recEdge'])
  })
  it('leaves out one an earlier issue already reminded readers of', () => {
    expect(
      pickClosingFunders(
        funders,
        '2026-10-08',
        new Set(['recNew', 'recToday'])
      ).map(f => f.id)
    ).toEqual(['recEdge'])
  })
})

describe('closingKeys', () => {
  it('takes the closing section only, old heading too', () => {
    expect(
      closingKeys([
        { label: 'Newly announced', cards: [{ key: 'recNew' }] },
        {
          label: 'Closing in the next two weeks',
          cards: [{ key: 'recA' }, { key: 'recB' }],
        },
        { label: 'Closing soon', cards: [{ key: 'recC' }] },
        { label: 'Always open', cards: [{ key: 'recOpen' }] },
      ])
    ).toEqual(['recA', 'recB', 'recC'])
  })

  it('finds a closing section by its heading as built, whatever it says now', () => {
    expect(
      closingKeys([
        {
          label: 'Ending soon',
          builtLabel: 'Closing in the next two weeks',
          cards: [{ key: 'recA' }],
        },
        {
          label: 'Closing soon, sort of',
          builtLabel: 'Newly announced',
          cards: [{ key: 'recNew' }],
        },
      ])
    ).toEqual(['recA'])
  })
})
