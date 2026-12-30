import { describe, expect, it } from 'vitest'
import type { PreparedFile } from './queue-prepared'
import {
  goesTogether,
  needsOwnLook,
  type OnPage,
  sameChangeGroup,
  sameChangeText,
} from './queue-same-change'
import type { ForBryce, Suggestion } from './queue-suggest'

const file = (
  name: string,
  over: Partial<PreparedFile> = {}
): PreparedFile => ({
  id: `att${name}`,
  url: `https://dl.example/${name}`,
  filename: name,
  size: 6288,
  width: 250,
  height: 68,
  type: 'image/webp',
  ...over,
})
const logoRow = (f: PreparedFile, field = 'Logo') => ({
  type: 'Change',
  source: 'Queue chat',
  chat: { by: 'Rob', email: 'rob@example.org', row: 'recA', at: '2026-12-29' },
  changes: [{ field, to: [{ url: f.url, filename: f.filename }] }],
  preparedLogos: [f],
})
const textRow = (to: unknown, over: Record<string, unknown> = {}) => ({
  type: 'Change',
  source: 'Queue chat',
  chat: { email: 'rob@example.org' },
  changes: [{ field: 'Host name', to }],
  preparedLogos: [],
  ...over,
})

describe('sameChangeText', () => {
  it('is the same for one logo on two listings, whatever each file is called', () => {
    const a = sameChangeText(logoRow(file('govai-dc-winter.webp')))
    expect(a).not.toBeNull()
    expect(sameChangeText(logoRow(file('govai-uk-summer.webp')))).toBe(a)
  })

  it('differs for another picture, however it differs', () => {
    const a = sameChangeText(logoRow(file('a.webp')))
    for (const other of [
      file('b.webp', { size: 6289 }),
      file('b.webp', { width: 251 }),
      file('b.webp', { height: 67 }),
      file('b.png', { type: 'image/png' }),
    ]) {
      expect(sameChangeText(logoRow(other))).not.toBe(a)
    }
  })

  it('never groups a picture whose size is not known', () => {
    for (const f of [
      file('a.webp', { size: null }),
      file('a.webp', { width: null }),
      file('a.webp', { height: null }),
    ]) {
      expect(sameChangeText(logoRow(f))).toBeNull()
    }
    // a link that is not a file of the row's own
    expect(
      sameChangeText({ ...logoRow(file('a.webp')), preparedLogos: [] })
    ).toBeNull()
    // a picture taken off
    expect(
      sameChangeText({
        ...logoRow(file('a.webp')),
        changes: [{ field: 'Logo', to: null }],
      })
    ).toBeNull()
  })

  it('is the same for the same value, and not for another', () => {
    const a = sameChangeText(textRow('GovAI'))
    expect(sameChangeText(textRow('GovAI'))).toBe(a)
    expect(sameChangeText(textRow('Gov AI'))).not.toBe(a)
    expect(sameChangeText(textRow(null))).not.toBe(a)
  })

  it('goes by the whole change, in any order', () => {
    const two = (fields: [string, unknown][]) =>
      sameChangeText(
        textRow('', { changes: fields.map(([field, to]) => ({ field, to })) })
      )
    const a = two([
      ['Host name', 'GovAI'],
      ['Location', 'London, UK'],
    ])
    expect(
      two([
        ['Location', 'London, UK'],
        ['Host name', 'GovAI'],
      ])
    ).toBe(a)
    expect(two([['Host name', 'GovAI']])).not.toBe(a)
  })

  it('tells two people apart, and not one person by capitals', () => {
    const a = sameChangeText(textRow('GovAI'))
    expect(
      sameChangeText(textRow('GovAI', { chat: { email: 'ana@example.org' } }))
    ).not.toBe(a)
    expect(
      sameChangeText(textRow('GovAI', { chat: { email: ' Rob@Example.org ' } }))
    ).toBe(a)
  })

  it('leaves out every row that is not a chat’s change', () => {
    expect(sameChangeText(textRow('GovAI', { type: 'Add' }))).toBeNull()
    expect(sameChangeText(textRow('GovAI', { source: 'Broom' }))).toBeNull()
    expect(sameChangeText(textRow('GovAI', { source: 'Form' }))).toBeNull()
    expect(sameChangeText(textRow('GovAI', { chat: undefined }))).toBeNull()
    expect(sameChangeText(textRow('GovAI', { chat: {} }))).toBeNull()
    expect(sameChangeText(textRow('GovAI', { changes: [] }))).toBeNull()
  })

  it('never groups one that puts a listing on the site or takes it off', () => {
    for (const field of ['Publish?', 'Hide?']) {
      expect(
        sameChangeText(
          textRow('', {
            changes: [
              { field: 'Host name', to: 'GovAI' },
              { field, to: true },
            ],
          })
        )
      ).toBeNull()
    }
  })
})

