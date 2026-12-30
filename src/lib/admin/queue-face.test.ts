import { describe, expect, it } from 'vitest'
import {
  isListingName,
  listFace,
  recordFace,
  withFaces,
  type FaceItem,
} from './queue-face'

const OLD = 'https://x.public.blob.vercel-storage.com/old.webp'
const NEW = 'https://x.public.blob.vercel-storage.com/new.webp'
const LIVE = 'https://x.public.blob.vercel-storage.com/live.webp'

const item = (over: Partial<FaceItem> = {}): FaceItem => ({
  name: 'Loss of Control',
  logo: OLD,
  changes: [],
  edits: {},
  ...over,
})

describe('listFace', () => {
  it('is the row’s own name and picture when nothing has changed', () => {
    expect(listFace(item())).toEqual({ name: 'Loss of Control', logo: OLD })
  })

  it('takes an edited name and picture', () => {
    expect(
      listFace(
        item({ edits: { Name: ' Loss of Control (Boston) ', Logo: NEW } })
      )
    ).toEqual({ name: 'Loss of Control (Boston)', logo: NEW })
  })

  it('reads the name column of every page, and no other name', () => {
    expect(listFace(item({ edits: { 'Long name': 'A' } })).name).toBe('A')
    expect(listFace(item({ edits: { 'Project Name': 'B' } })).name).toBe('B')
    expect(
      listFace(item({ edits: { 'Host name': 'C', 'Short name': 'D' } })).name
    ).toBe('Loss of Control')
    expect(isListingName('Long name for cards')).toBe(false)
  })

  it('keeps the name it had when an edit empties the field', () => {
    expect(listFace(item({ edits: { Name: '' } })).name).toBe('Loss of Control')
  })

  it('shows no picture once an edit takes it off', () => {
    expect(listFace(item({ edits: { Logo: '' } })).logo).toBeNull()
  })

  it('takes the first of several links, and ignores a bare file name', () => {
    expect(listFace(item({ edits: { Logo: `${NEW}, ${LIVE}` } })).logo).toBe(
      NEW
    )
    expect(listFace(item({ edits: { Logo: 'old.webp' } })).logo).toBe(OLD)
  })

  it('leaves /map’s pin file out of the list', () => {
    expect(listFace(item({ edits: { 'Logo (for map)': NEW } })).logo).toBe(OLD)
    expect(listFace(item({ edits: { 'Logo (for cards)': NEW } })).logo).toBe(
      NEW
    )
  })

  it('shows what a change proposes, as its card does', () => {
    const changes = [
      { field: 'Name', to: 'Loss of Control (Edison)' },
      { field: 'Logo', to: [{ url: NEW, filename: 'new.webp' }] },
    ]
    expect(listFace(item({ changes }))).toEqual({
      name: 'Loss of Control (Edison)',
      logo: NEW,
    })
    // an edit to the proposal wins over it
    expect(listFace(item({ changes, edits: { Name: 'Edison' } })).name).toBe(
      'Edison'
    )
  })

  it('goes back to the listing’s own for a field left out or changed by Fable', () => {
    const changes = [{ field: 'Name', to: 'Proposed' }]
    const record = { name: 'On the listing' }
    expect(
      listFace(
        item({ changes, record, leftOut: ['Name'], edits: { Name: 'Typed' } })
      ).name
    ).toBe('On the listing')
    expect(listFace(item({ changes, record, kept: ['Name'] })).name).toBe(
      'On the listing'
    )
  })

  it('follows the record when it was renamed in Airtable', () => {
    const record = { name: 'Renamed', logo: LIVE }
    expect(listFace(item({ record }))).toEqual({ name: 'Renamed', logo: LIVE })
    expect(listFace(item({ record: { logo: null } })).logo).toBeNull()
    expect(listFace(item({ record, edits: { Name: 'Typed' } })).name).toBe(
      'Typed'
    )
  })

  it('passes over a picture whose link has stopped working', () => {
    const record = { logo: LIVE }
    expect(listFace(item({ record }), url => url === LIVE).logo).toBe(OLD)
    expect(listFace(item({ record }), () => true).logo).toBeNull()
  })
})

describe('recordFace', () => {
  it('reads the name and the card’s picture', () => {
    expect(
      recordFace({
        'Host name': 'Host',
        'Long name': 'Lab',
        'Logo (for map)': [NEW],
        'Logo (for cards)': [LIVE],
      })
    ).toEqual({ name: 'Lab', logo: LIVE })
  })

  it('says a record has no picture only when it knows', () => {
    expect(recordFace({ Name: 'Lab' })).toEqual({ name: 'Lab' })
    expect(recordFace({ Name: 'Lab' }, true)).toEqual({
      name: 'Lab',
      logo: null,
    })
    expect(recordFace({ Logo: [] })).toEqual({ logo: null })
    // only the pin file: the list goes on showing what it has
    expect(recordFace({ 'Logo (for map)': [NEW] }, true)).toEqual({})
  })
})

describe('withFaces', () => {
  it('lays what was read over what was known', () => {
    const was = { a: { name: 'A', logo: OLD } }
    expect(withFaces(was, { a: { name: 'A2' }, b: { name: 'B' } })).toEqual({
      a: { name: 'A2', logo: OLD },
      b: { name: 'B' },
    })
  })

  it('hands back the same object when nothing is new', () => {
    const was = { a: { name: 'A', logo: OLD } }
    expect(withFaces(was, { a: { name: 'A' } })).toBe(was)
    expect(withFaces(was, {})).toBe(was)
  })
})
