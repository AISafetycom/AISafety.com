import { describe, expect, it } from 'vitest'

import { TABLE_ID as ADVISORS } from '../data/advisors'
import { TABLE_ID as COMMUNITIES } from '../data/communities'
import { TABLE_ID as EVENTS } from '../data/events'
import { TABLE_ID as FOUNDERS } from '../data/founders'
import { TABLE_ID as FUNDING } from '../data/funding'
import { TABLE_ID as MAP } from '../data/map'
import { TABLE_ID as MEDIA } from '../data/media-channels'
import { TABLE_ID as PROJECTS } from '../data/projects'
import { TABLE_ID as SELF_STUDY } from '../data/self-study'
import {
  LISTING_TABLES,
  listingHash,
  listingInHash,
  listingPageLabel,
  listingSiteUrl,
  listingState,
  queueLinkOf,
} from './queue-listing'

const RECURRING = 'tblEEIbj6dW5oS4cX'
const DATED = 'tbli1YSCpIuNY2DvL'

describe('listingState', () => {
  it('reads the two boxes, Hide? first', () => {
    expect(listingState({ 'Publish?': true })).toBe('published')
    expect(listingState({})).toBe('unpublished')
    expect(listingState({ 'Publish?': false })).toBe('unpublished')
    expect(listingState({ 'Hide?': true })).toBe('hidden')
    expect(listingState({ 'Publish?': true, 'Hide?': true })).toBe('hidden')
  })

  it('counts only a real tick', () => {
    expect(listingState({ 'Publish?': 'true' })).toBe('unpublished')
    expect(listingState({ 'Hide?': 1 })).toBe('unpublished')
  })
})

describe('listingPageLabel', () => {
  it('names the recurring view', () => {
    expect(listingPageLabel({ table: DATED, page: '/training' })).toBe(
      '/training'
    )
    expect(listingPageLabel({ table: RECURRING, page: '/training' })).toBe(
      '/training (recurring)'
    )
  })
})

describe('listingSiteUrl', () => {
  const at = (table: string, state: 'published' | 'unpublished' | 'hidden') =>
    listingSiteUrl({
      table,
      record: 'recLfD9z9MnrA9987',
      page: '/training',
      state,
    })

  it("lands on a published listing's card", () => {
    expect(at(DATED, 'published')).toBe(
      'https://aisafety.com/training#recLfD9z9MnrA9987'
    )
    expect(at(RECURRING, 'published')).toBe(
      'https://aisafety.com/training?view=recurring#recLfD9z9MnrA9987'
    )
  })

  it('has no live card for a listing the site does not show', () => {
    expect(at(DATED, 'unpublished')).toBeNull()
    expect(at(DATED, 'hidden')).toBeNull()
  })
})

describe('LISTING_TABLES', () => {
  it('names the tables the pages read', () => {
    expect(Object.fromEntries(LISTING_TABLES)).toEqual({
      [EVENTS]: '/events',
      [DATED]: '/training',
      [RECURRING]: '/training',
      [MAP]: '/map',
      [COMMUNITIES]: '/communities',
      [SELF_STUDY]: '/self-study',
      [FUNDING]: '/funding',
      [MEDIA]: '/media-channels',
      [ADVISORS]: '/advisors',
      [FOUNDERS]: '/founders',
      [PROJECTS]: '/projects',
    })
  })
})

describe('a listing in the address', () => {
  const rec = 'recLfD9z9MnrA9987'

  it('goes there and back', () => {
    expect(listingInHash(listingHash(rec))).toBe(rec)
  })

  it("is not an item's hash, nor anything else", () => {
    for (const hash of ['', `#${rec}`, '#listing-', `#listing-${rec}x`]) {
      expect(listingInHash(hash)).toBeNull()
    }
  })
})

describe('queueLinkOf', () => {
  const rec = 'recLfD9z9MnrA9987'
  const at = (table: string, rest = rec) =>
    `https://airtable.com/appAAAAAAAAAAAAAA/${table}/${rest}`

  it('opens a listing in the Queue, however its link is written', () => {
    const want = `/admin/queue#listing-${rec}`
    expect(queueLinkOf(at(DATED))).toBe(want)
    expect(queueLinkOf(at(MAP, `viwAAAAAAAAAAAAAA/${rec}?blocks=hide`))).toBe(
      want
    )
    expect(queueLinkOf(at(EVENTS, `${rec}/`))).toBe(want)
  })

  it('opens a Queue row as its item', () => {
    expect(queueLinkOf(at('tblonlKwIFJ7Aa8QN'))).toBe(`/admin/queue#${rec}`)
  })

  it('leaves the item it is read on in Airtable', () => {
    expect(queueLinkOf(at(DATED), [null, rec])).toBeNull()
    expect(queueLinkOf(at('tblonlKwIFJ7Aa8QN'), [rec, null])).toBeNull()
  })

  it('leaves what the Queue cannot show, and every other address', () => {
    for (const href of [
      at('tblyLelYCQjP6w3nV'), // Jobs
      `https://airtable.com/appAAAAAAAAAAAAAA/${DATED}`,
      'https://airtable.com/appAAAAAAAAAAAAAA/pagAAAAAAAAAAAAAA/form',
      `https://airtable.com.example.org/appAAAAAAAAAAAAAA/${DATED}/${rec}`,
      `https://example.org/?u=${at(DATED)}`,
      'https://securityandtechnology.org/andrew-carnegie/',
    ]) {
      expect(queueLinkOf(href), href).toBeNull()
    }
  })
})
