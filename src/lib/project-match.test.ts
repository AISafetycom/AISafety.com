import { describe, expect, it } from 'vitest'
import type { Funder } from '@/lib/data/funding'
import {
  matchInstructions,
  matchQuestion,
  narrowToProject,
  readMatches,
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
  funder('c'),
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

  it('carries an attached document, with or without words beside it', () => {
    const document = { name: 'plan.pdf', text: 'We will run a course.' }
    expect(matchQuestion('Evals of agents', undefined)).toBe(
      '<project>\nEvals of agents\n</project>'
    )
    const text = matchQuestion('', document)
    expect(text).toContain('(described in the document)')
    expect(text).toContain('We will run a course.')
  })
})

describe('the answer', () => {
  it('gives the funders in the order named, without repeats or strangers', () => {
    expect(readMatches('{"funders":[2,1,2,9,0]}', funders)).toEqual(['b', 'a'])
    expect(readMatches('{"funders":[]}', funders)).toEqual([])
  })

  it('refuses an answer without the list', () => {
    expect(() => readMatches('{}', funders)).toThrow()
  })
})

describe('narrowToProject', () => {
  it('leaves the list alone while the box is off', () => {
    expect(narrowToProject(funders, null)).toBe(funders)
  })

  it('keeps the funders that fit, best first', () => {
    // An id that has since left the page is skipped.
    expect(narrowToProject(funders, ['c', 'gone', 'a']).map(f => f.id)).toEqual(
      ['c', 'a']
    )
  })
})
