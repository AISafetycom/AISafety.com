import { describe, expect, it } from 'vitest'
import {
  putBackNote,
  removedNote,
  sectionHeldNote,
} from './newsletter-removal-notes'

describe('what the page says of a listing after Remove', () => {
  it('promises a later issue only without a hold', () => {
    expect(removedNote({ status: 'unticked' }, false)).toContain(
      'can go in a later issue'
    )
    for (const hold of ['Site only', 'Until details are out'])
      expect(removedNote({ status: 'unticked', hold }, false)).toBe(
        ` Its Newsletter hold is “${hold}”, so it stays out of later issues.`
      )
  })
  it('counts a section’s held listings on their own', () => {
    expect(sectionHeldNote(0)).toBe('')
    expect(sectionHeldNote(1)).toBe(
      ' One listing has a Newsletter hold and stays out of later issues.'
    )
    expect(sectionHeldNote(3)).toBe(
      ' 3 listings have a Newsletter hold and stay out of later issues.'
    )
  })
})

describe('and after Undo or Put back', () => {
  it('says what became of the hold', () => {
    const ticked = ' Its Newsletter box in Airtable is ticked again'
    expect(putBackNote({ status: 'ticked' })).toBe(`${ticked}.`)
    expect(putBackNote({ status: 'ticked', undone: 'Site only' })).toBe(
      `${ticked} and its hold (“Site only”) emptied.`
    )
    expect(
      putBackNote({
        status: 'ticked',
        undone: 'Site only',
        hold: 'Until details are out',
      })
    ).toBe(`${ticked} and its hold is back to “Until details are out”.`)
    expect(putBackNote({ status: 'ticked', hold: 'Site only' })).toBe(
      `${ticked}. Its Newsletter hold is still “Site only”.`
    )
  })
  it('says nothing when there was nothing to tick', () => {
    expect(putBackNote({ status: 'none', why: 'not a listing' })).toBe('')
    expect(putBackNote(undefined)).toBe('')
  })
})
