import { describe, expect, it } from 'vitest'
import {
  cleanMessages,
  cleanStatusRows,
  cleanName,
  cleanTeamOthers,
  cleanThreads,
  copyEmail,
  copyStatusRows,
  copyThread,
  COPY_FIELD,
  firstName,
  interleave,
  mergeStatusRows,
  otherMessages,
  othersSince,
  OTHERS_SENT_MAX,
  ownReplyFirst,
} from './queue-chat-shared'

const rob = {
  id: 'rob@aisafety.com',
  messages: [
    {
      role: 'you',
      by: 'Rob Grayson',
      at: '2026-11-30T03:00:00Z',
      text: 'Is the link dead?',
    },
    { role: 'fable', at: '2026-11-30T03:02:00Z', text: 'Yes, it 404s.' },
  ],
}

describe('cleaning what comes in', () => {
  it('keeps the words, who said them and a file count, and nothing else', () => {
    expect(
      cleanMessages([
        { role: 'you', by: 'Rob <b>', at: 'a', text: 'hi', files: 2, extra: 1 },
        { role: 'fable', by: 'Fake', at: 'b', text: 'ok' },
        { role: 'error', at: 'c', text: 'x' },
        { role: 'you', at: 'd', text: '   ' },
        { role: 'you', at: 'e', text: '', files: 1 },
        'junk',
        { role: 'you', text: 'no time' },
      ])
    ).toEqual([
      { role: 'you', by: 'Rob b', at: 'a', text: 'hi', files: 2 },
      { role: 'fable', at: 'b', text: 'ok' },
      { role: 'you', at: 'e', text: '', files: 1 },
    ])
    expect(cleanMessages('nope')).toEqual([])
  })

  it('names a teammate thread by its own messages', () => {
    const [t] = cleanTeamOthers([rob, { id: 'x', messages: [] }, 7])
    expect(t.id).toBe('team:rob@aisafety.com')
    expect(t.name).toBe('Rob Grayson')
    expect(t.messages).toHaveLength(2)
    expect(cleanTeamOthers(null)).toEqual([])
  })

  it('reads a copy record of the owner by its field ids', () => {
    const t = copyThread({
      [COPY_FIELD.name]: 'Bryce',
      [COPY_FIELD.email]: 'Bryce@Example.org',
      [COPY_FIELD.messages]: JSON.stringify([
        { role: 'you', by: 'Bryce', at: 'a', text: 'Publish?' },
      ]),
    })
    expect(t?.name).toBe('Bryce')
    expect(t && copyEmail(t)).toBe('bryce@example.org')
    expect(copyThread({ [COPY_FIELD.messages]: '{broken' })).toBeNull()
    expect(copyThread({ [COPY_FIELD.messages]: '[]' })).toBeNull()
    expect(cleanThreads([t, { id: 'y' }])).toEqual([t])
  })

  it('keeps names to letters', () => {
    expect(cleanName(' Rob  Grayson ')).toBe('Rob Grayson')
    expect(cleanName(7)).toBe('')
    expect(firstName('Rob Grayson')).toBe('Rob')
  })
})

describe('placing them among this chat', () => {
  const others = otherMessages(cleanTeamOthers([rob]))

  it('puts each where it falls in time, the newest after the last', () => {
    const own = [
      { at: '2026-11-30T02:00:00Z' },
      { at: '2026-11-30T03:01:00Z' },
      { at: '' },
    ]
    const { before, after } = interleave(own, others)
    expect(before.map(b => b.map(o => o.text))).toEqual([
      [],
      ['Is the link dead?'],
      [],
    ])
    expect(after.map(o => o.text)).toEqual(['Yes, it 404s.'])
    expect(others[1].owner).toBe('Rob Grayson')
  })

  it('tells Fable only what came since, saying whose chat an answer was in', () => {
    expect(othersSince(others, '2026-11-30T03:01:00Z')).toEqual([
      {
        role: 'fable',
        to: 'Rob Grayson',
        at: '2026-11-30T03:02:00Z',
        text: 'Yes, it 404s.',
      },
    ])
    expect(othersSince(others, '')).toHaveLength(2)
    expect(othersSince(others, '2027')).toEqual([])
    const many = otherMessages([
      {
        id: 'a',
        name: 'Rob',
        messages: Array.from({ length: 60 }, (_, i) => ({
          role: 'you' as const,
          at: `2026-11-30T03:${String(i).padStart(2, '0')}:00Z`,
          text: `m${i}`,
          ...(i === 59 ? { files: 2 } : {}),
        })),
      },
    ])
    const sent = othersSince(many, '')
    expect(sent).toHaveLength(OTHERS_SENT_MAX)
    expect(sent[sent.length - 1]).toEqual({
      role: 'you',
      by: 'Rob',
      at: '2026-11-30T03:59:00Z',
      text: 'm59\n(sent 2 files)',
    })
  })
})

