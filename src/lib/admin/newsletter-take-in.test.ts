import { describe, expect, it } from 'vitest'
import {
  introParagraphs,
  keepTyped,
  linksLost,
  takeInCards,
} from './newsletter-take-in'

// One section with these cards; the number says whose copy a card is from.
const list = (keys: string, from = 'was', id = 'g0') => ({
  id,
  cards: keys.split('').map(key => ({ key, from })),
})
const order = (groups: Array<{ cards: Array<{ key: string }> }>) =>
  groups.map(g => g.cards.map(c => c.key).join('')).join('|')

describe('takeInCards', () => {
  it('follows an order changed elsewhere when nothing was moved here', () => {
    const out = takeInCards([list('ABC')], [list('ABC')], [list('CAB', 'now')])
    expect(order(out)).toBe('CAB')
  })

  it('keeps an order moved here and not saved yet, with the cards as they are now', () => {
    const out = takeInCards([list('ABC')], [list('BAC')], [list('CAB', 'now')])
    expect(order(out)).toBe('BAC')
    expect(out[0].cards.every(c => c.from === 'now')).toBe(true)
  })

  it('drops a card removed elsewhere from an order moved here', () => {
    const out = takeInCards([list('ABCD')], [list('DABC')], [list('ACD')])
    expect(order(out)).toBe('DAC')
  })

  it('puts a card that came back after the one it follows in the draft', () => {
    const moved = [list('CAB')]
    expect(order(takeInCards([list('ABC')], moved, [list('AXBC')]))).toBe(
      'CAXB'
    )
    expect(order(takeInCards([list('ABC')], moved, [list('XYABC')]))).toBe(
      'XYCAB'
    )
  })

  it('takes sections as the draft has them, each on its own', () => {
    const was = [list('AB', 'was', 'g0'), list('CD', 'was', 'g1')]
    const here = [list('BA', 'was', 'g0'), list('CD', 'was', 'g1')]
    // g0 moved here, g1 moved elsewhere, g2 put back elsewhere.
    const now = [list('AB', 'now', 'g0'), list('DC', 'now', 'g1')]
    expect(order(takeInCards(was, here, now))).toBe('BA|DC')
    expect(
      order(takeInCards(was, here, [...now, list('EF', 'now', 'g2')]))
    ).toBe('BA|DC|EF')
    expect(order(takeInCards(was, here, now.slice(1)))).toBe('DC')
  })
})

describe('keepTyped', () => {
  const was = { title: 'Old', desc: 'Text' }

  it('keeps text that isn’t saved yet, whoever changed the box meanwhile', () => {
    const typed = { title: 'Mine' }
    expect(keepTyped(typed, was, { title: 'Theirs', desc: 'Text' })).toBe(typed)
  })

  it('lets go of saved text once someone else has changed it', () => {
    expect(
      keepTyped({ title: 'Old', desc: 'More' }, was, {
        title: 'Theirs',
        desc: 'Text',
      })
    ).toEqual({ desc: 'More' })
  })

  it('leaves a box alone while the draft has the same text: a space just typed stays', () => {
    const typed = { title: 'Old ' }
    expect(keepTyped(typed, was, was)).toBe(typed)
  })

  it('keeps a line typed back to its old text while the save of the new one ran', () => {
    // `was` has the text the save wrote, so the old text counts as typed.
    const typed = { title: 'Old' }
    const sent = { ...was, title: 'New' }
    expect(keepTyped(typed, sent, { ...was, title: 'New' })).toBe(typed)
  })
})

describe('the intro’s text', () => {
  it('reads each line as a paragraph, empty ones left out', () => {
    expect(introParagraphs(' One  two.\n\nThree. \r\n ')).toEqual([
      'One two.',
      'Three.',
    ])
    expect(introParagraphs(' \n')).toEqual([])
  })

  it('names the links whose words are gone', () => {
    const links = ['AISafety.com/funding', 'the map']
    expect(linksLost('See AISafety.com/funding, or the map.', links)).toEqual(
      []
    )
    // Part of a longer address or word isn't the link's words.
    expect(
      linksLost('See AISafety.com/funding-guide.\nAnd the maps.', links)
    ).toEqual(links)
  })
})
