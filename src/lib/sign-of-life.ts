// Tells the visitor counts that a person is there, for the few browsers that
// could be taken for a robot.
//
// The counts leave out a visitor only with proof that it's a robot AND no sign
// of a person (src/lib/analytics/robots.ts). A browser that could meet the
// first half (one driven by a program, or on Linux) sends an event when someone
// moves the mouse, touches, scrolls or types. Every other browser is counted
// whatever happens, so it sends nothing.

// `scroll` as well as `wheel` and `keydown`: a keyboard extension can keep the
// keys it scrolls with to itself. A robot that scrolls counts as a person too,
// which is the side to err on.
const SIGNS = [
  'pointermove',
  'pointerdown',
  'touchstart',
  'wheel',
  'scroll',
  'keydown',
  'click',
] as const

// One lost event would lose the person, so later signs send it again.
const MAX_SENDS = 3
const RESEND_AFTER_MS = 5_000

/** Whether the server could ever take this browser for a robot. Wider than
 *  robotProof on purpose, which also needs the visitor's address. */
export function couldLookLikeRobot(
  nav: Pick<Navigator, 'userAgent' | 'webdriver'>
): boolean {
  return (
    nav.webdriver ||
    /HeadlessChrome|compatible;/i.test(nav.userAgent) ||
    (/Linux/.test(nav.userAgent) && !/Android/.test(nav.userAgent))
  )
}

/** Calls `send` at the first sign of a person after a page load, and at up to
 *  two later ones. Returns the way to stop. */
export function watchForSignOfLife(
  send: () => void,
  nav: Pick<Navigator, 'userAgent' | 'webdriver'> = navigator,
  target: Pick<Window, 'addEventListener' | 'removeEventListener'> = window
): () => void {
  if (!couldLookLikeRobot(nav)) return () => {}
  const options = { capture: true, passive: true }
  let sends = 0
  let lastSent = -Infinity
  const stop = () =>
    SIGNS.forEach(s => target.removeEventListener(s, onSign, options))
  const onSign = (e: Event) => {
    // A script on the page can make up an event, but not this flag.
    if (!e.isTrusted || e.timeStamp - lastSent < RESEND_AFTER_MS) return
    lastSent = e.timeStamp
    if (++sends === MAX_SENDS) stop()
    send()
  }
  SIGNS.forEach(s => target.addEventListener(s, onSign, options))
  return stop
}
