import { describe, expect, it } from 'vitest'
import { byHand, suggestedChanges, throughFable } from './queue-changed-by'
import { pictureLabel, type HistoryEntry } from './queue-history'
import { editsPrint, type Suggestion } from './queue-suggest'

const AT = '2026-12-20T10:00:00.000Z'
const ROB = 'Rob Grayson'

function suggested(over: Partial<Suggestion> = {}): Suggestion {
  return {
    kind: 'suggest',
    by: ROB,
    at: AT,
    did: 'accept',
    reason: null,
    rejectReply: null,
    keep: [],
    publicChoice: null,
    edited: [],
    print: {
      verdict: '',
      changes: '',
      target: '',
      edits: editsPrint(null),
      reply: '',
    },
    asked: null,
    sentEdits: {},
    ...over,
  }
}
const picture = (k: string) => k === 'Logo'
const fable = (fields: string[], over: Partial<HistoryEntry> = {}) =>
  ({
    at: '2026-12-20T09:00:00.000Z',
    by: ROB,
    did: 'fable',
    fields,
    ...over,
  }) as HistoryEntry

describe('what came with a suggestion', () => {
  it('gives the old value and theirs, and leaves out what reads the same', () => {
    expect(
      suggestedChanges(
        suggested({
          sentEdits: { 'Host name': 'Impact First', 'Grant min (USD)': '5' },
        }),
        {},
        { 'Host name': 'Arcadia Impact', 'Grant min (USD)': 5 },
        [],
        picture
      )
    ).toEqual([
      {
        kind: 'edit',
        field: 'Host name',
        from: 'Arcadia Impact',
        to: 'Impact First',
      },
    ])
  })

  it('names the position, not Sort, and puts internal notes last', () => {
    expect(
      suggestedChanges(
        suggested({
          sentEdits: { 'Internal notes': 'Seen', Sort: '148', Logo: 'x.png' },
        }),
        {},
        { Sort: 90 },
        [],
        picture
      )
    ).toEqual([
      { kind: 'place', field: 'Position', from: 90, to: 148 },
      { kind: 'edit', field: 'Logo', from: null, to: null, picture: true },
      { kind: 'edit', field: 'Internal notes', from: null, to: 'Seen' },
    ])
  })

  it('x and y are one spot, left out when it is the suggested one', () => {
    const spot = (over: Partial<Suggestion>, base = {}) =>
      suggestedChanges(
        suggested({ sentEdits: { x: 12, y: 8 }, ...over }),
        {},
        base,
        [],
        picture
      )
    expect(spot({ spot: 'suggested' })).toEqual([])
    expect(spot({ spot: 'picked' })).toEqual([
      { kind: 'spot', field: 'Spot', how: 'picked' },
    ])
    expect(spot({})).toEqual([{ kind: 'spot', field: 'Spot', how: 'unknown' }])
    expect(spot({}, { x: 3, y: 3 })).toEqual([
      { kind: 'spot', field: 'Spot', how: 'moved' },
    ])
  })

  it('reads an old suggestion from the row while its edits are untouched', () => {
    const edits = { Name: 'New' }
    const old = suggested({ sentEdits: undefined })
    const held = suggested({
      sentEdits: undefined,
      print: { ...old.print, edits: editsPrint(edits) },
    })
    const base = { Name: 'Old' }
    expect(suggestedChanges(old, edits, base, [], picture)).toBeNull()
    expect(suggestedChanges(held, edits, base, [], picture)).toEqual([
      { kind: 'edit', field: 'Name', from: 'Old', to: 'New' },
    ])
    // Too big to keep: the row's are not known to be theirs.
    expect(
      suggestedChanges(suggested({ sentEdits: null }), edits, base, [], picture)
    ).toBeNull()
  })
})

describe('what they changed through Fable', () => {
  it('is their own, from before they suggested, and names only fields', () => {
    expect(
      throughFable(
        [
          fable([
            'Logo',
            'a comment',
            'a new Events record (recAAAAAAAAAAAAAA)',
          ]),
          fable(['Description', "the item's picture files"]),
          fable(['the page from /map to /communities (recA → recB)']),
          fable(['the proposal (added a picture for Image)']),
          fable(['Name'], { by: 'Bryce' }),
          fable(['Link'], { at: '2026-12-20T11:00:00.000Z' }),
        ],
        ROB,
        AT
      )
    ).toEqual([
      { field: 'Logo', picture: true },
      { field: 'Description', picture: false },
      { field: 'Image', picture: true },
    ])
  })

  it('is not said again for a field they then edited', () => {
    expect(
      suggestedChanges(
        suggested({ sentEdits: { Description: 'B' } }),
        {},
        { Description: 'A' },
        [fable(['Description', 'Logo'])],
        picture
      )
    ).toEqual([
      { kind: 'edit', field: 'Description', from: 'A', to: 'B' },
      { kind: 'fable', field: 'Logo', picture: true },
    ])
  })
})

describe('the pictures they changed by hand', () => {
  const hand = (labels: string[]) =>
    byHand(
      labels.map(l => fable([l], { did: 'fix' })),
      ROB,
      AT,
      picture
    )

  it('are each as they left it, and one put back is no change', () => {
    const undone = pictureLabel('Logo', 'undone')
    const removed = pictureLabel('Logo', 'removed')
    expect(hand(['Logo'])).toEqual([{ field: 'Logo', how: 'new' }])
    expect(hand(['Logo', removed])).toEqual([{ field: 'Logo', how: 'removed' }])
    expect(hand(['Logo', undone])).toEqual([])
    expect(hand(['Logo', 'Logo', undone])).toEqual([
      { field: 'Logo', how: 'new' },
    ])
    expect(hand(['Description'])).toEqual([])
  })

  it('are said once, in place of an earlier one through Fable', () => {
    expect(
      suggestedChanges(
        suggested(),
        {},
        {},
        [fable(['Logo']), fable(['Logo'], { did: 'fix' })],
        picture
      )
    ).toEqual([{ kind: 'picture', field: 'Logo', how: 'new' }])
  })
})
