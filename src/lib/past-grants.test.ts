import { describe, expect, it } from 'vitest'
import { grantFinder, readGrants, searchWords } from './past-grants'

const file = (lists: Record<string, unknown[]>) =>
  Object.fromEntries(
    Object.entries(lists).map(([id, grants]) => [id, { funder: id, grants }])
  )

describe('readGrants', () => {
  it('keeps what a grant was for, its amount and its year', () => {
    expect(
      readGrants(
        file({
          'long-term-future-fund@2023': [
            {
              amount: 34000,
              date: '2023-04',
              purpose: 'A book on AI governance',
              recipient: 'Individual #12',
            },
          ],
        })
      )
    ).toEqual([
      {
        lists: ['long-term-future-fund'],
        text: 'A book on AI governance',
        amount: 34000,
        year: '2023',
      },
    ])
  })

  it('names an organization, never someone AISafety.fund keeps anonymous', () => {
    const text = (recipient: string) =>
      readGrants(
        file({ a: [{ amount: 5000, purpose: 'General support', recipient }] })
      )[0].text
    expect(text('Apollo Research')).toBe('General support (Apollo Research)')
    expect(text('ILINA Program (via Anton M)')).toBe(
      'General support (ILINA Program)'
    )
    expect(text('Individual #3302, Owain Evans')).toBe('General support')
    expect(text('A project (via Individual #3821)')).toBe(
      'General support (A project)'
    )
  })

  it('gives a grant that is only partly for AI safety its full amount', () => {
    const [grant] = readGrants(
      file({
        'cg-gcr': [
          {
            amount: 5000,
            date: '2023-02',
            estimate: true,
            purpose:
              'Staff support [AI-safety share est. 20% of $25,000 (range 10–40%): …',
            recipient: 'Arb Research',
          },
        ],
      })
    )
    expect(grant).toMatchObject({
      text: 'Staff support (Arb Research)',
      amount: 25000,
    })
  })

  it('has no amount for a grant whose size is a guess', () => {
    const [grant] = readGrants(
      file({
        'alignment-project': [
          { amount: 589500, date: '2026', estimate: true, purpose: 'Evals' },
        ],
      })
    )
    expect(grant.amount).toBeNull()
  })

  it('adds up the donations to one Manifund project', () => {
    const donation = (amount: number, date: string, purpose: string) => ({
      amount,
      date,
      purpose,
    })
    const grants = readGrants(
      file({
        'manifund@2024': [
          donation(900, '2024-02-01', 'AI safety videos'),
          donation(20, '2024-03-01', 'Never funded'),
        ],
        'manifund@2025': [donation(600, '2025-01-01', 'AI safety videos')],
      })
    )
    expect(grants).toEqual([
      {
        lists: ['manifund'],
        text: 'AI safety videos',
        amount: 1500,
        year: '2025',
      },
    ])
  })

  it('leaves out work that is not AI safety, totals and tiny grants', () => {
    const grants = readGrants(
      file({
        a: [
          { amount: 9000, purpose: 'Food security', include: false },
          { amount: 9000, purpose: 'Counted elsewhere', counted: false },
          { amount: 1500000, purpose: 'All Seed Grants to date: about $1.5M' },
          { amount: 50, purpose: 'AI credits' },
          { amount: 9000, purpose: 'Kept' },
        ],
      })
    )
    expect(grants.map(g => g.text)).toEqual(['Kept'])
  })

  it('finds a grant by its program as well as its funder', () => {
    const [grant] = readGrants(
      file({
        'coefficient-giving': [
          { amount: 9000, purpose: 'Courses', program: 'cg-gcr' },
        ],
      })
    )
    expect(grant.lists).toEqual(['coefficient-giving', 'cg-gcr'])
  })

  it('throws when the file has changed shape', () => {
    expect(() => readGrants([])).toThrow()
    expect(() => readGrants({ a: { rows: [] } })).toThrow('"a" has no grants')
    expect(() => readGrants(file({ a: [] }))).toThrow('no grants in it')
  })
})

describe('searchWords', () => {
  it('matches words with the same stem and drops the common ones', () => {
    expect(searchWords('Workshops for policymakers')).toEqual(
      searchWords('a workshop on policymaking')
    )
    expect(searchWords('I want funding for a project')).toEqual(['want'])
  })
})

describe('grantFinder', () => {
  const grants = readGrants(
    file({
      ltff: [
        { amount: 9000, purpose: 'Workshops for policymakers' },
        { amount: 9000, purpose: 'Sparse autoencoder research' },
      ],
      sff: [{ amount: 9000, purpose: 'A policymaking workshop in Nairobi' }],
    })
  )
  const find = grantFinder(grants)

  it('gives the closest grants on the named lists, best first', () => {
    expect(
      find('policymaker workshops in Nairobi', ['ltff', 'sff'], 5).map(
        g => g.text
      )
    ).toEqual([
      'A policymaking workshop in Nairobi',
      'Workshops for policymakers',
    ])
    expect(find('policymaker workshops', ['sff'], 5)).toHaveLength(1)
    expect(find('policymaker workshops', ['ltff', 'sff'], 1)).toHaveLength(1)
  })

  it('gives none when no words are shared, or the list is unknown', () => {
    expect(find('bakery', ['ltff', 'sff'], 5)).toEqual([])
    expect(find('workshops', ['nope'], 5)).toEqual([])
  })
})
