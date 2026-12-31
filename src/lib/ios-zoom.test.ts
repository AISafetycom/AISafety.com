import { describe, expect, it } from 'vitest'
import {
  alwaysLetsPinch,
  isIos,
  withoutZoomLimit,
  withZoomLimit,
} from './ios-zoom'

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)'
const MAC =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15'

describe('isIos', () => {
  it('is true on an iPhone, whatever the browser', () => {
    const iphone = { platform: 'iPhone', maxTouchPoints: 5 }
    for (const browser of [
      'Version/18.0 Safari/604.1',
      'CriOS/130.0.0.0',
      '',
    ]) {
      expect(isIos({ ...iphone, userAgent: `${IPHONE} ${browser}` })).toBe(true)
    }
  })

  it('is true on an iPad that says it is a Mac, and false on a Mac', () => {
    const mac = { userAgent: MAC, platform: 'MacIntel' }
    expect(isIos({ ...mac, maxTouchPoints: 5 })).toBe(true)
    expect(isIos({ ...mac, maxTouchPoints: 0 })).toBe(false)
  })

  it('is false on Android', () => {
    expect(
      isIos({
        userAgent:
          'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36',
        platform: 'Linux armv81',
        maxTouchPoints: 5,
      })
    ).toBe(false)
  })
})

describe('alwaysLetsPinch', () => {
  it.each([
    ['Safari', 'Version/18.0 Mobile/15E148 Safari/604.1'],
    ['Chrome', 'CriOS/130.0.0.0 Mobile/15E148 Safari/604.1'],
    ['Firefox', 'FxiOS/130.0 Mobile/15E148 Safari/605.1.15'],
    ['DuckDuckGo', 'Version/18.0 Mobile/15E148 DuckDuckGo/7 Safari/605.1.15'],
  ])('is true in %s', (_name, browser) => {
    expect(alwaysLetsPinch(`${IPHONE} ${browser}`)).toBe(true)
  })

  it.each([
    ['Edge', 'Version/18.0 EdgiOS/130.0.0.0 Mobile/15E148 Safari/604.1'],
    ['Opera', 'Version/18.0 Mobile/15E148 Safari/604.1 OPT/5.0'],
    ['a page inside another app', 'Mobile/15E148'],
  ])('is false in %s', (_name, browser) => {
    expect(alwaysLetsPinch(`${IPHONE} ${browser}`)).toBe(false)
  })
})

describe('the zoom limit', () => {
  const viewport = 'width=device-width, initial-scale=1'
  const limited = 'width=device-width, initial-scale=1, maximum-scale=1'

  it('is added once', () => {
    expect(withZoomLimit(viewport)).toBe(limited)
    expect(withZoomLimit(limited)).toBe(limited)
  })

  it('comes off again', () => {
    expect(withoutZoomLimit(limited)).toBe(viewport)
    expect(withoutZoomLimit(viewport)).toBe(viewport)
  })
})
