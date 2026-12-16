import { describe, expect, it } from 'vitest'
import { isIos, withZoomLimit } from './ios-zoom'

describe('isIos', () => {
  it('is true on an iPhone', () => {
    expect(
      isIos({
        userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)',
        platform: 'iPhone',
        maxTouchPoints: 5,
      })
    ).toBe(true)
  })

  it('is true on an iPad that says it is a Mac', () => {
    expect(
      isIos({
        userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
        platform: 'MacIntel',
        maxTouchPoints: 5,
      })
    ).toBe(true)
  })

  it('is false on a Mac and on Android, where the limit would stop pinching', () => {
    expect(
      isIos({
        userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
        platform: 'MacIntel',
        maxTouchPoints: 0,
      })
    ).toBe(false)
    expect(
      isIos({
        userAgent: 'Mozilla/5.0 (Linux; Android 15; Pixel 9)',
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
