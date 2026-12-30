import { describe, expect, it, vi } from 'vitest'
import { couldLookLikeRobot, watchForSignOfLife } from './sign-of-life'
import { robotProof } from './analytics/robots'

const agents = {
  linux: 'Mozilla/5.0 (X11; Linux x86_64) Chrome/142.0.0.0 Safari/537.36',
  headless: 'Mozilla/5.0 (X11; Linux x86_64) HeadlessChrome/142.0.0.0',
  crawler: 'Mozilla/5.0 (compatible; bingbot/2.0)',
  mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15',
  windows: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/142.0.0.0',
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 27_2 like Mac OS X) Safari/604.1',
  android: 'Mozilla/5.0 (Linux; Android 17; K) Chrome/142.0.0.0 Mobile',
}

describe('couldLookLikeRobot', () => {
  it('is quiet in ordinary browsers', () => {
    for (const a of ['mac', 'windows', 'iphone', 'android'] as const)
      expect(
        couldLookLikeRobot({ userAgent: agents[a], webdriver: false }),
        a
      ).toBe(false)
  })

  // Otherwise a person there could be left out with no way to show themselves.
  it('covers every browser the server could take for a robot', () => {
    for (const [name, userAgent] of Object.entries(agents))
      for (const webdriver of [false, true])
        if (robotProof({ userAgent, webdriver, ip: '34.72.0.1' }))
          expect(couldLookLikeRobot({ userAgent, webdriver }), name).toBe(true)
  })
})

describe('watchForSignOfLife', () => {
  const start = (userAgent: string) => {
    const on = new Map<string, (e: Event) => void>()
    const target = {
      addEventListener: (type: string, fn: (e: Event) => void) =>
        void on.set(type, fn),
      removeEventListener: (type: string) => void on.delete(type),
    } as unknown as Window
    const send = vi.fn()
    const stop = watchForSignOfLife(
      send,
      { userAgent, webdriver: false },
      target
    )
    const fire = (type: string, timeStamp: number, isTrusted = true) =>
      on.get(type)?.({ type, timeStamp, isTrusted } as Event)
    return { on, send, stop, fire }
  }

  it('never listens in an ordinary browser', () => {
    expect(start(agents.windows).on.size).toBe(0)
  })

  it('takes a mouse, touch, scroll or key as a person', () => {
    for (const type of ['pointermove', 'touchstart', 'scroll', 'keydown']) {
      const { send, fire } = start(agents.linux)
      fire(type, 0)
      expect(send, type).toHaveBeenCalledTimes(1)
    }
  })

  it('ignores an event a script made up', () => {
    const { send, fire } = start(agents.linux)
    fire('wheel', 10, false)
    expect(send).not.toHaveBeenCalled()
  })

  it('sends again later in case one was lost, three times at most', () => {
    const { on, send, fire } = start(agents.linux)
    for (const t of [100, 200, 4_000]) fire('pointermove', t)
    expect(send).toHaveBeenCalledTimes(1)
    for (const t of [6_000, 12_000, 18_000, 24_000]) fire('pointermove', t)
    expect(send).toHaveBeenCalledTimes(3)
    expect(on.size).toBe(0)
  })
})
