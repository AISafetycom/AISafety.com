// The callcongress.ai banner (src/components/CallBanner.tsx): who sees it and
// until when. A trial for visitors in the USA, started December 2026; it
// switches itself off at the end date unless that is moved here.
//
// Pages are prerendered, so the bar is in every page's HTML, hidden. Two
// pieces decide whether it shows, before the page is first drawn, so nothing
// on the page moves when it appears:
// 1. the proxy (src/proxy.ts) adds the visitor's country, from Vercel's
//    x-vercel-ip-country header, to every page's response as a Server-Timing
//    entry (countryTiming);
// 2. a script at the top of <body> (src/app/layout.tsx) reads that entry and
//    marks <html> for a visitor who should see the bar (bootCallBanner).
// A page can read its own response's Server-Timing entries, so the country
// reaches it with nothing stored in the browser: the site sets no cookies
// for visitors (/privacy).

import { LIVE_SITE_HOSTS } from './live-site'

/** Where the banner's button goes. withUtm() adds the UTM tags. */
export const CALL_BANNER_URL = 'https://callcongress.ai/'

/** The banner shows until midnight at the start of this day, Pacific time
 *  (08:00 UTC), so it covers all of 14 January 2027 in every US time zone. */
export const CALL_BANNER_ENDS = Date.parse('2027-01-15T08:00:00Z')

/** Country codes (ISO 3166-1 alpha-2, as Vercel sends them) that see it. */
export const CALL_BANNER_COUNTRIES: readonly string[] = ['US']

/** The name of the Server-Timing entry that holds the visitor's country. */
export const COUNTRY_TIMING = 'country'

/** localStorage: when this browser closed the banner. It never shows again
 *  in this browser. */
export const CLOSED_KEY = 'aisafety_call_banner_closed'

/** sessionStorage, off the live site only: a country set with
 *  `?banner-country=US` (or any other code), kept for the rest of the tab's
 *  visit so a preview can be checked page by page. `?banner-country=` with
 *  no code hides the bar again. */
export const OVERRIDE_KEY = 'aisafety_banner_country'

/** The attribute on <html> that shows the bar (CallBanner.module.css). */
export const SHOW_ATTRIBUTE = 'data-call-banner'

/** The proxy's half: the Server-Timing entry to add to a page's response,
 *  or null (no country header, as on localhost, or the trial is over). Sent
 *  with every page, so a visitor whose country changes, a VPN switched on for
 *  instance, is up to date on their next page. */
export function countryTiming({
  header,
  now,
}: {
  /** Vercel's x-vercel-ip-country request header. */
  header: string | null
  now: number
}): string | null {
  if (now >= CALL_BANNER_ENDS || !header || !/^[A-Za-z]{2}$/.test(header))
    return null
  return `${COUNTRY_TIMING};desc=${header.toUpperCase()}`
}

type BootConfig = {
  ends: number
  countries: readonly string[]
  liveHosts: readonly string[]
  timing: string
  closedKey: string
  overrideKey: string
  attribute: string
}

/** The page's half. It runs as an inline script before the page is first
 *  drawn, so it is sent as text (callBannerScript): it must use nothing from
 *  outside itself, only its config and the browser's own globals. Marks
 *  <html> with SHOW_ATTRIBUTE when the visitor should see the bar. */
export function bootCallBanner(c: BootConfig): void {
  try {
    if (Date.now() >= c.ends) return
    try {
      if (localStorage.getItem(c.closedKey)) return
    } catch {
      // Site data blocked: the browser can't remember a close, so the bar
      // shows again on the next page.
    }
    let country: string | null = null
    if (c.liveHosts.indexOf(location.hostname.toLowerCase()) < 0) {
      let override = new URLSearchParams(location.search).get('banner-country')
      try {
        if (override !== null) sessionStorage.setItem(c.overrideKey, override)
        else override = sessionStorage.getItem(c.overrideKey)
      } catch {
        // Site data blocked: the override lasts for this page only.
      }
      if (override !== null) country = override.toUpperCase()
    }
    if (country === null) {
      // Browsers without Server-Timing (Safari before 16.4) get no bar.
      const page = performance.getEntriesByType('navigation')[0] as
        | PerformanceNavigationTiming
        | undefined
      const entries = (page && page.serverTiming) || []
      for (let i = 0; i < entries.length; i++)
        if (entries[i].name === c.timing)
          country = entries[i].description.toUpperCase()
    }
    if (country && c.countries.indexOf(country) >= 0)
      document.documentElement.setAttribute(c.attribute, '')
  } catch (err) {
    // The banner must never break a page: no bar instead.
    console.warn('[call-banner] could not decide', err)
  }
}

/** The inline script for layout.tsx: bootCallBanner with its config. */
export function callBannerScript(): string {
  const config: BootConfig = {
    ends: CALL_BANNER_ENDS,
    countries: CALL_BANNER_COUNTRIES,
    liveHosts: LIVE_SITE_HOSTS,
    timing: COUNTRY_TIMING,
    closedKey: CLOSED_KEY,
    overrideKey: OVERRIDE_KEY,
    attribute: SHOW_ATTRIBUTE,
  }
  return `(${bootCallBanner.toString()})(${JSON.stringify(config)})`
}

/** The inline script right after the bar in the page's HTML (CallBanner):
 *  publishes the bar's height as --call-banner-height before the rest of the
 *  page is drawn, so the Field map, which fills the window below the menu
 *  (map/page.module.css), has its final height from the first frame. The
 *  component's ResizeObserver keeps it right after that. */
export function callBannerHeightScript(): string {
  return `(function(){var r=document.documentElement,b=document.getElementById('call-banner');if(b&&r.hasAttribute('${SHOW_ATTRIBUTE}'))r.style.setProperty('--call-banner-height',b.offsetHeight+'px')})()`
}
