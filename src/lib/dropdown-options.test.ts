import { describe, expect, it } from 'vitest'
import {
  filterOptions,
  nextStartingWith,
  selectionText,
} from './dropdown-options'

const list = [
  { value: 'open', label: 'Open' },
  { value: 'soon', label: 'Not yet open' },
  { value: 'Closed' },
]

describe('filterOptions', () => {
  it('matches the text anywhere, ignoring case', () => {
    expect(filterOptions(list, ' OPEN ').map(o => o.value)).toEqual([
      'open',
      'soon',
    ])
  })
  it('lists everything for an empty box', () => {
    expect(filterOptions(list, ' ')).toEqual(list)
  })
  it('uses the value when there is no label', () => {
    expect(filterOptions(list, 'clo')).toEqual([{ value: 'Closed' }])
  })
})

describe('nextStartingWith', () => {
  it('finds the next one, going round to the top', () => {
    expect(nextStartingWith(list, 'c', -1)).toBe(2)
    expect(nextStartingWith(list, 'o', 2)).toBe(0)
  })
  it('is -1 when nothing starts with it', () => {
    expect(nextStartingWith(list, 'x', -1)).toBe(-1)
    expect(nextStartingWith([], 'x', -1)).toBe(-1)
  })
})

describe('selectionText', () => {
  it('names the first choice and counts the rest', () => {
    expect(selectionText(list, [])).toBe('')
    expect(selectionText(list, ['Closed'])).toBe('Closed')
    expect(selectionText(list, ['Closed', 'open'])).toBe('Open +1')
  })
})
