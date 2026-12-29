import { describe, expect, it } from 'vitest'
import { isIosSafari, withZoomLimit } from './ios-zoom'

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)'
const MAC =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)'

const iphone = (browser: string) => ({
  userAgent: `${IPHONE} ${browser}`,
  platform: 'iPhone',
  maxTouchPoints: 5,
})
const mac = (maxTouchPoints: number) => ({
  userAgent: `${MAC} Version/18.0 Safari/605.1.15`,
  platform: 'MacIntel',
  maxTouchPoints,
})

describe('isIosSafari', () => {
  it('is true in Safari on an iPhone', () => {
    expect(isIosSafari(iphone('Version/18.0 Mobile/15E148 Safari/604.1'))).toBe(
      true
    )
  })

  it('is true on an iPad that says it is a Mac, and false on a Mac', () => {
    expect(isIosSafari(mac(5))).toBe(true)
    expect(isIosSafari(mac(0))).toBe(false)
  })

  it.each([
    ['Chrome', 'CriOS/130.0.0.0 Mobile/15E148 Safari/604.1'],
    ['Firefox', 'FxiOS/130.0 Mobile/15E148 Safari/605.1.15'],
    ['Edge', 'Version/18.0 EdgiOS/130.0.0.0 Mobile/15E148 Safari/604.1'],
    ['DuckDuckGo', 'Version/18.0 Mobile/15E148 DuckDuckGo/7 Safari/605.1.15'],
    ['Opera', 'Version/18.0 Mobile/15E148 Safari/604.1 OPT/5.0'],
    ['a page inside another app', 'Mobile/15E148'],
  ])('is false in %s on an iPhone', (_name, browser) => {
    expect(isIosSafari(iphone(browser))).toBe(false)
  })

  it('is false on Android', () => {
    expect(
      isIosSafari({
        userAgent:
          'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36',
        platform: 'Linux armv81',
        maxTouchPoints: 5,
      })
    ).toBe(false)
  })
})

describe('withZoomLimit', () => {
  it('adds the limit once', () => {
    const once = withZoomLimit('width=device-width, initial-scale=1')
    expect(once).toBe('width=device-width, initial-scale=1, maximum-scale=1')
    expect(withZoomLimit(once)).toBe(once)
  })
})
