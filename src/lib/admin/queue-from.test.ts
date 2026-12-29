import { describe, expect, it } from 'vitest'
import { isFresh, itemAnswering, itemNaming, type FromRow } from './queue-from'

const MESSAGE = 'recMessageAAAAAAA'

function row(id: string, over: Partial<FromRow> = {}): FromRow {
  return {
    id,
    createdTime: '2026-12-21T14:28:00.000Z',
    dedupKey: 'email:1a2949c02b9b5141',
    targetRecord: 'recListingAAAAAAA',
    proposal: '{}',
    ...over,
  }
}

function replying(to: string, subject: string, key = 'reply'): string {
  const block = { to, subject }
  return JSON.stringify({ [key]: key === 'reply' ? block : [block] })
}

describe('itemNaming', () => {
  it('finds a correction by its dedup key', () => {
    expect(
      itemNaming(
        [row('other'), row('mine', { dedupKey: `correction:${MESSAGE}` })],
        MESSAGE
      )
    ).toBe('mine')
  })

  it('finds a correction by the submission on its proposal', () => {
    const proposal = JSON.stringify({ submission: { record: MESSAGE } })
    expect(itemNaming([row('mine', { proposal })], MESSAGE)).toBe('mine')
  })

  it('takes the earliest item about a suggested listing', () => {
    const about = { targetRecord: MESSAGE }
    expect(
      itemNaming(
        [
          row('change', { ...about, createdTime: '2026-12-25T00:00:00.000Z' }),
          row('addition', about),
        ],
        MESSAGE
      )
    ).toBe('addition')
  })

  it('ignores a row that only mentions the id', () => {
    const proposal = JSON.stringify({ note: `see ${MESSAGE}` })
    expect(itemNaming([row('other', { proposal })], MESSAGE)).toBeNull()
  })
})

describe('itemAnswering', () => {
  const message = {
    email: 'Ada@example.org',
    subject: 'AISafety.com message',
    sentAt: '2026-12-20T18:01:19.000Z',
  }
  const answer = replying('ada@example.org', 'Re: AISafety.com message: About')

  it('finds the item whose reply goes to the sender', () => {
    expect(itemAnswering([row('mine', { proposal: answer })], message)).toBe(
      'mine'
    )
  })

  it('finds it when the sender is one of several to answer', () => {
    const proposal = replying(
      'ada@example.org',
      'Re: AISafety.com message: About',
      'also_reply'
    )
    expect(itemAnswering([row('mine', { proposal })], message)).toBe('mine')
  })

  it.each([
    [
      "the same person's listing suggestion",
      {
        proposal: replying(
          'ada@example.org',
          'Airtable forms: someone has responded to Suggest a Community'
        ),
      },
    ],
    [
      "someone else's message",
      { proposal: replying('bo@example.org', 'Re: AISafety.com message: Map') },
    ],
    [
      'an item from before the message',
      { proposal: answer, createdTime: '2026-12-20T17:00:00.000Z' },
    ],
    [
      'an item from weeks later',
      { proposal: answer, createdTime: '2027-01-20T17:00:00.000Z' },
    ],
    ['an unreadable proposal', { proposal: '{"reply":' }],
    ['no proposal', { proposal: undefined }],
  ])('does not take %s', (_why, over) => {
    expect(itemAnswering([row('other', over)], message)).toBeNull()
  })
})

describe('isFresh', () => {
  it('is true for a day after the message', () => {
    const now = Date.parse('2026-12-21T12:00:00.000Z')
    expect(isFresh('2026-12-20T18:01:19.000Z', now)).toBe(true)
    expect(isFresh('2026-12-20T11:00:00.000Z', now)).toBe(false)
  })
})
