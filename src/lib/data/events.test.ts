import { describe, expect, it } from 'vitest'
import { eventCardProps } from '@/app/events/card'
import { eventFromRecord } from './events'

const START = 'fldsDuvoXahPLGYEN'
const END = 'fldAAtwTu3POfROpi'
const ROUGH = 'fldf4V4N6LJDLPxcb'

const event = (dates: Record<string, string>) =>
  eventFromRecord({
    id: 'recTEST0000000001',
    fields: { fldHDwWtiBFYN9fgf: 'A symposium', ...dates },
  } as unknown as Parameters<typeof eventFromRecord>[0])!

const dateLine = (dates: Record<string, string>) =>
  eventCardProps(event(dates)).titleMeta?.find(m => m.label === 'Date')?.value

describe('an event’s dates', () => {
  it('shows exact dates as a range', () => {
    expect(dateLine({ [START]: '2027-05-14', [END]: '2027-05-16' })).toBe(
      '14 – 16 May 2027'
    )
  })

  it('shows rough dates in the organizer’s words', () => {
    expect(dateLine({ [ROUGH]: ' May 2027 ' })).toBe('May 2027')
  })

  it('never lets a stand-in date typed beside rough ones out', () => {
    const e = event({
      [ROUGH]: 'May 2027',
      [START]: '2027-05-01',
      [END]: '2027-05-31',
    })
    expect(e).toMatchObject({
      startDate: null,
      endDate: null,
      datesApprox: 'May 2027',
    })
    expect(eventCardProps(e).titleMeta?.map(m => m.value)).toContain('May 2027')
  })

  it('shows no date line when nothing is set', () => {
    expect(dateLine({})).toBeUndefined()
    expect(event({}).datesApprox).toBeNull()
  })
})
