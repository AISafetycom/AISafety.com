import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  CALL_BANNER_ENDS,
  CLOSED_KEY,
  COUNTRY_TIMING,
  OVERRIDE_KEY,
  SHOW_ATTRIBUTE,
  bootCallBanner,
  callBannerScript,
  countryTiming,
} from './call-banner'

const before = Date.parse('2026-12-10T12:00:00Z')

describe('countryTiming', () => {
  it("adds the visitor's country to the page's response", () => {
    expect(countryTiming({ header: 'us', now: before })).toBe(
      `${COUNTRY_TIMING};desc=US`
    )
  })

  it('adds nothing without a country, or once the trial is over', () => {
    expect(countryTiming({ header: null, now: before })).toBeNull()
    expect(countryTiming({ header: 'XX1', now: before })).toBeNull()
    expect(countryTiming({ header: 'US', now: CALL_BANNER_ENDS })).toBeNull()
  })
})

/** A browser for bootCallBanner: the country its page was sent with, its
 *  address, and its storage. */
function fakeBrowser({
  country = '',
  hostname = 'aisafety.com',
  search = '',
  local = {} as Record<string, string>,
  session = {} as Record<string, string>,
}) {
  const attributes = new Set<string>()
  const storage = (items: Record<string, string>) => ({
    getItem: (key: string) => (key in items ? items[key] : null),
    setItem: (key: string, value: string) => {
      items[key] = value
    },
  })
  const serverTiming = [
    { name: 'other', description: 'x' },
    ...(country ? [{ name: COUNTRY_TIMING, description: country }] : []),
  ]
  vi.stubGlobal('performance', {
    getEntriesByType: (type: string) =>
      type === 'navigation' ? [{ serverTiming }] : [],
  })
  vi.stubGlobal('document', {
    documentElement: { setAttribute: (name: string) => attributes.add(name) },
  })
  vi.stubGlobal('location', { hostname, search })
  vi.stubGlobal('localStorage', storage(local))
  vi.stubGlobal('sessionStorage', storage(session))
  return { shown: () => attributes.has(SHOW_ATTRIBUTE), session }
}

const config = {
  ends: CALL_BANNER_ENDS,
  countries: ['US'],
  liveHosts: ['aisafety.com', 'www.aisafety.com'],
  timing: COUNTRY_TIMING,
  closedKey: CLOSED_KEY,
  overrideKey: OVERRIDE_KEY,
  attribute: SHOW_ATTRIBUTE,
}

describe('bootCallBanner', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('shows the bar to visitors in the USA', () => {
    vi.useFakeTimers({ now: before })
    const browser = fakeBrowser({ country: 'US' })
    bootCallBanner(config)
    expect(browser.shown()).toBe(true)
  })

  it('hides it elsewhere, without a country, once closed, or after the end', () => {
    vi.useFakeTimers({ now: before })
    let browser = fakeBrowser({ country: 'GB' })
    bootCallBanner(config)
    expect(browser.shown()).toBe(false)

    browser = fakeBrowser({})
    bootCallBanner(config)
    expect(browser.shown()).toBe(false)

    browser = fakeBrowser({
      country: 'US',
      local: { [CLOSED_KEY]: '2026-12-10T12:00:00.000Z' },
    })
    bootCallBanner(config)
    expect(browser.shown()).toBe(false)

    vi.setSystemTime(CALL_BANNER_ENDS)
    browser = fakeBrowser({ country: 'US' })
    bootCallBanner(config)
    expect(browser.shown()).toBe(false)
  })

  it('takes ?banner-country= off the live site and keeps it for the tab', () => {
    vi.useFakeTimers({ now: before })
    let browser = fakeBrowser({
      hostname: 'localhost',
      search: '?banner-country=us',
    })
    bootCallBanner(config)
    expect(browser.shown()).toBe(true)
    const session = browser.session

    browser = fakeBrowser({ hostname: 'localhost', session })
    bootCallBanner(config)
    expect(browser.shown()).toBe(true)

    // An empty value turns it off again, even in the USA.
    browser = fakeBrowser({
      hostname: 'localhost',
      search: '?banner-country=',
      country: 'US',
      session,
    })
    bootCallBanner(config)
    expect(browser.shown()).toBe(false)
  })

  it('ignores ?banner-country= on the live site', () => {
    vi.useFakeTimers({ now: before })
    const browser = fakeBrowser({ search: '?banner-country=US' })
    bootCallBanner(config)
    expect(browser.shown()).toBe(false)
  })
})

describe('callBannerScript', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('is a script that runs on its own, with the real config', () => {
    vi.useFakeTimers({ now: before })
    const browser = fakeBrowser({ country: 'US' })
    new Function(callBannerScript())()
    expect(browser.shown()).toBe(true)
  })
})
