import { describe, expect, it } from 'vitest'
import {
  MAX_FILE_BYTES,
  MAX_PAGES,
  MAX_PICTURE_BYTES,
  MAX_PICTURES,
  parseSitePages,
  picturesThatFit,
  sitePagesFileName,
  sitePagesMarkdown,
  sitePagesMessage,
  sitePictureFileName,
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

// A 1×1 PNG.
const PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
const picture = (over: Record<string, unknown> = {}) => ({
  key: 'https://alignment.dais.princeton.edu/logo.png',
  url: 'https://alignment.dais.princeton.edu/logo.png',
  page: 'https://alignment.dais.princeton.edu/',
  kind: 'header',
  alt: 'Princeton AI Alignment and Safety',
  data: `data:image/png;base64,${PNG}`,
  ...over,
})

describe('the pictures', () => {
  it('takes the pictures and the ones it could not copy', () => {
    const sp = parseSitePages({
      ...sent,
      pictures: [
        picture(),
        picture({
          url: null,
          kind: 'logo',
          data: 'data:image/svg+xml;base64,PHN2Zy8+',
        }),
      ],
      missed: [
        {
          url: 'https://cdn.example.org/og.jpg',
          page: 'https://alignment.dais.princeton.edu/',
          kind: 'share image',
          why: 'its server would not let it be copied',
        },
      ],
    })!
    expect(sp.pictures).toHaveLength(2)
    expect(sp.pictures[0]).toMatchObject({
      type: 'image/png',
      data: PNG,
      kind: 'header',
      bytes: 70,
    })
    expect(sp.pictures[1]).toMatchObject({ url: null, type: 'image/svg+xml' })
    expect(sp.missed).toHaveLength(1)
  })

  it('drops anything that is not a picture, or is too big', () => {
    const sp = parseSitePages({
      ...sent,
      pictures: [
        picture({ data: `data:text/html;base64,${PNG}` }),
        picture({ data: 'data:image/png;base64,not base64!' }),
        picture({ kind: 'banner' }),
        picture({ page: 'javascript:alert(1)' }),
        picture({ url: 'javascript:alert(1)' }),
        picture({
          data: `data:image/png;base64,${'A'.repeat(Math.ceil((MAX_PICTURE_BYTES + 3) / 3) * 4)}`,
        }),
      ],
      missed: [
        { url: 'file:///etc/passwd', page: 'https://a.org/', kind: 'logo' },
      ],
    })!
    // The bad address on a good picture is dropped, the picture kept.
    expect(sp.pictures).toHaveLength(1)
    expect(sp.pictures[0].url).toBeNull()
    expect(sp.missed).toHaveLength(0)
  })

  it('takes no more pictures than one message has room for', () => {
    const sp = parseSitePages({
      ...sent,
      pictures: Array.from({ length: 10 }, () => picture()),
    })!
    expect(sp.pictures).toHaveLength(MAX_PICTURES)
  })

  it('pages without pictures still parse', () => {
    expect(parseSitePages(sent)?.pictures).toEqual([])
  })

  it('names each picture file by its place and kind', () => {
    expect(sitePictureFileName(0, 'header', 'image/png')).toBe(
      'picture-1-header.png'
    )
    expect(sitePictureFileName(3, 'share image', 'image/jpeg')).toBe(
      'picture-4-share-image.jpg'
    )
  })

  it('attaches pictures in order while they fit', () => {
    expect(picturesThatFit(100, [50, 50, 50], 250)).toBe(3)
    expect(picturesThatFit(100, [50, 200, 10], 250)).toBe(1)
    expect(picturesThatFit(300, [10], 250)).toBe(0)
  })

  it('lists the pictures in the pages file', () => {
    const sp = parseSitePages({
      ...sent,
      pictures: [picture(), picture({ kind: 'icon', alt: '' })],
      missed: [
        {
          url: 'https://cdn.example.org/og.jpg',
          page: 'https://alignment.dais.princeton.edu/',
          kind: 'share image',
          why: 'its server would not let it be copied',
        },
      ],
    })!
    const md = sitePagesMarkdown(
      sp,
      [{ name: 'picture-1-header.png', picture: sp.pictures[0] }],
      [sp.pictures[1]]
    )
    expect(md).toContain('## Pictures from the site')
    expect(md).toContain(
      '- picture-1-header.png: in the header of https://alignment.dais.princeton.edu/ (its text: "Princeton AI Alignment and Safety"), from https://alignment.dais.princeton.edu/logo.png'
    )
    expect(md).toContain(
      "- https://alignment.dais.princeton.edu/logo.png: the site's icon, from https://alignment.dais.princeton.edu/; copied, but it would have made the message too big"
    )
    expect(md).toContain(
      '- https://cdn.example.org/og.jpg: the picture shared on social media by https://alignment.dais.princeton.edu/; not copied, as its server would not let it be copied'
    )
    expect(md).toContain('are attached as files of their own')
  })

  it('says when no pictures came', () => {
    const md = sitePagesMarkdown(parseSitePages(sent)!)
    expect(md).toContain('No pictures came with them.')
    expect(md).not.toContain('## Pictures from the site')
  })

  it('counts the pictures in the message', () => {
    expect(sitePagesMessage(parseSitePages(sent)!, 2)).toContain(
      'pages-alignment.dais.princeton.edu.md, attached, with 2 pictures from the site. Please read them'
    )
  })
})
