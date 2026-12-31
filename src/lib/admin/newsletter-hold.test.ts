import { describe, expect, it } from 'vitest'
import {
  holdChoices,
  holdOf,
  isHoldField,
  nextHold,
  SITE_ONLY,
} from './newsletter-hold'

describe('holdOf', () => {
  it('is null for an empty field: the listing goes in the next issue', () => {
    for (const empty of [undefined, null, '', '  '])
      expect(holdOf(empty)).toBeNull()
  })
  it('is whatever the field says otherwise, known here or not', () => {
    expect(holdOf('Until details are out')).toBe('Until details are out')
    expect(holdOf('Site only')).toBe(SITE_ONLY)
    expect(holdOf('Not before May')).toBe('Not before May')
  })
})

describe('isHoldField', () => {
  it('knows the column by its name, and not the Newsletter tick', () => {
    expect(isHoldField('Newsletter hold')).toBe(true)
    expect(isHoldField('Newsletter')).toBe(false)
  })
})

describe('the choices the Queue offers', () => {
  const OPTIONS = ['Until details are out', SITE_ONLY]
  it('has no hold first, then the options as Airtable has them', () => {
    expect(holdChoices(OPTIONS, '')).toEqual(['', ...OPTIONS])
    expect(holdChoices(OPTIONS, SITE_ONLY)).toEqual(['', ...OPTIONS])
  })
  it('keeps a value that is no longer an option', () => {
    expect(holdChoices(OPTIONS, 'Not before May')).toEqual([
      '',
      ...OPTIONS,
      'Not before May',
    ])
  })
  it('steps through them all and back to no hold', () => {
    const all = holdChoices(OPTIONS, '')
    expect(nextHold(all, '')).toBe('Until details are out')
    expect(nextHold(all, 'Until details are out')).toBe(SITE_ONLY)
    expect(nextHold(all, SITE_ONLY)).toBe('')
  })
})
