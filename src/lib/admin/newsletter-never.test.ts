import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { kv, resetKv } from './__fixtures__/fake-ac'

// The note of what "Never put it in a newsletter" replaced, in the pretend
// Upstash: another server (a fresh module) must find it there.
vi.mock('@upstash/redis', async () => ({
  Redis: (await import('./__fixtures__/fake-ac')).FakeRedis,
}))

const ID = 'recEventTicked001'
const server = async () => {
  vi.resetModules()
  return import('./newsletter-never')
}

beforeEach(() => {
  resetKv()
  vi.stubEnv('KV_REST_API_URL', 'https://fake.upstash.io')
  vi.stubEnv('KV_REST_API_TOKEN', 'fake')
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('what Never replaced', () => {
  it('is found by another server, no hold at all too', async () => {
    for (const hold of ['Until details are out', null]) {
      await (await server()).noteBeforeNever(ID, { hold })
      expect(await (await server()).beforeNever(ID)).toEqual({ hold })
    }
    expect(await (await server()).beforeNever('recSomeOther00001')).toBeNull()
  })

  it('is cleared, and runs out after a month', async () => {
    const { beforeNever, noteBeforeNever } = await server()
    await noteBeforeNever(ID, { hold: null })
    const [[, until]] = [...kv.expiry]
    expect(Math.round((until - Date.now()) / 86_400_000)).toBe(30)
    await noteBeforeNever(ID, null)
    expect(await beforeNever(ID)).toBeNull()
  })

  it('can’t be told while Upstash is down, which stops nothing', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { beforeNever, noteBeforeNever } = await server()
    kv.down = true
    await noteBeforeNever(ID, { hold: null })
    expect(await beforeNever(ID)).toBeNull()
    expect(warn).toHaveBeenCalledTimes(2)
  })
})
