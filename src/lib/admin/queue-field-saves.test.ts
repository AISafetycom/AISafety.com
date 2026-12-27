import { describe, expect, it } from 'vitest'
import { FieldSaves } from './queue-field-saves'

describe('FieldSaves', () => {
  it('drops the words of a failed save once a newer one is behind it', () => {
    const saves = new FieldSaves()
    const first = saves.ask('rec1', ['x', 'y'])
    expect(saves.isNewest(first, 'x')).toBe(true)
    const second = saves.ask('rec1', ['x', 'y'])
    expect(saves.isNewest(first, 'x')).toBe(false)
    expect(saves.isNewest(second, 'x')).toBe(true)
  })

  it('keeps them where the newer save is of another field or listing', () => {
    const saves = new FieldSaves()
    const first = saves.ask('rec1', ['x', 'y'])
    saves.ask('rec1', ['Name'])
    saves.ask('rec2', ['x', 'y'])
    expect(saves.isNewest(first, 'x')).toBe(true)
    expect(saves.isNewest(first, 'y')).toBe(true)
  })

  it('holds a save asked for before the same field was refused', () => {
    const saves = new FieldSaves()
    const first = saves.ask('rec1', ['x', 'y'])
    const second = saves.ask('rec1', ['x', 'y'])
    const name = saves.ask('rec1', ['Name'])
    const elsewhere = saves.ask('rec2', ['x', 'y'])
    expect(saves.held(second)).toBeNull()
    saves.refuse(first, 'x was changed since you opened this.')
    expect(saves.held(second)).toBe('x was changed since you opened this.')
    expect(saves.held(name)).toBeNull()
    expect(saves.held(elsewhere)).toBeNull()
  })

  it('lets a save asked for after the refusal go', () => {
    const saves = new FieldSaves()
    saves.refuse(saves.ask('rec1', ['x', 'y']), 'x was changed.')
    expect(saves.held(saves.ask('rec1', ['x', 'y']))).toBeNull()
  })

  it('checks against what the page showed when the save was asked for', () => {
    const saves = new FieldSaves()
    const words = saves.ask('rec1', ['Description'])
    const place = saves.ask('rec1', ['x', 'y'])
    // The answer to the first carries a place someone else gave it.
    saves.wrote(words, { Description: 'New.', x: 41, y: 7.8 })
    expect(saves.seen(place, 'x', 42.6)).toBe(42.6)
  })

  it('counts what this page saved since', () => {
    const saves = new FieldSaves()
    const first = saves.ask('rec1', ['x', 'y'])
    const second = saves.ask('rec1', ['x', 'y'])
    saves.wrote(first, { x: 44, y: 9 })
    expect(saves.seen(second, 'x', 42.6)).toBe(44)
    // Asked for once the page shows it: the page is right.
    expect(saves.seen(saves.ask('rec1', ['x']), 'x', 41)).toBe(41)
    expect(saves.seen(saves.ask('rec1', ['x']), 'x', undefined)).toBeNull()
  })
})
