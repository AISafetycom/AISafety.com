import { describe, expect, it } from 'vitest'
import { describeProjectPanel, type AnalyticsEvent } from './events'

// The Funding tab's "Describe your project" panel.

const ev = (vid: string, source: string, over: Partial<AnalyticsEvent> = {}) =>
  ({
    type: 'describe_project',
    page: 'Funding',
    source,
    vid,
    ts: '2026-12-28T10:00:00Z',
    ...over,
  }) as AnalyticsEvent

const click = (vid: string, ts: string, page = '/funding') =>
  ev(vid, 'card', { type: 'chatbot_click', ts, page })

const EVENTS = [
  // a asks twice and opens two of the funders.
  ev('a', 'open'),
  ev('a', 'asked'),
  ev('a', 'asked', { ts: '2026-12-28T10:20:00Z' }),
  click('a', '2026-12-28T10:01:00Z'),
  click('a', '2026-12-28T10:21:00Z'),
  // b had opened a card in the chatbot before asking from the box, and one on
  // another page after.
  click('b', '2026-12-28T09:00:00Z'),
  ev('b', 'open'),
  ev('b', 'asked'),
  click('b', '2026-12-28T10:05:00Z', '/events'),
  // c only clicks into the box, then uses the chatbot by itself.
  ev('c', 'open'),
  click('c', '2026-12-28T10:05:00Z'),
  // d attaches two documents, and a picture that can't be.
  ev('d', 'open'),
  ev('d', 'attached', { label: 'pdf' }),
  ev('d', 'attached', { label: 'docx' }),
  ev('d', 'file-error', { label: 'unsupported' }),
  // e drops a document without ever clicking into the box.
  ev('e', 'attached', { label: 'pdf' }),
]

describe('describeProjectPanel', () => {
  it('counts the people at each step', () => {
    const { funnel } = describeProjectPanel(EVENTS, false, () => null)
    expect(funnel).toEqual({ opened: 5, asked: 2, clicked: 1 })
  })

  it('counts the documents attached, and those that couldn’t be', () => {
    const { documents } = describeProjectPanel(EVENTS, false, () => null)
    expect(Object.fromEntries(documents.map(d => [d.name, d.count]))).toEqual({
      PDF: 2,
      'Word document': 1,
      'Couldn’t be attached': 1,
    })
  })
})
