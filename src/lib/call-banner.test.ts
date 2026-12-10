import { describe, expect, it } from 'vitest'
import {
  CALL_BANNER_ENDS,
  COUNTRY_MAX_AGE_MS,
  callBannerShows,
  freshCountry,
} from './call-banner'

const before = Date.parse('2026-12-10T12:00:00Z')

describe('callBannerShows', () => {
  it('shows to visitors in the USA before the end date', () => {
    expect(callBannerShows({ country: 'US', closed: false, now: before })).toBe(
      true
    )
  })

  it('never shows outside the USA or when the country is unknown', () => {
    expect(callBannerShows({ country: 'GB', closed: false, now: before })).toBe(
      false
    )
    expect(callBannerShows({ country: null, closed: false, now: before })).toBe(
      false
    )
  })

  it('stays hidden once closed', () => {
    expect(callBannerShows({ country: 'US', closed: true, now: before })).toBe(
      false
    )
  })

  it('switches itself off at midnight Pacific on 15 January 2027', () => {
    const lastMinute = Date.parse('2027-01-14T23:59:00-08:00')
    expect(
      callBannerShows({ country: 'US', closed: false, now: lastMinute })
    ).toBe(true)
    expect(
      callBannerShows({ country: 'US', closed: false, now: CALL_BANNER_ENDS })
    ).toBe(false)
  })
})

describe('freshCountry', () => {
  const at = before
  const stored = (country: unknown) => JSON.stringify({ country, at })

  it('returns a remembered country while it is fresh', () => {
    expect(freshCountry(stored('US'), at + 1000)).toBe('US')
    expect(freshCountry(stored(null), at + 1000)).toBe(null)
  })

  it('asks again once it is a week old', () => {
    expect(
      freshCountry(stored('US'), at + COUNTRY_MAX_AGE_MS + 1)
    ).toBeUndefined()
  })

  it('asks again when nothing usable is stored', () => {
    expect(freshCountry(null, at)).toBeUndefined()
    expect(freshCountry('not json', at)).toBeUndefined()
    expect(freshCountry(JSON.stringify({ country: 'US' }), at)).toBeUndefined()
    expect(freshCountry(stored(42), at)).toBeUndefined()
  })
})
