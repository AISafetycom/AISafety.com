import { describe, expect, it } from 'vitest'
import { SITE_CORRECTIONS } from '../site-feedback'
import { CHANGE_PAGES } from './change-tool'
import {
  base64Bytes,
  CHANGE_LIMITS,
  correctionRow,
  correctionText,
  notFileable,
  parseChangeRequest,
  pictureType,
  resourceFor,
  safeQuery,
  type ChangeRequest,
} from './change-request'

const RECORD = 'recAbCdEfGhIjKlMn'
const PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0,
]).toString('base64')

function ok(body: unknown): ChangeRequest {
  const parsed = parseChangeRequest(body)
  if (!parsed.ok) throw new Error(parsed.error)
  return parsed.request
}

function refused(body: unknown): string {
  const parsed = parseChangeRequest(body)
  if (parsed.ok) throw new Error('was accepted')
  return parsed.error
}

describe('parseChangeRequest', () => {
  it('takes a plain request', () => {
    expect(
      ok({ record: RECORD, text: ' The link is dead. ', path: '/communities' })
    ).toEqual({
      record: RECORD,
      text: 'The link is dead.',
      path: '/communities',
      pictures: [],
    })
  })

  it('keeps the page’s filters, the card’s words and the screenshots', () => {
    const r = ok({
      record: RECORD,
      text: 'x',
      path: '/training',
      query: 'view=recurring&focus=Governance',
      card: 'ARENA\n  A course   in London',
      pictures: [{ data: PNG }],
    })
    expect(r.query).toBe('view=recurring&focus=Governance')
    expect(r.card).toBe('ARENA A course in London')
    expect(r.pictures).toEqual([{ data: PNG }])
  })

  it('refuses anything that is not a record id', () => {
    for (const record of ['', 'rec123', 'tblAbCdEfGhIjKlMn', `${RECORD}'`]) {
      expect(refused({ record, text: 'x', path: '/events' })).toMatch(/listing/)
    }
  })

  it('refuses no words, and too many', () => {
    expect(refused({ record: RECORD, text: '  ', path: '/events' })).toMatch(
      /what should change/
    )
    expect(
      refused({
        record: RECORD,
        text: 'x'.repeat(CHANGE_LIMITS.text + 1),
        path: '/events',
      })
    ).toMatch(/3000/)
  })

  it('refuses a path or filters that could carry a link', () => {
    expect(
      refused({ record: RECORD, text: 'x', path: 'https://evil.example' })
    ).toMatch(/page/)
    expect(
      refused({
        record: RECORD,
        text: 'x',
        path: '/events',
        query: 'a=https://evil.example',
      })
    ).toMatch(/filters/)
  })

  it('refuses a fifth screenshot, one that is not base64, and one too big', () => {
    const five = Array.from({ length: 5 }, () => ({ data: PNG }))
    expect(
      refused({ record: RECORD, text: 'x', path: '/events', pictures: five })
    ).toMatch(/At most 4/)
    expect(
      refused({
        record: RECORD,
        text: 'x',
        path: '/events',
        pictures: [{ data: 'data:image/png;base64,AAAA' }],
      })
    ).toMatch(/could not be read/)
    const big = 'A'.repeat(Math.ceil((CHANGE_LIMITS.pictureBytes + 3) / 3) * 4)
    expect(
      refused({
        record: RECORD,
        text: 'x',
        path: '/events',
        pictures: [{ data: big }],
      })
    ).toMatch(/1 MB/)
  })

  it('refuses screenshots over 3 MB together', () => {
    const each = 'A'.repeat(Math.floor(900_000 / 3) * 4)
    expect(
      refused({
        record: RECORD,
        text: 'x',
        path: '/events',
        pictures: [
          { data: each },
          { data: each },
          { data: each },
          { data: each },
        ],
      })
    ).toMatch(/3 MB/)
  })
})

describe('safeQuery', () => {
  it('passes the site’s own filters on, without the question mark', () => {
    expect(safeQuery('?view=recurring&focus=AI%20governance')).toBe(
      'view=recurring&focus=AI%20governance'
    )
    expect(safeQuery('')).toBe('')
  })

  it('leaves out one that is long or unusual, which the route would refuse', () => {
    for (const search of [
      '?a=https://x.example',
      '?q=it’s',
      `?q=${'x'.repeat(400)}`,
    ]) {
      expect(safeQuery(search)).toBe('')
    }
    const kept = safeQuery('?country=Japan')
    expect(
      parseChangeRequest({
        record: RECORD,
        text: 'x',
        path: '/communities',
        query: kept,
      }).ok
    ).toBe(true)
  })
})

describe('base64Bytes', () => {
  it('counts the bytes, padding aside', () => {
    expect(base64Bytes(Buffer.from('a').toString('base64'))).toBe(1)
    expect(base64Bytes(Buffer.from('ab').toString('base64'))).toBe(2)
    expect(base64Bytes(Buffer.from('abc').toString('base64'))).toBe(3)
  })
})

