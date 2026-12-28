import { describe, expect, it } from 'vitest'
import { projectSearchPanel, type AnalyticsEvent } from './events'

// The Funding tab's "Describe your project" panel.

const ev = (vid: string, source: string, over: Partial<AnalyticsEvent> = {}) =>
  ({
    type: 'project_search',
    page: 'Funding',
    source,
    vid,
    ts: '2026-12-28T10:00:00Z',
    ...over,
  }) as AnalyticsEvent

const click = (vid: string, source: string, listingId?: string) =>
  ev(vid, source, { type: 'listing_click', listingId, label: 'A' })

const EVENTS = [
  // a searches twice and clicks two of the funders.
  ev('a', 'open'),
  ev('a', 'searched', { results: 8 }),
  ev('a', 'searched', { results: 3 }),
  click('a', 'project-search', 'rec1'),
  click('a', 'project-search', 'rec2'),
  // b finds nothing and follows the AISafety.fund link, which isn't a funder.
  ev('b', 'open'),
  ev('b', 'searched', { results: 0 }),
  click('b', 'project-search'),
  // c only clicks into the box, then clicks a card in the full list.
  ev('c', 'open'),
  click('c', 'cards', 'rec1'),
  // d runs out of searches, and one fails.
  ev('d', 'open'),
  ev('d', 'limit'),
  ev('d', 'error'),
]

describe('projectSearchPanel', () => {
  it('counts the people at each step', () => {
    const { funnel } = projectSearchPanel(EVENTS, false, () => null)
    expect(funnel).toEqual({ opened: 4, searched: 3, clicked: 1 })
  })

  it('counts how searches ended, per search or per person', () => {
    const counts = (unique: boolean) =>
      Object.fromEntries(
        projectSearchPanel(EVENTS, unique, () => null).outcomes.map(o => [
          o.name,
          o.count,
        ])
      )
    expect(counts(false)).toEqual({
      'Found funders': 2,
      'No funders fit': 1,
      'Daily limit reached': 1,
      'Didn’t work': 1,
    })
    expect(counts(true)).toMatchObject({ 'Found funders': 1 })
  })
})
