import { describe, expect, it } from 'vitest'
import {
  byHand,
  listedChanges,
  suggestedChanges,
  throughFable,
  withListingChanges,
} from './queue-changed-by'
import { pictureLabel, type HistoryEntry } from './queue-history'
import {
  asStored,
  editsPrint,
  plainConfirm,
  type Decided,
  type Suggestion,
} from './queue-suggest'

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

  it('a community’s coordinates are one spot too', () => {
    const pin = (sentEdits: Record<string, unknown>, base = {}) =>
      suggestedChanges(suggested({ sentEdits }), {}, base, [], picture)
    const both = { Latitude: 43.65, Longitude: -79.38 }
    expect(pin(both)).toEqual([{ kind: 'spot', field: 'Spot', how: 'unknown' }])
    expect(pin(both, { Latitude: 61.07, Longitude: -107.99 })).toEqual([
      { kind: 'spot', field: 'Spot', how: 'moved' },
    ])
    expect(pin(both, both)).toEqual([])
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

describe('what the decider changed on the listing itself', () => {
  const BRYCE = 'Bryce'
  const DECIDED = '2026-12-22T10:00:00.500Z'
  const decided = (over: Partial<Decided> = {}): Decided => ({
    kind: 'decided',
    by: ROB,
    at: DECIDED,
    decidedBy: BRYCE,
    did: 'accept',
    suggested: 'accept',
    question: null,
    answer: null,
    note: null,
    reason: null,
    changes: [],
    ...over,
  })
  const suggest: HistoryEntry = { at: AT, by: ROB, did: 'suggest' }
  const publish: HistoryEntry = { at: DECIDED, by: BRYCE, did: 'accept' }
  const on = (
    did: 'fable' | 'fix',
    fields: string[],
    at: string,
    by: string | null = BRYCE
  ): HistoryEntry => ({ at, by, did, fields })
  const kept = { from: null, to: null, fromHistory: true }

  it('is a logo Fable made for him, so the Publish is no plain one', () => {
    // Cleveland AI Safety Initiative, 26 Dec 2026: Rob was told nothing had
    // changed.
    const d = withListingChanges(decided(), [
      on('fable', ['Logo'], '2026-12-19T10:00:00Z'),
      suggest,
      on('fable', ['Logo', 'a comment'], '2026-12-22T09:58:00Z'),
      publish,
    ])
    expect(d.changes).toEqual([
      { field: 'Logo', ...kept, picture: true, fable: true },
    ])
    expect(plainConfirm(decided())).toBe(true)
    expect(plainConfirm(d)).toBe(false)
    // Read again each time, so never kept on the record.
    expect(asStored(d).changes).toEqual([])
  })

  it('counts from the latest suggestion, and only what the decider did', () => {
    const again = '2026-12-21T10:00:00.000Z'
    const history = [
      suggest,
      on('fable', ['Logo'], '2026-12-20T12:00:00Z'),
      { ...suggest, at: again },
      on('fable', ['Description'], '2026-12-21T12:00:00Z', ROB),
      publish,
    ]
    const d = decided()
    expect(withListingChanges(d, history)).toBe(d)
  })

  it('is a picture he dropped or took off, unless he put it back', () => {
    const at = '2026-12-22T09:00:00.000Z'
    const drop = on('fix', [pictureLabel('Logo', 'new')], at)
    expect(
      withListingChanges(decided(), [suggest, drop, publish]).changes
    ).toEqual([{ field: 'Logo', ...kept, picture: true }])
    expect(
      withListingChanges(decided(), [
        suggest,
        on('fix', [pictureLabel('Logo', 'removed')], at),
        publish,
      ]).changes
    ).toEqual([{ field: 'Logo', ...kept, picture: true, removed: true }])
    expect(
      withListingChanges(decided(), [
        suggest,
        drop,
        on('fix', [pictureLabel('Logo', 'undone')], at),
        publish,
      ]).changes
    ).toEqual([])
  })

  it('says apart what came after it went live, within the same second too', () => {
    const name = { field: 'Name', from: 'A', to: 'B' }
    const d = withListingChanges(decided({ changes: [name] }), [
      suggest,
      // The Mac writes whole seconds, so its times alone can't tell.
      on('fable', ['Description'], '2026-12-22T10:00:00Z'),
      publish,
      on('fix', ['Logo'], '2026-12-22T11:00:00.000Z'),
      on('fix', ['Name'], '2026-12-22T11:00:00.000Z'),
      on('fable', ['Location'], '2026-12-22T12:00:00Z', ROB),
    ])
    expect(d.changes).toEqual([
      name,
      { field: 'Description', ...kept, fable: true },
      { field: 'Logo', ...kept, picture: true, after: true },
    ])
  })

  it('leaves out a field the edits have already, a Reject, and a question', () => {
    const renamed = on('fable', ['Name'], '2026-12-22T09:00:00Z')
    for (const d of [
      decided({ changes: [{ field: 'Name', from: 'A', to: 'B' }] }),
      decided({ did: 'reject' }),
      decided({ suggested: 'ask' }),
    ]) {
      const line = { ...publish, did: d.did }
      expect(withListingChanges(d, [suggest, renamed, line])).toBe(d)
    }
  })

  it('reads in the page’s own words, internal notes last', () => {
    const none = { from: null, to: null }
    expect(
      listedChanges([
        { field: 'Internal notes', from: null, to: 'Asked them' },
        { field: 'x', from: '10', to: '12' },
        { field: 'y', from: '20', to: '22' },
        { field: 'Sort', from: '340', to: '120' },
        { field: 'Logo', ...none, picture: true, fable: true },
        { field: 'Location', ...none, fable: true },
        { field: 'Description', ...none },
        { field: 'Name', from: 'A', to: 'B' },
      ]).map(c => [c.field, c.words ?? `${c.from} → ${c.to}`])
    ).toEqual([
      ['Spot', 'Moved on the map'],
      ['Position', 'Moved'],
      ['Logo', 'A different picture, through Fable'],
      ['Location', 'Changed through Fable'],
      ['Description', 'Changed, too long to show'],
      ['Name', 'A → B'],
      ['Internal notes', 'null → Asked them'],
    ])
    const latitude = { field: 'Latitude', from: null, to: null }
    const words = (c: object) =>
      listedChanges([{ ...latitude, ...c }]).map(x => [x.field, x.words])
    expect(words({ to: '43.65' })).toEqual([['Spot', 'Placed on the map']])
    expect(words({ fable: true })).toEqual([
      ['Spot', 'Moved on the map, through Fable'],
    ])
  })
})
