import { describe, expect, it } from 'vitest'

import {
  byUrgency,
  nextDate,
  urgencyOf,
  type UrgentInput,
} from './queue-urgent'

const TODAY = '2026-10-04'

function add(
  fields: Record<string, unknown>,
  verdict = 'Publish'
): UrgentInput {
  return { type: 'Add', verdict, fields, changes: [] }
}

function fix(
  changes: { field: string; to: unknown }[],
  verdict = 'Fix'
): UrgentInput {
  return { type: 'Change', verdict, fields: null, changes }
}

describe('nextDate', () => {
  const next = (start: string | null, closes: string | null) =>
    nextDate({ start, closes }, TODAY, 364)
  it('is the sooner of the start and the deadline, however far', () => {
    expect(next('2027-05-14', '2026-11-20')).toBe('Closes 20 Nov')
    expect(next('2027-05-14', null)).toBe('Starts 14 May')
  })
  it('skips a date gone by, and is null with none to come', () => {
    expect(next('2027-05-14', '2026-09-01')).toBe('Starts 14 May')
    expect(next('2026-09-01', null)).toBeNull()
    expect(next(null, null)).toBeNull()
    expect(nextDate({}, TODAY, 364)).toBeNull()
    expect(next('2028-05-14', null)).toBeNull()
  })
})

describe('urgencyOf: dated additions', () => {
  it('flags a start or deadline in the next four days, soonest first', () => {
    expect(
      urgencyOf(
        add({ 'Start date': '2026-10-08', Deadline: '2026-10-07' }),
        undefined,
        TODAY
      )
    ).toEqual({ days: 3, label: 'Closes 7 Oct' })
    expect(
      urgencyOf(add({ 'Start date': '2026-10-06' }), undefined, TODAY)
    ).toEqual({ days: 2, label: 'Starts 6 Oct' })
  })

  it('says today and tomorrow, and reads a same-day deadline as the start', () => {
    expect(
      urgencyOf(
        add({ 'Start date': '2026-10-04', Deadline: '2026-10-04' }),
        undefined,
        TODAY
      )?.label
    ).toBe('Starts today')
    expect(
      urgencyOf(add({ Deadline: '2026-10-05' }), undefined, TODAY)?.label
    ).toBe('Closes tomorrow')
  })

  it('skips the past, the far future and an undated listing', () => {
    expect(
      urgencyOf(add({ 'Start date': '2026-10-03' }), undefined, TODAY)
    ).toBeNull()
    expect(
      urgencyOf(add({ 'Start date': '2026-10-09' }), undefined, TODAY)
    ).toBeNull()
    expect(urgencyOf(add({ Name: 'Some org' }), undefined, TODAY)).toBeNull()
    // the 4th day is still in
    expect(
      urgencyOf(add({ 'Start date': '2026-10-08' }), undefined, TODAY)?.days
    ).toBe(4)
  })

  it('looks past a passed deadline to an upcoming start', () => {
    expect(
      urgencyOf(
        add({ 'Start date': '2026-10-07', Deadline: '2026-10-01' }),
        undefined,
        TODAY
      )?.label
    ).toBe('Starts 7 Oct')
  })

  it('never flags what Fable says to skip, or a rule', () => {
    expect(
      urgencyOf(
        add({ 'Start date': '2026-10-06' }, "Don't publish"),
        undefined,
        TODAY
      )
    ).toBeNull()
    expect(
      urgencyOf(
        { type: 'Rule', verdict: null, fields: null, changes: [] },
        undefined,
        TODAY
      )
    ).toBeNull()
  })

  it('counts an Unsure or unjudged addition', () => {
    expect(
      urgencyOf(add({ Deadline: '2026-10-06' }, 'Unsure'), undefined, TODAY)
    ).not.toBeNull()
    expect(
      urgencyOf(
        { ...add({ Deadline: '2026-10-06' }), verdict: null },
        undefined,
        TODAY
      )
    ).not.toBeNull()
  })
})

