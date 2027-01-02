import { describe, expect, it } from 'vitest'
import { communityTabs } from './queue-community-tab'

const LOCAL = { tabs: 'Local', why: 'Local because Location is filled in' }
const ONLINE = { tabs: 'Online', why: 'Online because Location is blank' }
const BOTH = {
  tabs: 'Online and Local',
  why: 'Online because Location is blank, Local because it meets in person',
}

describe('communityTabs', () => {
  it('goes by Location, not by how the group meets', () => {
    expect(communityTabs({ Location: 'USA', Platform: ['Discord'] })).toEqual(
      LOCAL
    )
    expect(communityTabs({ Platform: ['Discord'] })).toEqual(ONLINE)
    expect(communityTabs({ Location: null, Platform: null })).toEqual(ONLINE)
  })

  it('names both tabs for a worldwide network that also meets in person', () => {
    expect(communityTabs({ Platform: ['In person', 'Discord'] })).toEqual(BOTH)
  })

  it('follows the edits typed on the page', () => {
    const fields = { Location: 'USA', Platform: ['Discord'] }
    expect(communityTabs(fields, { Location: '' })).toEqual(ONLINE)
    expect(
      communityTabs(fields, { Location: ' ', Platform: 'Discord, In person' })
    ).toEqual(BOTH)
  })
})
