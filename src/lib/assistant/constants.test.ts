import { describe, expect, it } from 'vitest'
import { suggestFormUrl } from './constants'

describe('suggestFormUrl', () => {
  it("opens the site's own form, with the page of the type", () => {
    expect(suggestFormUrl('event')).toBe('/suggest?page=events')
    expect(suggestFormUrl(' Org ')).toBe('/suggest?page=map')
  })

  it('opens it with no page chosen for no type, or one it does not know', () => {
    for (const type of [undefined, null, '', 'project', 'constructor']) {
      expect(suggestFormUrl(type)).toBe('/suggest')
    }
  })

  it('keeps the other forms apart', () => {
    for (const type of ['correction', 'contact', 'feedback', 'job']) {
      expect(suggestFormUrl(type)).toContain('airtable.com')
    }
  })
})
