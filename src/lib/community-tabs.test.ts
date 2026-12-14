import { describe, expect, it } from 'vitest'
import { homeTab, inTab } from './community-tabs'

const c = (scope: 'Local' | 'Global', platform: string[]) => ({
  scope,
  platform,
})

describe('inTab', () => {
  it('puts a global online community under Online only', () => {
    const discord = c('Global', ['Discord'])
    expect(inTab(discord, 'online')).toBe(true)
    expect(inTab(discord, 'local')).toBe(false)
  })

  it('puts a local in-person group under Local only', () => {
    const meetup = c('Local', ['In person'])
    expect(inTab(meetup, 'local')).toBe(true)
    expect(inTab(meetup, 'online')).toBe(false)
  })

  it('keeps a place-based group that meets online under Local only', () => {
    const citySlack = c('Local', ['Slack'])
    expect(inTab(citySlack, 'local')).toBe(true)
    expect(inTab(citySlack, 'online')).toBe(false)
    const cityHybrid = c('Local', ['In person', 'Discord'])
    expect(inTab(cityHybrid, 'online')).toBe(false)
  })

  it('shows a global network that also meets in person under both', () => {
    const network = c('Global', ['In person', 'Discord'])
    expect(inTab(network, 'online')).toBe(true)
    expect(inTab(network, 'local')).toBe(true)
  })
})

describe('homeTab', () => {
  it('follows the scope', () => {
    expect(homeTab(c('Local', ['Slack']))).toBe('local')
    expect(homeTab(c('Global', ['In person', 'Discord']))).toBe('online')
  })
})
