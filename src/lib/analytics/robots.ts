// Leaving robots out of the visitor counts, without ever leaving out a person.
//
// In December 2026 about 3 in 10 "visitors" were robots: link checkers and
// crawlers that load one page in a real browser and go. Most can't be told
// from a person who opens a page and leaves, and the owner would rather count
// a robot than miss a person (the figures go into funding applications). So a
// visitor is left out only when BOTH hold:
//   1. there's proof: the browser says it's automated, or it's a Linux
//      computer in a Google or Amazon data center (robotProof); and
//   2. they opened one page and did nothing at all there: no click, mouse
//      movement, touch, scrolling or key press (splitRobots).
// Anyone else counts. In a test on 13–29 December 2026 this left out about
// 1,100 of 16,251 visitors; of those that could be checked, 1 in 200 had moved
// a mouse, and rule 2 counts them as people.
//
// Every event is still stored. The proof is worked out as an event arrives
// (/api/track) and stored as one word, never the address or the browser's
// name, so it exists only for visits since this went live.

import ranges from './data-center-ranges.json'
import type { AnalyticsEvent } from './events'

export type RobotProof = 'automated' | 'data_center'

/** Sent by a browser that could be taken for a robot (see
 *  src/lib/sign-of-life.ts) when someone moves the mouse, touches, scrolls or
 *  types. Read here and nowhere else: splitRobots takes it out. */
export const SIGN_OF_LIFE = 'sign_of_life'

/** An IPv4 address as a number, or null for anything else. */
function ipv4(ip: string): number | null {
  const m = /^(?:::ffff:)?(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/i.exec(ip)
  if (!m) return null
  const parts = m.slice(1).map(Number)
  if (parts.some(n => n > 255)) return null
  return parts.reduce((n, part) => n * 256 + part, 0)
}

/** Whether an address belongs to one of Google Cloud's or Amazon's rented
 *  servers (scripts/update-data-center-ranges.mjs). */
export function inDataCenter(ip: string): boolean {
  const n = ipv4(ip)
  if (n == null) return false
  let lo = 0
  let hi = ranges.length - 1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    const [start, end] = ranges[mid]
    if (n < start) hi = mid - 1
    else if (n > end) lo = mid + 1
    else return true
  }
  return false
}

/** Proof that a browser is a robot, or undefined when there is none. */
export function robotProof({
  userAgent,
  webdriver,
  ip,
}: {
  userAgent: string | null
  /** The browser's own navigator.webdriver: a program is driving it. */
  webdriver: boolean
  ip: string
}): RobotProof | undefined {
  const ua = userAgent ?? ''
  // "(compatible; Googlebot/2.1; …)" is how a crawler names itself. A bare
  // "bot" isn't enough: CUBOT is a make of phone.
  if (webdriver || /HeadlessChrome|compatible;[^)]*bot\b/i.test(ua))
    return 'automated'
  if (/Linux/.test(ua) && !/Android/.test(ua) && inDataCenter(ip))
    return 'data_center'
  return undefined
}

/** Whether an event is sent by the page itself, with nobody doing anything. */
function sentByItself(e: AnalyticsEvent): boolean {
  return (
    e.type === 'page_view' ||
    // A tall window shows the cards without any scrolling.
    e.type === 'cards_view' ||
    e.type === 'map_unavailable' ||
    (e.type === 'call_banner' && e.source === 'view')
  )
}

/** Splits events into the ones that count and the visitors left out as proven
 *  robots. Signs of life have done their job by then and are taken out too.
 *  Give it every event at hand, not only a range's, and the month after the
 *  range too (withNextMonth in events.ts): a visitor with a second page or any
 *  action anywhere in them is counted. */
export function splitRobots(events: AnalyticsEvent[]): {
  people: AnalyticsEvent[]
  robots: Set<string>
} {
  const robots = new Set<string>()
  for (const e of events) if (e.robot && e.vid) robots.add(e.vid)
  if (robots.size > 0) {
    const seenOnce = new Set<string>()
    for (const e of events) {
      if (!e.vid || !robots.has(e.vid)) continue
      if (!sentByItself(e)) robots.delete(e.vid)
      else if (e.type === 'page_view') {
        if (seenOnce.has(e.vid)) robots.delete(e.vid)
        else seenOnce.add(e.vid)
      }
    }
  }
  return {
    people: events.filter(
      e => e.type !== SIGN_OF_LIFE && !(e.vid && robots.has(e.vid))
    ),
    robots,
  }
}
