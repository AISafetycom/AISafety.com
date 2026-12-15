import { describe, expect, it } from 'vitest'
import {
  isNotePicture,
  NOTE_PICTURE_LIMITS,
  notePicturesOf,
  sentNotePictures,
  withPictures,
} from './queue-note-pictures'

const HEX = 'a'.repeat(32)
const BLOB = `https://abc123.public.blob.vercel-storage.com/queue/notes/${HEX}.png`
const DATA = 'data:image/png;base64,iVBORw0KGgo='

describe('a stored screenshot link', () => {
  it('is one of the store’s own under queue/notes/, or a data: picture', () => {
    expect(isNotePicture(BLOB)).toBe(true)
    expect(isNotePicture(BLOB.replace('.png', '.jpg'))).toBe(true)
    expect(isNotePicture(DATA)).toBe(true)
  })

  it('is nothing else: another folder, another site, another kind of file', () => {
    for (const v of [
      BLOB.replace('queue/notes/', 'queue/change-requests/'),
      BLOB.replace('public.blob.vercel-storage.com', 'example.com'),
      BLOB.replace('https:', 'http:'),
      BLOB.replace('.png', '.svg'),
      BLOB.replace(HEX, 'short'),
      `${BLOB}?x=1`,
      'data:image/svg+xml;base64,PHN2Zz4=',
      'data:text/html;base64,PGI+',
      'javascript:alert(1)',
      '',
      42,
      null,
    ]) {
      expect(isNotePicture(v)).toBe(false)
    }
  })

  it('is no data: picture over the size of one screenshot', () => {
    const big = `data:image/png;base64,${'A'.repeat(1_400_000)}`
    expect(isNotePicture(big)).toBe(false)
  })

  it('a list keeps the good ones, once each, four at most', () => {
    const other = BLOB.replace(HEX, 'b'.repeat(32))
    expect(notePicturesOf([BLOB, 'nope', BLOB, other, DATA])).toEqual([
      BLOB,
      other,
      DATA,
    ])
    const many = Array.from({ length: 6 }, (_, i) =>
      BLOB.replace(HEX, String(i).repeat(32))
    )
    expect(notePicturesOf(many)).toHaveLength(NOTE_PICTURE_LIMITS.count)
    expect(notePicturesOf('not a list')).toEqual([])
    expect(notePicturesOf(undefined)).toEqual([])
  })

  it('goes on a record only when there is one', () => {
    expect(withPictures('pictures', [BLOB])).toEqual({ pictures: [BLOB] })
    expect(withPictures('answerPictures', ['nope'])).toEqual({})
    expect(withPictures('pictures', undefined)).toEqual({})
  })
})

describe('the screenshots a page sends', () => {
  const b64 = (bytes: number) => Buffer.alloc(bytes, 1).toString('base64')

  it('nothing sent is none', () => {
    expect(sentNotePictures(undefined)).toEqual({ ok: true, pictures: [] })
    expect(sentNotePictures(null)).toEqual({ ok: true, pictures: [] })
    expect(sentNotePictures([])).toEqual({ ok: true, pictures: [] })
  })

  it('takes each one’s base64 as it came', () => {
    const one = b64(10)
    expect(sentNotePictures([{ data: one }, { data: one }])).toEqual({
      ok: true,
      pictures: [one, one],
    })
  })

  it('refuses the lot over the limits, never trims it', () => {
    const five = Array.from({ length: 5 }, () => ({ data: b64(10) }))
    expect(sentNotePictures(five)).toMatchObject({
      ok: false,
      error: 'At most 4 screenshots go with one note.',
    })
    expect(sentNotePictures([{ data: b64(1_000_001) }])).toMatchObject({
      ok: false,
      error: 'A screenshot is over 1 MB.',
    })
    const four = Array.from({ length: 4 }, () => ({ data: b64(900_000) }))
    expect(sentNotePictures(four)).toMatchObject({
      ok: false,
      error: 'The screenshots are over 3 MB together.',
    })
  })

  it('refuses anything that is not base64 in { data }', () => {
    for (const v of [
      'abc',
      [{}],
      [{ data: '' }],
      [{ data: 'not base64!' }],
      [{ data: 42 }],
      ['abc'],
      [[{ data: 'abc' }]],
    ]) {
      expect(sentNotePictures(v)).toMatchObject({ ok: false })
    }
  })
})
