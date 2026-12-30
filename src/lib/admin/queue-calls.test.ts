import { describe, expect, it } from 'vitest'
import { inCalls, TARGETS_PER_CALL } from './queue-calls'

const some = (n: number) => Array.from({ length: n }, (_, i) => i)

describe('inCalls', () => {
  it('asks for nothing when there is nothing to ask for', () => {
    expect(inCalls([])).toEqual([])
  })

  it('is one call up to the limit', () => {
    expect(inCalls(some(TARGETS_PER_CALL))).toEqual([some(TARGETS_PER_CALL)])
  })

  it('leaves none out past the limit, and keeps their order', () => {
    // the Queue on 30 Dec 2026
    const parts = inCalls(some(519))
    expect(parts.map(p => p.length)).toEqual([400, 119])
    expect(parts.flat()).toEqual(some(519))
  })
})
