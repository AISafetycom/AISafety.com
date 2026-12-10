'use client'

import { useEffect, useRef, useState } from 'react'
import Button from './Button'
import { trackCallBanner } from '@/lib/analytics'
import { isLiveSiteHost } from '@/lib/live-site'
import { withUtm } from '@/lib/utm'
import {
  CALL_BANNER_ENDS,
  CALL_BANNER_URL,
  callBannerShows,
  freshCountry,
} from '@/lib/call-banner'
import styles from './CallBanner.module.css'

/** This browser closed the banner: it never shows again here. */
const CLOSED_KEY = 'aisafety_call_banner_closed'
/** The visitor's country from /api/visitor-country, with when it was looked
 *  up, so most page views need no request (see freshCountry). */
const COUNTRY_KEY = 'aisafety_country'
/** sessionStorage: the view was already counted this session. */
const SEEN_KEY = 'aisafety_call_banner_seen'

const HREF = withUtm(CALL_BANNER_URL, 'call-banner')

// localStorage and sessionStorage throw in some private modes and when site
// data is blocked. Then the banner simply doesn't remember: a visitor who
// closed it sees it again on their next page, and the country is looked up
// on every page.
function readStorage(storage: () => Storage, key: string): string | null {
  try {
    return storage().getItem(key)
  } catch {
    return null
  }
}
function writeStorage(storage: () => Storage, key: string, value: string) {
  try {
    storage().setItem(key, value)
  } catch {
    // See above: not remembering is the fallback.
  }
}
const local = () => window.localStorage
const session = () => window.sessionStorage

/**
 * A bar above the menu asking visitors in the USA to call their
 * representatives, linking to callcongress.ai (a Lightcone Infrastructure
 * project). A trial until CALL_BANNER_ENDS (src/lib/call-banner.ts), after
 * which it never renders. Pages are prerendered, so the static HTML never
 * holds it: the browser looks up its country and adds the bar if it's in
 * the USA. Closing it hides it for good in that browser.
 *
 * Off the live site (localhost, Vercel previews) `?banner-country=US` (or
 * any other code) sets the country, so it can be checked from anywhere.
 *
 * `demo` (the /design-system page only) shows the bar as it looks, always,
 * without looking anything up, counting anything, or moving the menu.
 */
export default function CallBanner({ demo = false }: { demo?: boolean }) {
  const [show, setShow] = useState(demo)
  const ref = useRef<HTMLElement>(null)

  useEffect(() => {
    if (demo) return
    const now = Date.now()
    if (readStorage(local, CLOSED_KEY) || now >= CALL_BANNER_ENDS) return

    if (!isLiveSiteHost(window.location.hostname)) {
      const override = new URLSearchParams(window.location.search).get(
        'banner-country'
      )
      if (override !== null)
        writeStorage(
          local,
          COUNTRY_KEY,
          JSON.stringify({ country: override.toUpperCase() || null, at: now })
        )
    }

    let cancelled = false
    const decide = (country: string | null) => {
      if (!cancelled && callBannerShows({ country, closed: false, now }))
        setShow(true)
    }

    const known = freshCountry(readStorage(local, COUNTRY_KEY), now)
    if (known !== undefined) {
      decide(known)
      return
    }
    fetch('/api/visitor-country')
      .then(res => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        return res.json() as Promise<{ country: string | null }>
      })
      .then(({ country }) => {
        writeStorage(
          local,
          COUNTRY_KEY,
          JSON.stringify({ country, at: Date.now() })
        )
        decide(country)
      })
      // No country, no banner: the page itself is unaffected.
      .catch(err => console.warn('[call-banner] country lookup failed', err))
    return () => {
      cancelled = true
    }
  }, [demo])

  // Count the view once per browser session, not on every page.
  useEffect(() => {
    if (demo || !show || readStorage(session, SEEN_KEY)) return
    writeStorage(session, SEEN_KEY, '1')
    trackCallBanner('view')
  }, [demo, show])

  // The bar's height, for the Field map, which fills the window below the
  // menu (map/page.module.css). It changes as the text wraps.
  useEffect(() => {
    const el = ref.current
    if (demo || !show || !el) return
    const root = document.documentElement
    const publish = () =>
      root.style.setProperty('--call-banner-height', `${el.offsetHeight}px`)
    publish()
    const observer = new ResizeObserver(publish)
    observer.observe(el)
    return () => {
      observer.disconnect()
      root.style.removeProperty('--call-banner-height')
    }
  }, [demo, show])

  if (!show) return null

  const close = () => {
    if (demo) return
    writeStorage(local, CLOSED_KEY, new Date().toISOString())
    trackCallBanner('close')
    setShow(false)
  }

  return (
    <aside
      ref={ref}
      // The menu measures the bar by this id (Navigation.tsx); the demo
      // copy sits mid-page, so it has none.
      id={demo ? undefined : 'call-banner'}
      aria-label="Call your representatives"
      className={`${styles.banner} padding-top-12px padding-bottom-12px padding-left-56px padding-right-56px`}
    >
      <div className="flex items-center justify-center gap-24px flex-col-mobile">
        <p className={`${styles.message} paragraph-small-bold shadow-text`}>
          Live in the USA? Call your representatives and ask for action on AI
          risks.
        </p>
        <Button
          as="a"
          href={HREF}
          target="_blank"
          rel="noopener noreferrer"
          size="small"
          icon="/images/icons/arrow-up-right.svg"
          className="drop-shadow-light"
          onClick={() => {
            if (!demo) trackCallBanner('click', CALL_BANNER_URL)
          }}
        >
          callcongress.ai
        </Button>
      </div>
      <div className={styles.close}>
        {/* An X plainly means close, so no tooltip (Melissa, 23 November
            2026). */}
        <Button
          variant="clear"
          size="xs"
          icon="/images/icons/x.svg"
          iconPosition="only"
          aria-label="Close"
          tooltip={false}
          onClick={close}
        />
      </div>
    </aside>
  )
}
