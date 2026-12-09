import { describe, expect, it } from 'vitest'
import { inactiveLast } from './community-order'

const c = (name: string, activityLevel: string) => ({ name, activityLevel })

describe('inactiveLast', () => {
  it('moves inactive communities to the end, keeping both groups in order', () => {
    const ordered = inactiveLast([
      c('A', 'Active'),
      c('B', 'Inactive'),
      c('C', 'Semi-active'),
      c('D', 'Inactive'),
      c('E', ''),
    ])
    expect(ordered.map(x => x.name)).toEqual(['A', 'C', 'E', 'B', 'D'])
  })

  it('leaves a list with no inactive communities unchanged', () => {
    const list = [c('A', 'Active'), c('B', 'Semi-active')]
    expect(inactiveLast(list)).toEqual(list)
  })
})
