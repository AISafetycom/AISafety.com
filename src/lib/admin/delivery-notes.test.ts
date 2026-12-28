import { describe, expect, it } from 'vitest'
import {
  deliveryBadge,
  describeDelivery,
  formatElapsed,
  signOfReturn,
} from './delivery-notes'

/** The chat closed at 20s, the reply arrived at 26s. */
const closed = {
  received: 26_000,
  panelOpen: false,
  tabVisible: true,
  panelClosed: 20_000,
}
/** The chat counted as closed throughout, with no record of a close. */
const neverSeenClosing = {
  received: 13_000,
  panelOpen: false,
  tabVisible: true,
}

const label = (...args: Parameters<typeof describeDelivery>) =>
  describeDelivery(...args)?.label

describe('describeDelivery', () => {
  it('says nothing without a report', () => {
    expect(describeDelivery(undefined)).toBeUndefined()
    expect(describeDelivery({})).toBeUndefined()
  })

  it('gives only the time for a reply that arrived in view', () => {
    const d = { received: 16_000, panelOpen: true, tabVisible: true }
    expect(describeDelivery(d)).toMatchObject({
      label: 'received in 16s',
      warn: false,
    })
  })

  it('never says "not seen" about a closed chat, only that there is no sign', () => {
    const note = describeDelivery(closed)
    expect(note).toMatchObject({
      label:
        'received in 26s · closed the chat at 20s · no sign they came back',
      warn: true,
    })
    expect(note?.title).toContain('may still have read the part')
  })

  it('gives the time they came back when the browser reported it', () => {
    expect(describeDelivery({ ...closed, seen: 97_000 })).toMatchObject({
      label: 'received in 26s · closed the chat at 20s · came back at 1m 37s',
      warn: false,
    })
  })

  it('takes a later message, click or rating as proof they came back', () => {
    const start = 'received in 26s · closed the chat at 20s · came back'
    expect(label(closed, 'message')).toBe(`${start} (sent another message)`)
    expect(label(closed, 'click')).toBe(`${start} (clicked something in it)`)
    expect(label(closed, 'rating')).toBe(`${start} (rated it)`)
    expect(describeDelivery(closed, 'message')?.warn).toBe(false)
  })

  it('does not claim a close it has no record of', () => {
    const note = describeDelivery(neverSeenClosing)
    expect(note).toMatchObject({
      label: 'received in 13s · can’t tell if they saw it',
      warn: false,
    })
    // They carried on chatting, so there was nothing to come back from.
    expect(label(neverSeenClosing, 'message')).toBe('received in 13s')
    expect(label({ ...neverSeenClosing, seen: 30_000 })).toBe(
      'received in 13s · seen at 30s'
    )
  })

  it('words a tab in the background the same way', () => {
    const d = { received: 15_000, panelOpen: true, tabVisible: false }
    expect(label({ ...d, tabHidden: 9_000 })).toBe(
      'received in 15s · switched away at 9s · no sign they came back'
    )
    expect(label({ ...d, tabHidden: 9_000, seen: 40_000 })).toBe(
      'received in 15s · switched away at 9s · came back at 40s'
    )
    expect(label(d)).toBe(
      'received in 15s · tab in the background · no sign they came back'
    )
  })

  it('leaves the time of the close off a retried reply, whose times differ', () => {
    const d = { ...closed, error: 41_000, errorText: 'network error' }
    expect(describeDelivery(d)).toMatchObject({
      label:
        'received in 26s on a retry · an earlier try failed at 41s — network error · closed the chat · no sign they came back',
      warn: true,
    })
    expect(label({ ...d, panelOpen: true })).toBe(
      'received in 26s on a retry · an earlier try failed at 41s — network error'
    )
  })

  it('keeps the notes for replies that never fully arrived', () => {
    expect(label({ left: 12_000 })).toBe('left the page at 12s')
    expect(label({ stopped: 9_000 })).toBe('stopped at 9s')
    expect(label({ error: 5_000 })).toBe('failed in the browser at 5s')
    expect(label({ seen: 5_000 })).toBe('seen at 5s')
  })
})

describe('deliveryBadge', () => {
  it('flags a reply they may never have seen', () => {
    expect(deliveryBadge(closed)?.text).toBe('MAYBE UNSEEN')
  })

  it('stays quiet once there is proof they came back, or no way to tell', () => {
    expect(deliveryBadge(closed, 'click')).toBeUndefined()
    expect(deliveryBadge({ ...closed, seen: 97_000 })).toBeUndefined()
    expect(deliveryBadge(neverSeenClosing)).toBeUndefined()
  })

  it('keeps the badges for replies that never fully arrived', () => {
    expect(deliveryBadge({ left: 1 })?.text).toBe('LEFT MID-REPLY')
    expect(deliveryBadge({ stopped: 1 })?.text).toBe('STOPPED')
    expect(deliveryBadge({ error: 1 })?.text).toBe('NOT DELIVERED')
    expect(deliveryBadge({ error: 1, received: 2 })).toBeUndefined()
  })
})

describe('signOfReturn', () => {
  const row = { delivery: {}, clicked: [], ratings: {} }

  it('finds nothing on a row with nothing after the reply', () => {
    expect(signOfReturn(3, row)).toBeUndefined()
    expect(
      signOfReturn(3, {
        delivery: { '1': closed, '3': closed },
        clicked: ['1:job:recA', '13:job:recA', 'job:recA'],
        ratings: { '1': 'up' },
        positions: [0, 1, 2, 3, null, 'x'],
      })
    ).toBeUndefined()
  })

  it('counts a click or rating on that reply', () => {
    expect(signOfReturn(3, { ...row, clicked: ['3:link:/jobs'] })).toBe('click')
    expect(signOfReturn(3, { ...row, ratings: { '3': 'down' } })).toBe('rating')
  })

  it('counts a later message, with or without its own report', () => {
    expect(signOfReturn(3, { ...row, delivery: { '5': closed } })).toBe(
      'message'
    )
    expect(signOfReturn(3, { ...row, positions: [3, 4] })).toBe('message')
  })
})

describe('formatElapsed', () => {
  it('rounds to seconds and splits minutes', () => {
    expect(formatElapsed(8_400)).toBe('8s')
    expect(formatElapsed(72_000)).toBe('1m 12s')
  })
})
