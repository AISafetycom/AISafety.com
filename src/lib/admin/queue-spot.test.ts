import { describe, expect, it } from 'vitest'
import { MAP_TABLE_ID } from './map-editor-core'
import {
  canMoveSpot,
  movedTo,
  sitsOnMap,
  spotChange,
  spotEdits,
  spotOf,
  tidySpot,
  wantsSpot,
  withSpot,
} from './queue-spot'

describe('wantsSpot', () => {
  it('is for additions to the Field map only', () => {
    expect(wantsSpot({ type: 'Add', targetTable: MAP_TABLE_ID })).toBe(true)
    expect(wantsSpot({ type: 'Change', targetTable: MAP_TABLE_ID })).toBe(false)
    expect(wantsSpot({ type: 'Add', targetTable: 'tblOther' })).toBe(false)
    expect(wantsSpot({ type: 'Add', targetTable: null })).toBe(false)
  })
})

describe('sitsOnMap', () => {
  it('is for the Field map table only', () => {
    expect(sitsOnMap(MAP_TABLE_ID)).toBe(true)
    expect(sitsOnMap('tblOther')).toBe(false)
    expect(sitsOnMap(null)).toBe(false)
  })
})

describe('spotEdits', () => {
  it('writes both numbers, and reads back as the same place', () => {
    const at = { x: 0, y: 7.8 }
    expect(spotEdits(at)).toEqual({ x: '0', y: '7.8' })
    expect(spotOf({ x: 42.6, y: 3 }, spotEdits(at))).toEqual(at)
  })

  it('empties both for a listing taken off the map', () => {
    expect(spotEdits(null)).toEqual({ x: '', y: '' })
    expect(spotOf({ x: 42.6, y: 3 }, spotEdits(null))).toBeNull()
  })
})

describe('spotOf', () => {
  it('reads the record, with the edits over it', () => {
    expect(spotOf({ x: 3, y: 4 }, {})).toEqual({ x: 3, y: 4 })
    expect(spotOf({ x: 3, y: 4 }, { x: '5.5' })).toEqual({ x: 5.5, y: 4 })
    expect(spotOf({}, { x: '0', y: '12.3' })).toEqual({ x: 0, y: 12.3 })
  })

  it('is null while either is missing', () => {
    expect(spotOf({}, {})).toBeNull()
    expect(spotOf({ x: 3, y: null }, {})).toBeNull()
    expect(spotOf({ x: 3, y: 4 }, { y: '' })).toBeNull()
    expect(spotOf({}, { x: 'left', y: '2' })).toBeNull()
  })
})

describe('withSpot', () => {
  const suggested = { x: 34.8, y: 19.2 }

  it('fills an unplaced listing with the suggested spot', () => {
    expect(withSpot({ Description: 'New' }, {}, suggested)).toEqual({
      Description: 'New',
      x: '34.8',
      y: '19.2',
    })
  })

  it('leaves a place the record or the edits already hold', () => {
    expect(withSpot({}, { x: 1, y: 2 }, suggested)).toEqual({})
    const dragged = { x: '10', y: '11' }
    expect(withSpot(dragged, {}, suggested)).toEqual(dragged)
  })

  it('fills only the half that is missing', () => {
    expect(withSpot({ x: '10' }, {}, suggested)).toEqual({ x: '10', y: '19.2' })
  })

  it('changes nothing without a suggestion', () => {
    const edits = { Description: 'New' }
    expect(withSpot(edits, {}, null)).toBe(edits)
  })
})

describe('tidySpot', () => {
  it('rounds to one decimal and stays on the map', () => {
    expect(tidySpot(12.34, 5.67)).toEqual({ x: 12.3, y: 5.7 })
    expect(tidySpot(-4, 99)).toEqual({ x: 0, y: 32.7 })
  })
})

describe('canMoveSpot', () => {
  const change = {
    type: 'Change',
    targetTable: MAP_TABLE_ID,
    targetRecord: 'recA',
  }

  it('is for changes to a listing on the Field map only', () => {
    expect(canMoveSpot(change)).toBe(true)
    expect(canMoveSpot({ ...change, type: 'Add' })).toBe(false)
    expect(canMoveSpot({ ...change, targetTable: 'tblOther' })).toBe(false)
    expect(canMoveSpot({ ...change, targetRecord: null })).toBe(false)
  })
})

describe('spotChange', () => {
  const was = {
    'Long name': 'Forum',
    Category: ['Governance', 'Advocacy'],
    Status: 'Active',
    Scale: 'Small',
    x: 10,
    y: 12.5,
  }
  const shows = (to: Record<string, unknown>) =>
    spotChange(was, { ...was, ...to }).shows

  it('shows for a new place, size or area', () => {
    expect(shows({ x: 11 })).toBe(true)
    expect(shows({ y: '13' })).toBe(true)
    expect(shows({ x: null, y: null })).toBe(true)
    expect(shows({ Scale: 'Large' })).toBe(true)
    expect(shows({ Category: ['Advocacy', 'Governance'] })).toBe(true)
    expect(shows({ Category: 'Advocacy' })).toBe(true)
    expect(shows({ Status: 'Inactive' })).toBe(true)
  })

  it('does not show for anything else', () => {
    expect(shows({})).toBe(false)
    expect(shows({ 'Long name': 'The Forum', Link: 'https://a.org' })).toBe(
      false
    )
    // The same values as the page's edits hold them: text.
    expect(
      shows({ x: '10', y: '12.5', Category: 'Governance, Advocacy' })
    ).toBe(false)
    // A later category, or a blank Status, leaves it where it is.
    expect(shows({ Category: ['Governance', 'Strategy'] })).toBe(false)
    expect(shows({ Status: '' })).toBe(false)
  })

  it('names the area before and after', () => {
    expect(spotChange(was, { ...was, Category: 'Advocacy' })).toMatchObject({
      from: 'Governance Grove',
      to: 'Advocacy Anchorage',
    })
    expect(spotChange(was, { ...was, Status: 'Inactive' }).to).toBe(
      'Gone Graveyard'
    )
    expect(spotChange(was, { ...was, Category: '' }).to).toBeNull()
  })
})

describe('movedTo', () => {
  const base = { x: 10, y: 12.5 }

  it('edits x and y together, and keeps the other edits', () => {
    expect(movedTo({ Scale: 'Large' }, base, { x: 10, y: 13 })).toEqual({
      Scale: 'Large',
      x: '10',
      y: '13',
    })
    expect(movedTo({}, null, base)).toEqual({ x: '10', y: '12.5' })
  })

  it('is no edit back where the listing goes without it', () => {
    const edits = { Scale: 'Large', x: '1', y: '2' }
    expect(movedTo(edits, base, base)).toEqual({ Scale: 'Large' })
    expect(movedTo(edits, base, null)).toEqual({ Scale: 'Large' })
  })
})
