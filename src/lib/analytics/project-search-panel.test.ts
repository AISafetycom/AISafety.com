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
  // b finds nothing.
  ev('b', 'open'),
  ev('b', 'searched', { results: 0 }),
  // c only clicks into the box, then clicks a card in the full list.
  ev('c', 'open'),
  click('c', 'cards', 'rec1'),
  // d attaches two documents and a picture, runs out of searches, and one
  // fails.
  ev('d', 'open'),
  ev('d', 'attached', { label: 'pdf' }),
  ev('d', 'attached', { label: 'docx' }),
  ev('d', 'file-error', { label: 'unsupported' }),
  // e drops a document without ever clicking into the box.
  ev('e', 'attached', { label: 'pdf' }),
  ev('d', 'limit'),
  ev('d', 'error'),
]

describe('projectSearchPanel', () => {
  it('counts the people at each step', () => {
    const { funnel } = projectSearchPanel(EVENTS, false, () => null)
    expect(funnel).toEqual({ opened: 5, searched: 3, clicked: 1 })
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

  it('counts the documents attached, and those that couldn’t be', () => {
    const { documents } = projectSearchPanel(EVENTS, false, () => null)
    expect(Object.fromEntries(documents.map(d => [d.name, d.count]))).toEqual({
      PDF: 2,
      'Word document': 1,
      'Couldn’t be attached': 1,
    })
  })
})
