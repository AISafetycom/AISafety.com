import { describe, expect, it } from 'vitest'
import { grantFinder, type PastGrant } from '@/lib/past-grants'
import { similarGrants } from './similar-grants'
import type { Listing } from './types'

const listing = (id: string, type = 'funder') =>
  ({ id: `${type}:${id}`, type, name: id, meta: {} }) as unknown as Listing

const grant = (list: string, text: string, over: Partial<PastGrant> = {}) => ({
  lists: [list],
  text,
  amount: 77_650,
  year: '2024',
  ...over,
})

// Two funders whose AISafety.fund lists are 'iliad' and 'manifund'.
const ILIAD = 'receNgpdmpBua9yHd'
const MANIFUND = 'reclvYudiaDaLRqp5'

const find = grantFinder([
  grant('iliad', 'Interpretability research'),
  grant('iliad', 'A summer school in Berlin'),
  grant('manifund', 'Interpretability of agents', { amount: null, year: '' }),
])

describe('similarGrants', () => {
  it('gives each funder its own grants that are like the project', () => {
    const found = similarGrants(
      'Interpretability of language models',
      [listing(ILIAD), listing(MANIFUND), listing('recUnknown')],
      find
    )
    expect(found.map(f => [f.listing.name, f.grants])).toEqual([
      [
        ILIAD,
        [{ for: 'Interpretability research', amount: '$78k', year: '2024' }],
      ],
      // Only an estimate and no date: neither is made up.
      [MANIFUND, [{ for: 'Interpretability of agents' }]],
    ])
  })

  it('says when a grant came from the fund a funder took over from', () => {
    const [taif] = similarGrants(
      'Interpretability',
      [listing('recE2LOoRwkJphC9B')],
      grantFinder([grant('long-term-future-fund', 'Interpretability stipend')])
    )
    expect(taif.grants[0].madeBy).toBe('Long-Term Future Fund')
  })

  it('leaves out listings that aren’t funders, and funders with nothing', () => {
    expect(
      similarGrants('Interpretability', [listing(ILIAD, 'org')], find)
    ).toEqual([])
    expect(
      similarGrants('Lobbying in Brussels', [listing(ILIAD)], find)
    ).toEqual([])
  })
})
