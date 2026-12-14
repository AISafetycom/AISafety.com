import { afterEach, describe, expect, it, vi } from 'vitest'

// The module builds its Upstash client when it loads, from these. The Vercel
// build has them set, and a test must never read or write the real store.
vi.hoisted(() => {
  for (const key of [
    'KV_REST_API_URL',
    'KV_REST_API_TOKEN',
    'UPSTASH_REDIS_REST_URL',
    'UPSTASH_REDIS_REST_TOKEN',
  ]) {
    delete process.env[key]
  }
})

import { filedChanges, filedNames, recordFiled } from './change-filed'

afterEach(() => vi.restoreAllMocks())

describe('filedNames', () => {
  it('reads record id → name', () => {
    expect(
      filedNames({
        recAbCdEfGhIjKlMn: 'Rob Grayson',
        recZzZzZzZzZzZzZz: '  Bryce  ',
      })
    ).toEqual({
      recAbCdEfGhIjKlMn: 'Rob Grayson',
      recZzZzZzZzZzZzZz: 'Bryce',
    })
  })

  it('is empty for an empty or missing hash', () => {
    expect(filedNames(null)).toEqual({})
    expect(filedNames(undefined)).toEqual({})
    expect(filedNames({})).toEqual({})
  })

  it('leaves out an entry that is not a record id with a name, and says so', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(
      filedNames({
        recAbCdEfGhIjKlMn: 'Rob',
        'not-a-record': 'Rob',
        recZzZzZzZzZzZzZz: '',
        recYyYyYyYyYyYyYy: 42,
      })
    ).toEqual({ recAbCdEfGhIjKlMn: 'Rob' })
    expect(warn).toHaveBeenCalledTimes(3)
  })
})

// With no Redis, as on a dev server.
describe('without Redis', () => {
  it('reads nothing', async () => {
    expect(await filedChanges()).toEqual({})
  })

  it('refuses to note a row, so the caller can say so', async () => {
    await expect(recordFiled('recAbCdEfGhIjKlMn', 'Rob')).rejects.toThrow(
      'Upstash Redis is not set up'
    )
  })

  it('refuses a bad id or an empty name first', async () => {
    await expect(recordFiled('nope', 'Rob')).rejects.toThrow('not a record id')
    await expect(recordFiled('recAbCdEfGhIjKlMn', ' ')).rejects.toThrow(
      'no name'
    )
  })
})
