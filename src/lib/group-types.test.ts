import { describe, expect, it } from 'vitest'
import {
  FIRST_NETWORK_OPTION,
  flipGroupType,
  flipPillTick,
  GROUP_TYPE_OPTIONS,
  groupTypeOption,
  NO_GROUP_TYPES,
  pillTicks,
} from './group-types'

const ALL = GROUP_TYPE_OPTIONS

describe('groupTypeOption', () => {
  it('names the filter option for an Airtable value', () => {
    expect(groupTypeOption('University group')).toBe('University groups')
    expect(groupTypeOption('PauseAI')).toBe('PauseAI')
    expect(groupTypeOption('Other network')).toBe('Other networks')
  })

  it('is null for a blank or unknown value', () => {
    expect(groupTypeOption(null)).toBeNull()
    expect(groupTypeOption('Something new')).toBeNull()
  })

  it('has the line above one of its options', () => {
    expect(ALL).toContain(FIRST_NETWORK_OPTION)
  })
})

describe('the box on the map', () => {
  it('hides a kind when unticked and shows it when ticked again', () => {
    const without = flipGroupType(ALL, 'PauseAI')
    expect(without).not.toContain('PauseAI')
    expect(without).toHaveLength(ALL.length - 1)
    expect(flipGroupType(without, 'PauseAI')).toEqual(ALL)
  })
})

describe('the pill', () => {
  it('has nothing ticked while every kind shows', () => {
    expect(pillTicks(ALL)).toEqual([])
  })

  it('shows only what is ticked, in the filter’s order', () => {
    const one = flipPillTick(ALL, 'PauseAI')
    expect(one).toEqual(['PauseAI'])
    expect(flipPillTick(one, 'University groups')).toEqual([
      'University groups',
      'PauseAI',
    ])
  })

  it('shows every kind again once the last tick goes', () => {
    expect(flipPillTick(['PauseAI'], 'PauseAI')).toEqual(ALL)
  })

  it('shows every kind once each one is ticked', () => {
    const allButOne = ALL.slice(1)
    expect(pillTicks(flipPillTick(allButOne, ALL[0]))).toEqual([])
  })

  it('says None when every box on the map is unticked, and can clear it', () => {
    expect(pillTicks([])).toEqual([NO_GROUP_TYPES])
    expect(flipPillTick([], NO_GROUP_TYPES)).toEqual(ALL)
    expect(flipPillTick([], 'PauseAI')).toEqual(['PauseAI'])
  })

  it('unticks one value at a time down to every kind, as its × does', () => {
    const ticks = ['University groups', 'PauseAI', 'ControlAI']
    expect(ticks.reduce(flipPillTick, ticks)).toEqual(ALL)
  })
})
