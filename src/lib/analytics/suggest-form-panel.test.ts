import { describe, expect, it } from 'vitest'
import { suggestFormPanel, type AnalyticsEvent } from './events'

const ev = (source: string, vid: string, label?: string) =>
  ({
    type: 'suggest_form',
    page: 'Suggest',
    source,
    label,
    vid,
    ts: '2027-01-05T10:00:00Z',
  }) as AnalyticsEvent

const EVENTS = [
  ev('sent', 'a', 'Events'),
  ev('sent', 'a', 'Events'),
  ev('sent', 'b', 'Funding'),
  ev('notice', 'a', 'Events'),
  ev('open', 'a', 'Events'),
  ev('open', 'b'),
  { ...ev('open', 'c'), type: 'feedback_form' } as AnalyticsEvent,
]

describe('suggestFormPanel', () => {
  it('lists the steps in the order they happen, and the pages sent for', () => {
    expect(suggestFormPanel(EVENTS, false)).toEqual({
      steps: [
        { name: 'Opened it', count: 2 },
        { name: 'Told it may be listed already', count: 1 },
        { name: 'Sent a suggestion', count: 3 },
      ],
      sentFor: [
        { name: 'Events', count: 2 },
        { name: 'Funding', count: 1 },
      ],
    })
  })

  it('counts each person once in unique mode', () => {
    expect(suggestFormPanel(EVENTS, true).sentFor).toEqual([
      { name: 'Events', count: 1 },
      { name: 'Funding', count: 1 },
    ])
  })
})
