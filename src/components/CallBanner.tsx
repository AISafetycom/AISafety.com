'use client'

import { useEffect, useRef, useSyncExternalStore } from 'react'
import Button from './Button'
import { trackCallBanner } from '@/lib/analytics'
import { withUtm } from '@/lib/utm'
import {
  CALL_BANNER_URL,
  CLOSED_KEY,
  SHOW_ATTRIBUTE,
  callBannerHeightScript,
} from '@/lib/call-banner'
import styles from './CallBanner.module.css'

/** sessionStorage: the view was already counted this session. */
const SEEN_KEY = 'aisafety_call_banner_seen'

const HREF = withUtm(CALL_BANNER_URL, 'call-banner')

// localStorage and sessionStorage throw in some private modes and when site
// data is blocked. Then the banner simply doesn't remember: a visitor who
// closed it sees it again on their next page, and a view may be counted
// more than once.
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

// Whether <html> carries the early script's mark, followed as it changes
// (closing the bar removes it). On the server, and while the page hydrates,
// it reads false: the CSS has already shown or hidden the bar by then, so
// this only drives counting the view and measuring the bar.
function subscribeToMark(onChange: () => void) {
  const observer = new MutationObserver(onChange)
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: [SHOW_ATTRIBUTE],
  })
  return () => observer.disconnect()
}
const markedNow = () => document.documentElement.hasAttribute(SHOW_ATTRIBUTE)
const markedOnServer = () => false

// True only while the server renders the page and the browser hydrates it,
// false ever after: the measuring script below belongs in the page's HTML,
// where it runs as the page loads. React never runs a script it adds itself,
// so it is left out of later renders.
const subscribeNever = () => () => {}
const inServerHtml = () => true
const notInServerHtml = () => false

/**
 * A bar above the menu asking visitors in the USA to call their
 * representatives, linking to callcongress.ai (a Lightcone Infrastructure
 * project). A trial until CALL_BANNER_ENDS (src/lib/call-banner.ts).
 *
 * Every page's HTML holds the bar, hidden. A script that runs before the page
 * is first drawn (bootCallBanner in src/lib/call-banner.ts) marks <html> for
 * a visitor in the USA, and the CSS shows the bar from the first frame, so
 * nothing below it moves when it appears. Closing it hides it for good in
 * that browser.
 *
 * Off the live site (localhost, Vercel previews) `?banner-country=US` (or
 * any other code) sets the country, so it can be checked from anywhere.
 *
 * `demo` (the /design-system page only) shows the bar as it looks, always,
 * without counting anything or moving the menu.
 */
export default function CallBanner({ demo = false }: { demo?: boolean }) {
  const marked = useSyncExternalStore(
    subscribeToMark,
    markedNow,
    markedOnServer
  )
  const show = demo || marked
  const fromServer = useSyncExternalStore(
    subscribeNever,
    notInServerHtml,
    inServerHtml
  )
  const ref = useRef<HTMLElement>(null)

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

  const close = () => {
    if (demo) return
    writeStorage(local, CLOSED_KEY, new Date().toISOString())
    trackCallBanner('close')
    document.documentElement.removeAttribute(SHOW_ATTRIBUTE)
  }

  return (
    <aside
      ref={ref}
      // The menu measures the bar by this id (Navigation.tsx); the demo
      // copy sits mid-page, so it has none.
      id={demo ? undefined : 'call-banner'}
      aria-label="Contact your representatives"
      className={`${demo ? '' : `hidden ${styles.gated} `}padding-top-8px padding-bottom-8px padding-left-8px padding-right-8px`}
    >
      <div
        className={`${styles.bar} bg-teal-850 drop-shadow-dark padding-top-12px padding-bottom-12px padding-left-56px padding-right-56px`}
      >
        <div className="flex items-center justify-center gap-16px flex-col-mobile">
          <p className={`${styles.message} paragraph-small`}>
            Live in the USA? Contact your representatives and ask for action on
            AI risks.
          </p>
          <Button
            as="a"
            href={HREF}
            target="_blank"
            rel="noopener noreferrer"
            size="small"
            icon="/images/icons/arrow-up-right.svg"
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
            icon="/images/icons/x-large.svg"
            iconPosition="only"
            aria-label="Close"
            tooltip={false}
            onClick={close}
          />
        </div>
      </div>
      {!demo && fromServer && (
        <script
          dangerouslySetInnerHTML={{ __html: callBannerHeightScript() }}
        />
      )}
    </aside>
  )
}