describe('pictureType', () => {
  it('reads the type off the file', () => {
    expect(pictureType(Buffer.from(PNG, 'base64'))).toBe('image/png')
    expect(pictureType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe(
      'image/jpeg'
    )
    expect(pictureType(new TextEncoder().encode('GIF89a...'))).toBe('image/gif')
    expect(pictureType(new TextEncoder().encode('RIFF1234WEBPVP8 '))).toBe(
      'image/webp'
    )
  })

  it('knows nothing else, a drawing as code included', () => {
    expect(pictureType(new TextEncoder().encode('<svg xmlns='))).toBeNull()
    expect(pictureType(new TextEncoder().encode('RIFF1234WAVE'))).toBeNull()
    expect(pictureType(new Uint8Array())).toBeNull()
  })
})

describe('resourceFor and notFileable', () => {
  it('names the corrections table’s choice for each page', () => {
    expect(resourceFor({ table: 'tblX', page: '/map' })).toBe('Field map')
    expect(resourceFor({ table: 'tblX', page: '/founders' })).toBe(
      'Founder toolkit'
    )
    expect(resourceFor({ table: 'tblX', page: '/training' })).toBe(
      'Training programs'
    )
    expect(resourceFor({ table: 'tblEEIbj6dW5oS4cX', page: '/training' })).toBe(
      'Recurring training programs'
    )
  })

  it('has a choice for every page the tool works on', () => {
    for (const page of CHANGE_PAGES) {
      expect(resourceFor({ table: 'tblX', page })).not.toBeNull()
    }
    expect(resourceFor({ table: 'tblX', page: '/jobs' })).toBeNull()
  })

  it('files nothing for a retired page, a suggestion or a hidden listing', () => {
    expect(
      notFileable({ table: 'tblX', page: '/projects', state: 'published' })
    ).toMatch(/not filed/)
    expect(
      notFileable({ table: 'tblX', page: '/events', state: 'unpublished' })
    ).toMatch(/own Queue item/)
    expect(
      notFileable({ table: 'tblX', page: '/events', state: 'hidden' })
    ).toMatch(/hidden/)
    expect(
      notFileable({ table: 'tblX', page: '/events', state: 'published' })
    ).toBeNull()
  })
})

describe('correctionText', () => {
  const listing = {
    table: 'tblX',
    record: RECORD,
    page: '/communities',
    name: 'AI Safety Tokyo',
    link: 'https://aisafety.tokyo',
  }
  const at = new Date('2026-12-11T05:00:00Z')

  it('puts the person’s words first, then the listing’s link, then the screenshots', () => {
    const text = correctionText({
      request: {
        record: RECORD,
        text: 'The meetup moved to https://new.example/meet',
        path: '/communities',
        query: 'country=Japan',
        card: 'AI Safety Tokyo A community in Tokyo',
        pictures: [],
      },
      by: 'Rob Grayson',
      listing,
      pictureUrls: ['https://blob.example/a.png', 'https://blob.example/b.png'],
      at,
    })
    expect(text).toBe(
      [
        'The meetup moved to https://new.example/meet',
        '',
        'Filed by Rob Grayson with "Change a listing" on aisafety.com/communities?country=Japan, 11 December 2026. No reply is needed.',
        `Listing: AI Safety Tokyo (record ${RECORD}).`,
        'Its link on the site: https://aisafety.tokyo',
        'Its card read: AI Safety Tokyo A community in Tokyo',
        'Screenshots:',
        'https://blob.example/a.png',
        'https://blob.example/b.png',
      ].join('\n')
    )
    // The Mac takes the first link as the listing's website.
    const links = text.match(/https?:\/\/[^\s<>"']+/g) ?? []
    expect(links[0]).toBe('https://new.example/meet')
    expect(links[1]).toBe('https://aisafety.tokyo')
  })

  it('leaves out what there is none of', () => {
    const text = correctionText({
      request: { record: RECORD, text: 'x', path: '/map', pictures: [] },
      by: 'Rob Grayson',
      listing: { ...listing, link: null },
      pictureUrls: [],
      at,
    })
    expect(text).not.toMatch(/Its link|Its card|Screenshot/)
    expect(text).toMatch(/on aisafety\.com\/map, 11 December 2026/)
  })
})

describe('correctionRow', () => {
  it('fills the visitor form’s fields, with no email', () => {
    const row = correctionRow({
      text: 'words',
      listing: {
        table: 'tblEEIbj6dW5oS4cX',
        record: RECORD,
        page: '/training',
        name: 'ARENA',
        link: null,
      },
      path: '/training',
    })
    expect(row.table).toBe(SITE_CORRECTIONS.table)
    expect(row.fields).toEqual({
      [SITE_CORRECTIONS.correction]: 'words',
      [SITE_CORRECTIONS.page]: 'training',
      [SITE_CORRECTIONS.listingName]: 'ARENA',
      [SITE_CORRECTIONS.resource]: 'Recurring training programs',
    })
    expect(row.fields[SITE_CORRECTIONS.email]).toBeUndefined()
  })
})
