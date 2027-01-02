import { describe, expect, it } from 'vitest'

import { notesLast, pageShowsField } from './queue-fields'

const order = (names: string[]) => notesLast(names, n => n)

describe('notesLast', () => {
  it('puts a column added after Internal notes above it', () => {
    // The Events table as Airtable lists it: the newest column comes last.
    expect(
      order([
        'Name',
        'Internal notes',
        'Dates (approximate)',
        'Newsletter hold',
      ])
    ).toEqual([
      'Name',
      'Dates (approximate)',
      'Newsletter hold',
      'Internal notes',
    ])
  })

  it('leaves every other field in the order it came', () => {
    expect(order(['Mode', 'Type', 'Cost'])).toEqual(['Mode', 'Type', 'Cost'])
    expect(order(['Internal notes'])).toEqual(['Internal notes'])
    expect(order([])).toEqual([])
  })

  it('takes only the notes column itself, however it is written', () => {
    expect(order(['internal notes ', 'Notes', 'Cost'])).toEqual([
      'Notes',
      'Cost',
      'internal notes ',
    ])
  })

  it('reads the name off whatever it is given, and keeps the list as it was', () => {
    const fields = [{ name: 'Internal notes' }, { name: 'Cost' }]
    expect(notesLast(fields, f => f.name).map(f => f.name)).toEqual([
      'Cost',
      'Internal notes',
    ])
    expect(fields[0].name).toBe('Internal notes')
  })
})

describe('pageShowsField', () => {
  it('leaves out a column we have retired, whatever its type', () => {
    expect(pageShowsField('Type (LEGACY)', 'multipleSelects')).toBe(false)
    expect(pageShowsField('Website (legacy)', 'url')).toBe(false)
    expect(pageShowsField('Group type', 'singleSelect')).toBe(true)
    expect(pageShowsField('Type', 'singleSelect')).toBe(true)
  })
})
