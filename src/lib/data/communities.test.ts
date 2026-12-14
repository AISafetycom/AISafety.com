import { describe, expect, it } from 'vitest'
import { communityFromRecord } from './communities'

function record(fields: Record<string, unknown>) {
  return {
    id: 'recCommunity000001',
    createdTime: '2026-10-01T00:00:00.000Z',
    fields: { fld6w8ff8niuQCtF8: 'A community', ...fields }, // Name
  }
}

const PLATFORM = 'fldtB4DH4pavlH2HF' // Platform
const WRANGLED = 'fld4dZD0bxWJn09Uw' // Platform wrangled
const LOCATION = 'fldxoaSbAsaLQRKGa' // Location

describe('communityFromRecord: Type (scope)', () => {
  it('is Local when the group names a place, however it meets', () => {
    expect(
      communityFromRecord(
        record({ [PLATFORM]: ['WhatsApp'], [LOCATION]: 'Peru' })
      )?.scope
    ).toBe('Local')
    expect(
      communityFromRecord(
        record({ [PLATFORM]: ['In person'], [LOCATION]: 'Lima, Peru' })
      )?.scope
    ).toBe('Local')
  })

  it('is Global with no place', () => {
    expect(
      communityFromRecord(record({ [PLATFORM]: ['Discord'] }))?.scope
    ).toBe('Global')
  })
})

describe('communityFromRecord: platform', () => {
  it('reads the old Local option as In person', () => {
    const c = communityFromRecord(
      record({ [PLATFORM]: ['Local', 'Discord'], [WRANGLED]: 'Local, Discord' })
    )
    expect(c?.platform).toEqual(['In person', 'Discord'])
    expect(c?.platformText).toBe('In person, Discord')
  })
})

// Data API v1 keeps serving type ("Online" / "In person"); since December
// 2026 it is worked out from platform.
describe('communityFromRecord: type (deprecated)', () => {
  it('follows platform', () => {
    expect(
      communityFromRecord(record({ [PLATFORM]: ['In person'] }))?.type
    ).toEqual(['In person'])
    expect(
      communityFromRecord(record({ [PLATFORM]: ['WhatsApp'] }))?.type
    ).toEqual(['Online'])
    expect(
      communityFromRecord(record({ [PLATFORM]: ['Local', 'Discord'] }))?.type
    ).toEqual(['Online', 'In person'])
  })

  it('no longer reads the old Type field', () => {
    expect(
      communityFromRecord(
        record({ [PLATFORM]: ['Discord'], fldxye7cJo7hUZUvQ: ['In person'] })
      )?.type
    ).toEqual(['Online'])
  })
})
