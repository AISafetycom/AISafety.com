import { describe, expect, it } from 'vitest'
import { RESOURCE_CHOICES } from '@/lib/site-feedback'
import {
  correctionHref,
  pageFromSlug,
  parseSuggestion,
  SUGGEST_PAGES,
  suggestHref,
  suggestionFields,
  suggestionMail,
  type Suggestion,
} from '@/lib/suggest-listing'

const form = (values: Record<string, unknown>) => ({
  get: (name: string) => values[name] ?? null,
})

const typed = {
  page: 'Events',
  name: 'AI Safety Camp',
  link: 'https://aisafety.camp',
}

const suggestion: Suggestion = {
  page: 'Events',
  name: 'AI Safety <Camp>',
  link: 'https://aisafety.camp',
}

describe('the pages', () => {
  it('each have a table, five fields and a slug of their own', () => {
    const pages = Object.values(SUGGEST_PAGES)
    expect(pages).toHaveLength(RESOURCE_CHOICES.length)
    const ids = pages.flatMap(p => [p.table, ...Object.values(p.fields)])
    expect(ids).toHaveLength(pages.length * 6)
    expect(new Set(ids).size).toBe(ids.length)
    for (const id of ids) expect(id).toMatch(/^(tbl|fld)[A-Za-z0-9]{14}$/)
    expect(new Set(pages.map(p => p.slug)).size).toBe(pages.length)
  })

  it('come back from the address their buttons open', () => {
    for (const page of RESOURCE_CHOICES) {
      const url = new URL(suggestHref(page), 'https://aisafety.com')
      expect(url.pathname).toBe('/suggest')
      expect(pageFromSlug(url.searchParams.get('page'))).toBe(page)
      const correction = new URL(correctionHref(page), url)
      expect(correction.pathname).toBe('/correction')
      expect(pageFromSlug(correction.searchParams.get('page'))).toBe(page)
    }
    expect(suggestHref()).toBe('/suggest')
  })

  it.each([undefined, '', 'Events', 'projects', ['events', 'map']])(
    'leave ?page=%j alone',
    slug => {
      expect(pageFromSlug(slug)).toBeUndefined()
    }
  )
})

describe('parseSuggestion', () => {
  it('takes the three it needs', () => {
    expect(parseSuggestion(form(typed))).toEqual({
      ok: true,
      suggestion: typed,
    })
  })

  it('takes a note and an email, and tidies what was typed', () => {
    expect(
      parseSuggestion(
        form({
          ...typed,
          name: ' AI  Safety\nCamp ',
          link: ' aisafety.camp/apply ',
          note: ' Two\r\nlines ',
          email: ' a@b.org ',
        })
      )
    ).toEqual({
      ok: true,
      suggestion: {
        page: 'Events',
        name: 'AI Safety Camp',
        link: 'https://aisafety.camp/apply',
        note: 'Two\nlines',
        email: 'a@b.org',
      },
    })
  })

  it.each([
    ['example.org', 'https://example.org'],
    ['http://example.org/a', 'http://example.org/a'],
    ['https:example.org/a', 'https://example.org/a'],
  ])('saves %s as an address that opens', (link, saved) => {
    expect(parseSuggestion(form({ ...typed, link }))).toMatchObject({
      suggestion: { link: saved },
    })
  })

  it.each([
    ['no page', { page: '' }],
    ['a page of its own making', { page: 'tblXbN9swwldwq8f7' }],
    ['no name', { name: '  ' }],
    ['a name that goes on', { name: 'x'.repeat(201) }],
    ['a file for a name', { name: new Blob(['x']) }],
    ['no link', { link: '' }],
    ['words for a link', { link: 'on their website' }],
    ['a script for a link', { link: 'javascript:alert(1)' }],
    ['a link that goes on', { link: `https://a.org/${'x'.repeat(2000)}` }],
    ['a note that goes on', { note: 'x'.repeat(5001) }],
    ['a broken email', { email: 'nope' }],
  ])('refuses %s', (_, change) => {
    expect(parseSuggestion(form({ ...typed, ...change })).ok).toBe(false)
  })
})

describe('suggestionFields', () => {
  it("fills the page's own table by field id, and only what was sent", () => {
    const f = SUGGEST_PAGES.Events.fields
    expect(suggestionFields(suggestion)).toEqual({
      table: SUGGEST_PAGES.Events.table,
      fields: {
        [f.name]: 'AI Safety <Camp>',
        [f.link]: 'https://aisafety.camp',
      },
    })
  })

  it('keeps the lines of a note, except where the field holds one', () => {
    const note = 'Two\nlines'
    const events = suggestionFields({ ...suggestion, note })
    expect(events.fields[SUGGEST_PAGES.Events.fields.note]).toBe(note)
    const study = suggestionFields({ ...suggestion, page: 'Self-study', note })
    expect(study.fields[SUGGEST_PAGES['Self-study'].fields.note]).toBe(
      'Two lines'
    )
  })
})

describe('suggestionMail', () => {
  const url = 'https://airtable.com/app/tbl/rec'

  it('gives the team everything that was sent and the row', () => {
    const mail = suggestionMail(
      { ...suggestion, note: 'A <b>note</b>', email: 'a@b.org' },
      url,
      'saved'
    )
    expect(mail.subject).toBe('AISafety.com suggestion: AI Safety <Camp>')
    for (const part of [
      'Page: Events',
      'https://aisafety.camp',
      'a@b.org',
      'A <b>note</b>',
      url,
    ]) {
      expect(mail.text).toContain(part)
    }
    expect(mail.html).toContain('AI Safety &lt;Camp&gt;')
    expect(mail.html).toContain('A &lt;b&gt;note&lt;/b&gt;')
    expect(mail.html).not.toContain('<b>note')
  })

  it('links to the suggestion in the Queue', () => {
    const mail = suggestionMail(suggestion, url, 'none')
    expect(mail.html).toContain(
      '<a href="https://aisafety.com/admin/queue/from/tbl/rec">Open in Queue</a>'
    )
    expect(mail.html).not.toContain(url)
  })

  it('sends "Reply all" to whoever suggested it, when they gave an email', () => {
    const mail = (email?: string) =>
      suggestionMail({ ...suggestion, email }, url, 'none')
    expect(mail('ada@example.org').replyTo).toBe('ada@example.org')
    expect(mail()).not.toHaveProperty('replyTo')
  })

  it('says when the logo was lost', () => {
    expect(suggestionMail(suggestion, url, 'failed').text).toContain(
      "Logo: sent, but it couldn't be saved"
    )
    expect(suggestionMail(suggestion, url, 'none').text).toContain(
      'Logo: none given'
    )
  })
})
