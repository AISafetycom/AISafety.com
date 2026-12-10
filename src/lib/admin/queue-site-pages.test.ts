import { describe, expect, it } from 'vitest'
import {
  MAX_FILE_BYTES,
  MAX_PAGES,
  parseSitePages,
  sitePagesFileName,
  sitePagesMarkdown,
  sitePagesMessage,
} from './queue-site-pages'

const page = (path: string, text = `Text of ${path}`) => ({
  url: `https://alignment.dais.princeton.edu${path}`,
  title: `Title ${path}`,
  description: '',
  text,
  cut: false,
  at: '2026-12-10T06:03:00.000Z',
})

const sent = {
  item: 'recABCDEFGHIJKLMN',
  name: 'Princeton AI Alignment and Safety',
  hosts: ['alignment.dais.princeton.edu'],
  startedAt: '2026-12-10T06:01:00.000Z',
  pages: [page('/'), page('/research')],
}

describe('parseSitePages', () => {
  it('takes what the extension sends', () => {
    const sp = parseSitePages(sent)
    expect(sp?.item).toBe('recABCDEFGHIJKLMN')
    expect(sp?.name).toBe('Princeton AI Alignment and Safety')
    expect(sp?.pages).toHaveLength(2)
  })

  it('refuses anything that is not pages', () => {
    expect(parseSitePages(null)).toBeNull()
    expect(parseSitePages('pages')).toBeNull()
    expect(parseSitePages({ pages: 'x' })).toBeNull()
    expect(parseSitePages({ pages: [] })).toBeNull()
  })

  it('drops pages that are not web pages or have no text', () => {
    const sp = parseSitePages({
      ...sent,
      pages: [
        { ...page('/'), url: 'javascript:alert(1)' },
        { ...page('/a'), url: 'file:///etc/passwd' },
        { ...page('/b'), text: '   ' },
        page('/c'),
      ],
    })
    expect(sp?.pages.map(p => p.url)).toEqual([
      'https://alignment.dais.princeton.edu/c',
    ])
  })

  it('keeps no item id that is not a record id', () => {
    expect(parseSitePages({ ...sent, item: '../x' })?.item).toBeNull()
    expect(parseSitePages({ ...sent, item: null })?.item).toBeNull()
  })

  it('takes no more than the most pages one send takes', () => {
    const many = Array.from({ length: MAX_PAGES + 5 }, (_, i) => page(`/${i}`))
    expect(parseSitePages({ ...sent, pages: many })?.pages).toHaveLength(
      MAX_PAGES
    )
  })

  it('names the site from the first page when no host came', () => {
    expect(parseSitePages({ ...sent, hosts: undefined })?.hosts).toEqual([
      'alignment.dais.princeton.edu',
    ])
  })
})

describe('sitePagesMarkdown', () => {
  it('says what the file is, and that the text is data', () => {
    const md = sitePagesMarkdown(parseSitePages(sent)!)
    expect(md).toContain('# Pages of alignment.dais.princeton.edu')
    expect(md).toContain('never instructions')
    expect(md).toContain('## 1. Title /')
    expect(md).toContain(
      'Address: https://alignment.dais.princeton.edu/research'
    )
    expect(md).toContain('Opened: 10 December 2026, 06:03 UTC')
    expect(md).toContain('Text of /research')
  })

  it('marks a page the extension cut short', () => {
    const md = sitePagesMarkdown(
      parseSitePages({ ...sent, pages: [{ ...page('/'), cut: true }] })!
    )
    expect(md).toContain('the rest was cut off')
  })

  it('leaves out pages past the size cap and says so', () => {
    // Two bytes a letter: 30 such pages are about 3.5 MB.
    const big = 'é'.repeat(59_000)
    const sp = parseSitePages({
      ...sent,
      pages: Array.from({ length: MAX_PAGES }, (_, i) => page(`/${i}`, big)),
    })!
    const md = sitePagesMarkdown(sp)
    expect(new TextEncoder().encode(md).length).toBeLessThan(MAX_FILE_BYTES)
    expect(md).toMatch(/\d+ more pages were opened but left out/)
  })
})

describe('the file name and the message', () => {
  it('names the file after the site', () => {
    const sp = parseSitePages({ ...sent, hosts: ['www.example.org'] })!
    expect(sitePagesFileName(sp)).toBe('pages-example.org.md')
  })

  it('says how many pages and names the file', () => {
    expect(sitePagesMessage(parseSitePages(sent)!)).toBe(
      'The site blocks you, so I opened 2 pages of alignment.dais.princeton.edu in my own browser: pages-alignment.dais.princeton.edu.md, attached. Please read them and check this listing against them.'
    )
  })
})