describe('urgencyOf: fixes to live listings', () => {
  it('names what a fix corrects, strongest first', () => {
    expect(
      urgencyOf(fix([{ field: 'Hide?', to: true }]), undefined, TODAY)
    ).toEqual({ days: null, label: 'Listing closed' })
    expect(
      urgencyOf(fix([{ field: 'Publish?', to: false }]), undefined, TODAY)
        ?.label
    ).toBe('Listing closed')
    expect(
      urgencyOf(
        fix([
          { field: 'Name', to: 'X' },
          { field: 'Website', to: 'https://x.org' },
          { field: 'Deadline', to: '2027-01-01' },
        ]),
        undefined,
        TODAY
      )?.label
    ).toBe('Wrong link')
    expect(
      urgencyOf(
        fix([{ field: 'End date', to: '2026-11-29' }]),
        undefined,
        TODAY
      )?.label
    ).toBe('Wrong date')
    expect(
      urgencyOf(
        fix([{ field: 'Accepting applications?', to: 'Rolling' }]),
        undefined,
        TODAY
      )?.label
    ).toBe('Wrong status')
  })

  it('leaves tidying fixes and dismissed findings alone', () => {
    expect(
      urgencyOf(
        fix([{ field: 'Logo', to: ['https://x.org/a.png'] }]),
        undefined,
        TODAY
      )
    ).toBeNull()
    expect(
      urgencyOf(
        fix([{ field: 'Description', to: 'New words' }]),
        undefined,
        TODAY
      )
    ).toBeNull()
    expect(
      urgencyOf(
        fix([{ field: 'Hide?', to: true }], 'Dismiss'),
        undefined,
        TODAY
      )
    ).toBeNull()
  })

  it('dates a tidying fix by the listing it touches, two weeks ahead', () => {
    expect(
      urgencyOf(
        fix([{ field: 'Host name', to: 'Swiss AI Safety' }]),
        { start: '2026-10-09', closes: null },
        TODAY
      )
    ).toEqual({ days: 5, label: 'Starts 9 Oct' })
    // the 14th day is still in for a fix (an addition stops at four)
    expect(
      urgencyOf(
        fix([{ field: 'Host name', to: 'Swiss AI Safety' }]),
        { start: '2026-10-18' },
        TODAY
      )?.days
    ).toBe(14)
    expect(
      urgencyOf(
        fix([{ field: 'Host name', to: 'Swiss AI Safety' }]),
        { start: '2026-12-01' },
        TODAY
      )
    ).toBeNull()
  })

  it('goes by the corrected date over the listing’s', () => {
    expect(
      urgencyOf(
        fix([{ field: 'Deadline', to: '2026-10-11' }]),
        { start: '2026-11-20', closes: '2026-10-24' },
        TODAY
      )
    ).toEqual({ days: 7, label: 'Wrong date · Closes 11 Oct' })
  })
})

describe('byUrgency', () => {
  it('puts dated items soonest first, then undated fixes oldest first', () => {
    const rows = [
      { id: 'a', urgency: { days: null, label: '' }, createdAt: '2026-09-20' },
      { id: 'b', urgency: { days: 6, label: '' }, createdAt: '2026-10-01' },
      { id: 'c', urgency: { days: null, label: '' }, createdAt: '2026-09-10' },
      { id: 'd', urgency: { days: 1, label: '' }, createdAt: '2026-10-03' },
    ]
    expect(rows.sort(byUrgency).map(r => r.id)).toEqual(['d', 'b', 'c', 'a'])
  })

  // September 2026's visitors: /jobs 5,864, /events 2,052, /advisors 502.
  const row = (
    id: string,
    days: number | null,
    visitors: number,
    createdAt = '2026-10-01'
  ) => ({ id, urgency: { days, label: '' }, createdAt, visitors })

  it('puts a busier page first among items due as soon', () => {
    const rows = [row('events', 1, 2052), row('jobs', 1, 5864)]
    expect(rows.sort(byUrgency).map(r => r.id)).toEqual(['jobs', 'events'])
  })

  it('weighs the visitors against the days left', () => {
    // /jobs has under three times /events' visitors: an /events listing
    // closing today stays above a /jobs one closing in two days, but not
    // above one closing tomorrow.
    const rows = [
      row('jobs in 2 days', 2, 5864),
      row('events today', 0, 2052),
      row('jobs tomorrow', 1, 5864),
    ]
    expect(rows.sort(byUrgency).map(r => r.id)).toEqual([
      'jobs tomorrow',
      'events today',
      'jobs in 2 days',
    ])
  })

  it('keeps undated fixes after dated items, busiest page first', () => {
    const rows = [
      row('advisors link', null, 502, '2026-09-01'),
      row('advisors closing', 3, 502),
      row('jobs link', null, 5864, '2026-10-02'),
    ]
    expect(rows.sort(byUrgency).map(r => r.id)).toEqual([
      'advisors closing',
      'jobs link',
      'advisors link',
    ])
  })

  it('falls back to the date, then age, on equal weight', () => {
    const rows = [
      row('newer', 1, 1000, '2026-10-03'),
      row('older', 1, 1000, '2026-10-01'),
      row('same weight, later', 3, 2000),
    ]
    expect(rows.sort(byUrgency).map(r => r.id)).toEqual([
      'older',
      'newer',
      'same weight, later',
    ])
  })
})
