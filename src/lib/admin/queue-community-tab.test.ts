import { describe, expect, it } from 'vitest'
import { communityTabsText } from './queue-community-tab'

describe('communityTabsText', () => {
  it('goes by Location, not by how the group meets', () => {
    expect(communityTabsText({ Location: 'USA', Platform: ['Discord'] })).toBe(
      'Local'
    )
    expect(communityTabsText({ Platform: ['Discord'] })).toBe('Online')
    expect(communityTabsText({ Location: null, Platform: null })).toBe('Online')
  })

  it('names both tabs for a worldwide network that also meets in person', () => {
    expect(communityTabsText({ Platform: ['In person', 'Discord'] })).toBe(
      'Online and Local'
    )
  })

  it('follows the edits typed on the page', () => {
    const fields = { Location: 'USA', Platform: ['Discord'] }
    expect(communityTabsText(fields, { Location: '' })).toBe('Online')
    expect(
      communityTabsText(fields, {
        Location: ' ',
        Platform: 'Discord, In person',
      })
    ).toBe('Online and Local')
  })
})
