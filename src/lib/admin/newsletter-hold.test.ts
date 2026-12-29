import { describe, expect, it } from 'vitest'
import { holdOf, isHoldField, SITE_ONLY } from './newsletter-hold'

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
