import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadUnseenReply, storeUnseenReply } from './unseen-reply'

const reply = { turnIndex: 3, sentAt: 1_000, sessionId: 'abc' }

function fakeStorage(overrides: Partial<Storage> = {}) {
  const items = new Map<string, string>()
  return {
    items,
    getItem: (k: string) => items.get(k) ?? null,
    setItem: (k: string, v: string) => void items.set(k, v),
    removeItem: (k: string) => void items.delete(k),
    ...overrides,
  }
}

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.stubGlobal('sessionStorage', fakeStorage())
  storeUnseenReply(null)
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('unseen reply', () => {
  it('survives a full page load', async () => {
    storeUnseenReply(reply)
    // A page load starts the module afresh; only the tab's storage carries on.
    vi.resetModules()
    const nextPage = await import('./unseen-reply')
    expect(nextPage.loadUnseenReply()).toEqual(reply)
  })

  it('is gone once it has been seen', () => {
    storeUnseenReply(reply)
    storeUnseenReply(null)
    expect(loadUnseenReply()).toBeNull()
  })

  it('still works on one page when the browser refuses storage', () => {
    const refuse = () => {
      throw new Error('blocked')
    }
    vi.stubGlobal(
      'sessionStorage',
      fakeStorage({ getItem: refuse, setItem: refuse, removeItem: refuse })
    )
    storeUnseenReply(reply)
    expect(loadUnseenReply()).toEqual(reply)
    storeUnseenReply(null)
    expect(loadUnseenReply()).toBeNull()
  })

  it('ignores a stored value it does not recognize', () => {
    for (const junk of ['{"turnIndex":"3"}', 'null', 'not json']) {
      vi.stubGlobal('sessionStorage', fakeStorage({ getItem: () => junk }))
      expect(loadUnseenReply()).toBeNull()
    }
  })
})
