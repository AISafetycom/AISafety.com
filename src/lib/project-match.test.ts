import { describe, expect, it } from 'vitest'
import type { Funder } from '@/lib/data/funding'
import {
  matchInstructions,
  matchQuestion,
  readMatches,
  type OfferedGrant,
} from './project-match'

const funder = (id: string, over: Partial<Funder> = {}) =>
  ({
    id,
    name: `Fund ${id}`,
    description: 'Funds things.',
    applicationStatus: 'Applications open',
    deadline: null,
    whoCanApply: ['Individuals'],
    focus: ['Technical'],
    countries: [],
    excludedCountries: [],
    grantSize: '',
    ...over,
  }) as Funder

const funders = [
  funder('a', { countries: ['Any'], excludedCountries: ['Russia'] }),
  funder('b', { countries: ['USA', 'UK'], grantSize: 'Up to £1m' }),
]
const offered: OfferedGrant[] = [
  {
    funderId: 'a',
    grant: { lists: ['x'], text: 'A workshop', amount: 77_650, year: '2024' },
  },
  {
    funderId: 'b',
    grant: { lists: ['y'], text: 'Evals', amount: null, year: '2026' },
  },
]

describe('the question', () => {
  it('lists every funder with its rules, numbered from 1', () => {
    const text = matchInstructions(funders)
    expect(text).toContain(
      "1. Fund a: Funds things. (Applications on a rolling basis; Who can apply: Individuals; Countries: any; Can't fund: Russia; Focus: Technical)"
    )
    expect(text).toContain('Countries: only USA, UK')
    expect(text).toContain('Grant size: Up to £1m')
  })

  it('gives the past grants with the number of their funder', () => {
    const text = matchQuestion('Evals of agents', undefined, funders, offered)
    expect(text).toContain('1. Funder 1: A workshop\n2. Funder 2: Evals')
    expect(text).toContain('<project>\nEvals of agents\n</project>')
    expect(matchQuestion('x', undefined, funders, [])).toContain('(none)')
  })

  it('carries an attached document, with or without words beside it', () => {
    const document = { name: 'plan.pdf', text: 'We will run a course.' }
    const text = matchQuestion('', document, funders, offered)
    expect(text).toContain('(described in the document)')
    expect(text).toContain('<attached_document name="plan.pdf">')
    expect(text).toContain('We will run a course.')
  })
})

describe('readMatches', () => {
  const read = (list: unknown) =>
    readMatches(JSON.stringify({ funders: list }), funders, offered)

  it('gives the funders in order, with amounts and years from the data', () => {
    expect(
      read([
        { funder: 2, similar: [{ grant: 2, for: 'evals of agents.' }] },
        { funder: 1, similar: [{ grant: 1, for: 'a governance workshop' }] },
      ])
    ).toEqual([
      {
        funderId: 'b',
        similarGrants: ['Similar grant: evals of agents (2026)'],
      },
      {
        funderId: 'a',
        similarGrants: ['Similar grant: $78k for a governance workshop (2024)'],
      },
    ])
  })

  it('drops unknown numbers, repeats and another funder’s grant', () => {
    expect(
      read([
        { funder: 1, similar: [{ grant: 2, for: 'not theirs' }] },
        { funder: 1, similar: [] },
        { funder: 0, similar: [] },
        { funder: 9, similar: [] },
      ])
    ).toEqual([{ funderId: 'a', similarGrants: [] }])
  })

  it('gives none when nothing fits, and throws on anything else', () => {
    expect(read([])).toEqual([])
    expect(() => readMatches('{}', funders, offered)).toThrow()
  })
})