const item = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  status: 'Pending',
  verdict: 'Fix' as string | null,
  sameChange: 'k' as string | null,
  forBryce: null as ForBryce | null,
  ...over,
})
const clear: OnPage = { edited: false, replying: false, byFable: false }
const suggestion = (over: Partial<Suggestion> = {}): ForBryce => ({
  kind: 'suggest',
  by: 'Rob Demo',
  at: '2026-12-29T00:00:00Z',
  did: 'accept',
  reason: null,
  rejectReply: null,
  keep: [],
  publicChoice: null,
  edited: [],
  print: { verdict: '', changes: '', target: '', edits: '', reply: '' },
  asked: null,
  ...over,
})

describe('needsOwnLook', () => {
  const first = item('a')
  const look = (
    over: Record<string, unknown>,
    page = clear,
    teammate = false
  ) => needsOwnLook(item('b', over), first, page, teammate)

  it('lets an untouched one go', () => {
    expect(look({})).toBeNull()
    expect(look({}, clear, true)).toBeNull()
  })

  it('keeps back one that would go out differently, or is being worked on', () => {
    expect(look({}, { ...clear, edited: true })).toBe('edited')
    expect(look({}, { ...clear, replying: true })).toBe('Fable is replying')
    expect(look({}, { ...clear, byFable: true })).toBe('changed by Fable')
    expect(look({ status: 'Revising' })).toBe('being revised')
  })

  it('keeps back one they want Bryce to check, when this one is not', () => {
    const checked = { ...clear, checked: true }
    expect(look({}, checked, true)).toBe('Bryce checks it first')
    // One suggested already says that instead.
    expect(look({ forBryce: suggestion() }, checked, true)).toBe(
      'already suggested'
    )
  })

  it('keeps back one Fable judged differently', () => {
    expect(look({ verdict: 'Dismiss' })).toBe('Fable says Dismiss')
    expect(look({ verdict: null })).toBe('no verdict')
  })

  it('confirms a suggested Apply with the rest', () => {
    expect(look({ forBryce: suggestion() })).toBeNull()
  })

  it('keeps back a suggestion of anything else, a question and a note', () => {
    expect(look({ forBryce: suggestion({ did: 'reject' }) })).toBe(
      'Rob suggested otherwise'
    )
    expect(
      look({
        forBryce: {
          kind: 'ask',
          by: 'Rob Demo',
          at: '',
          question: 'Sure?',
          answer: null,
        } as ForBryce,
      })
    ).toBe('a question on it')
    expect(
      look({ forBryce: { kind: 'back', by: 'Rob', at: '' } as ForBryce })
    ).toBe('a note on it')
  })

  it('keeps back a suggestion whose words the page has not shown', () => {
    const noted = suggestion({ reason: 'New logo since October' })
    expect(look({ forBryce: noted })).toBe('a note from Rob')
    // the same words are on the item in view
    expect(
      needsOwnLook(
        item('b', { forBryce: noted }),
        item('a', { forBryce: noted }),
        clear,
        false
      )
    ).toBeNull()
  })

  it('has nothing left to suggest on one already suggested', () => {
    expect(look({ forBryce: suggestion() }, clear, true)).toBe(
      'already suggested'
    )
  })
})

describe('sameChangeGroup', () => {
  const group = (
    of: ReturnType<typeof item>,
    items: ReturnType<typeof item>[],
    page: (x: { id: string }) => OnPage = () => clear
  ) => sameChangeGroup(of, items, x => x.status !== 'Applied', page, false)

  it('is the item in view first, then the others that wait', () => {
    const [a, b, c, other, done] = [
      item('a'),
      item('b'),
      item('c'),
      item('d', { sameChange: 'z' }),
      item('e', { status: 'Applied' }),
    ]
    const g = group(b, [a, b, c, other, done])
    expect(g.map(m => m.item.id)).toEqual(['b', 'a', 'c'])
    expect(goesTogether(g).map(x => x.id)).toEqual(['b', 'a', 'c'])
  })

  it('is empty for an item on its own, one with no key, and one decided', () => {
    expect(group(item('a'), [item('a')])).toEqual([])
    const none = item('a', { sameChange: null })
    expect(group(none, [none, item('b', { sameChange: null })])).toEqual([])
    const done = item('a', { status: 'Applied' })
    expect(group(done, [done, item('b')])).toEqual([])
  })

  it('leaves behind the ones that need a look of their own', () => {
    const items = [item('a'), item('b'), item('c')]
    const g = group(items[0], items, x => ({ ...clear, edited: x.id === 'b' }))
    expect(g.map(m => m.alone)).toEqual([null, 'edited', null])
    expect(goesTogether(g).map(x => x.id)).toEqual(['a', 'c'])
  })

  it('offers nothing when the item in view stays behind, or is all that goes', () => {
    const items = [item('a'), item('b')]
    expect(
      goesTogether(
        group(items[0], items, x => ({ ...clear, edited: x.id === 'a' }))
      )
    ).toEqual([])
    expect(
      goesTogether(
        group(items[0], items, x => ({ ...clear, edited: x.id === 'b' }))
      )
    ).toEqual([])
    expect(goesTogether([])).toEqual([])
  })
})