describe('cleanStatusRows', () => {
  it('keeps row ids with a reply time or an answer under way', () => {
    expect(
      cleanStatusRows({
        recAAAAAAAAAAAAAA: { last: '2026-11-30T10:00:00Z' },
        recBBBBBBBBBBBBBB: { answering: true, last: 7 },
        recCCCCCCCCCCCCCC: { answering: 'yes' },
        'not-a-row': { last: '2026-11-30T10:00:00Z' },
        recDDDDDDDDDDDDDD: null,
      })
    ).toEqual({
      recAAAAAAAAAAAAAA: { last: '2026-11-30T10:00:00Z' },
      recBBBBBBBBBBBBBB: { answering: true },
    })
  })
  it('is empty for anything but an object', () => {
    for (const raw of [null, undefined, 'x', 3, ['recAAAAAAAAAAAAAA']]) {
      expect(cleanStatusRows(raw)).toEqual({})
    }
  })
})

describe('mergeStatusRows', () => {
  it('adds the teammates’ rows, the newer reply winning', () => {
    expect(
      mergeStatusRows(
        {
          recAAAAAAAAAAAAAA: { last: '2026-11-30T10:00:00Z' },
          recBBBBBBBBBBBBBB: { last: '2026-11-30T12:00:00Z' },
        },
        {
          recAAAAAAAAAAAAAA: { last: '2026-11-30T11:00:00Z' },
          recBBBBBBBBBBBBBB: { last: '2026-11-30T09:00:00Z', answering: true },
          recCCCCCCCCCCCCCC: { last: '2026-11-29T09:00:00Z' },
        }
      )
    ).toEqual({
      recAAAAAAAAAAAAAA: { last: '2026-11-30T11:00:00Z' },
      recBBBBBBBBBBBBBB: { last: '2026-11-30T12:00:00Z', answering: true },
      recCCCCCCCCCCCCCC: { last: '2026-11-29T09:00:00Z' },
    })
  })
})

describe('copyStatusRows', () => {
  const copy = (row: unknown, last: unknown, email = 'bryce@example.org') => ({
    fields: {
      [COPY_FIELD.row]: row,
      [COPY_FIELD.last]: last,
      [COPY_FIELD.email]: email,
    },
  })
  it('gives each copied chat’s last reply, by Queue row', () => {
    expect(
      copyStatusRows(
        [
          copy('recAAAAAAAAAAAAAA', '2026-12-02T05:00:00Z'),
          copy('recBBBBBBBBBBBBBB', '2026-12-01T09:00:00Z'),
        ],
        'rob@example.org'
      )
    ).toEqual({
      recAAAAAAAAAAAAAA: { last: '2026-12-02T05:00:00Z' },
      recBBBBBBBBBBBBBB: { last: '2026-12-01T09:00:00Z' },
    })
  })
  it('leaves out the asker’s own copy and anything misshapen', () => {
    expect(
      copyStatusRows(
        [
          copy('recAAAAAAAAAAAAAA', '2026-12-02T05:00:00Z', 'Rob@Example.org'),
          copy('not-a-row', '2026-12-02T05:00:00Z'),
          copy('recBBBBBBBBBBBBBB', ''),
          copy('recCCCCCCCCCCCCCC', 'yesterday'),
          copy('recDDDDDDDDDDDDDD', 12),
          { fields: undefined },
        ],
        'rob@example.org'
      )
    ).toEqual({})
  })
})

describe('ownReplyFirst', () => {
  const walk = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }]
  const all = () => true

  it("goes to one's own finished reply not read yet, the earliest first", () => {
    const own = {
      c: { last: '2026-12-11T05:00:00Z' },
      d: { last: '2026-12-11T04:00:00Z' },
    }
    expect(ownReplyFirst(walk, own, {}, all)?.id).toBe('d')
  })

  it('passes over a reply already read and one still being written', () => {
    const own = {
      b: { last: '2026-12-11T04:00:00Z' },
      c: { last: '2026-12-11T03:00:00Z', answering: true },
      d: { last: '2026-12-11T05:00:00Z' },
    }
    const seen = { b: '2026-12-11T04:00:00Z' }
    expect(ownReplyFirst(walk, own, seen, all)?.id).toBe('d')
  })

  it("leaves a teammate's chat to list order (Bryce, 11 Dec 2026)", () => {
    // Rob's chats are in the list's rows, not in one's own: none is a
    // reply to go to first, so the walk takes the next item.
    const own = {}
    expect(ownReplyFirst(walk, own, {}, all)).toBeUndefined()
  })

  it('passes over what the caller rules out', () => {
    const own = {
      a: { last: '2026-12-11T03:00:00Z' },
      b: { last: '2026-12-11T04:00:00Z' },
    }
    expect(ownReplyFirst(walk, own, {}, x => x.id !== 'a')?.id).toBe('b')
  })
})
