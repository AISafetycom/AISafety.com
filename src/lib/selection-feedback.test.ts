import { describe, expect, it } from 'vitest'
import {
  MAX_QUOTE_LENGTH,
  quoteForForm,
  resourceForPath,
} from './selection-feedback'

describe('quoteForForm', () => {
  it('puts the text on one line', () => {
    expect(quoteForForm('  75-minute course\n  covering   alignment ')).toBe(
      '75-minute course covering alignment'
    )
  })

  it('cuts a very long selection at a word boundary', () => {
    const quote = quoteForForm('word '.repeat(300))
    expect(quote.length).toBeLessThanOrEqual(MAX_QUOTE_LENGTH)
    expect(quote.endsWith('word')).toBe(true)
  })
})

describe('resourceForPath', () => {
  it("is the page's own choice", () => {
    expect(resourceForPath('/self-study')).toBe('Self-study')
  })

  it("picks the recurring choice on Training's recurring view", () => {
    expect(resourceForPath('/training')).toBe('Training programs')
    expect(resourceForPath('/training', 'recurring')).toBe(
      'Recurring training programs'
    )
  })

  it('is left open on a page the form has no choice for', () => {
    expect(resourceForPath('/jobs')).toBeUndefined()
    expect(resourceForPath('/')).toBeUndefined()
  })
})
