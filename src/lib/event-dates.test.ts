import { describe, expect, it } from 'vitest'
import {
  compareEventDates,
  eventLastDay,
  eventMonth,
  roughDatesLine,
  roughPeriod,
} from './event-dates'

const exact = (startDate: string, endDate: string | null = null) => ({
  startDate,
  endDate,
  datesApprox: null,
})
const rough = (datesApprox: string) => ({
  startDate: null,
  endDate: null,
  datesApprox,
})
const undated = { startDate: null, endDate: null, datesApprox: null }

describe('roughDatesLine', () => {
  it('starts with a capital and otherwise keeps the wording', () => {
    expect(roughDatesLine(rough('early June 2027'))).toBe('Early June 2027')
    expect(roughDatesLine(rough('May 2027'))).toBe('May 2027')
  })

  it('is null with exact dates or none', () => {
    expect(roughDatesLine(exact('2027-05-28'))).toBeNull()
    expect(roughDatesLine(undated)).toBeNull()
  })
})

describe('roughPeriod', () => {
  // The same cases as the self-test in ~/Broom/training/listing_window.py.
  it.each([
    ['May 2027', '2027-05', '2027-05-01', '2027-05-31'],
    ['in May 2027', '2027-05', '2027-05-01', '2027-05-31'],
    ['early June 2027', '2027-06', '2027-06-01', '2027-06-30'],
    ['mid-June 2027', '2027-06', '2027-06-01', '2027-06-30'],
    ['a weekend in May 2027', '2027-05', '2027-05-01', '2027-05-31'],
    ['week of 14 June 2027', '2027-06', '2027-06-01', '2027-06-20'],
    ['May or June 2027', '2027-05', '2027-05-01', '2027-06-30'],
    ['November to February 2027', '2026-11', '2026-11-01', '2027-02-28'],
    ['December 2026 to January 2027', '2026-12', '2026-12-01', '2027-01-31'],
    ['spring 2027', null, '2027-03-01', '2027-05-31'],
    ['winter 2026', null, '2026-12-01', '2027-02-28'],
    ['winter 2026–2027', null, '2026-12-01', '2027-02-28'],
    ['Q2 2027', null, '2027-04-01', '2027-06-30'],
    ['second half of 2027', null, '2027-07-01', '2027-12-31'],
    ['late 2027', null, '2027-01-01', '2027-12-31'],
    ['2027', null, '2027-01-01', '2027-12-31'],
  ])('%s', (wording, month, start, end) => {
    expect(roughPeriod(wording)).toEqual({ month, start, end })
  })

  it('is null without a year', () => {
    for (const w of ['May', 'soon', '', '  ', null, undefined])
      expect(roughPeriod(w)).toBeNull()
  })
})

describe('eventMonth', () => {
  it('is the start month, or the first month the wording names', () => {
    expect(eventMonth(exact('2027-05-14', '2027-06-02'))).toBe('2027-05')
    expect(eventMonth(rough('May 2027'))).toBe('2027-05')
  })

  it('is null for anything vaguer than a month', () => {
    expect(eventMonth(rough('spring 2027'))).toBeNull()
    expect(eventMonth(undated)).toBeNull()
  })
})

describe('eventLastDay', () => {
  it('is the last day, or the end of the rough period', () => {
    expect(eventLastDay(exact('2027-05-14', '2027-05-16'))).toBe('2027-05-16')
    expect(eventLastDay(exact('2027-05-14'))).toBe('2027-05-14')
    expect(eventLastDay(rough('May 2027'))).toBe('2027-05-31')
    expect(eventLastDay(undated)).toBeNull()
  })

  it('reads data from before the field existed', () => {
    expect(eventLastDay({ startDate: '2027-05-14', endDate: null })).toBe(
      '2027-05-14'
    )
  })
})

describe('compareEventDates', () => {
  it('puts rough dates last in their month, and undated events last', () => {
    const inOrder = [
      exact('2027-04-30'),
      exact('2027-05-01'),
      exact('2027-05-31'),
      rough('May 2027'),
      rough('May or June 2027'),
      exact('2027-06-01'),
      rough('spring 2027'),
      rough('2027'),
      undated,
    ]
    expect([...inOrder].reverse().sort(compareEventDates)).toEqual(inOrder)
  })
})
