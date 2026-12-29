import { describe, expect, it } from 'vitest'
import { emailError } from '@/lib/form-errors'

describe('emailError', () => {
  it('lets an address through, and a box left empty', () => {
    expect(emailError('a@b.org')).toBe('')
    expect(emailError(' a@b.org ')).toBe('')
    expect(emailError('')).toBe('')
    expect(emailError('   ')).toBe('')
  })

  it('names what is not an address, even one a browser would take', () => {
    for (const typed of ['alex', 'alex@', '@b.org', 'a b@c.org', 'alex@b']) {
      expect(emailError(typed)).toBe("That doesn't look like an email address.")
    }
  })
})
