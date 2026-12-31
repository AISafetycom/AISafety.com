import { describe, expect, it } from 'vitest'
import { inDataCenter, robotProof, SIGN_OF_LIFE, splitRobots } from './robots'
import {
  ALLOWED_EVENT_TYPES,
  withNextMonth,
  type AnalyticsEvent,
} from './events'

const LINUX =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36'
const MAC =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36'
const ANDROID =
  'Mozilla/5.0 (Linux; Android 17; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Mobile Safari/537.36'
const GOOGLE = '34.72.0.1' // Google Cloud, Iowa
const AMAZON = '3.80.0.1' // Amazon EC2, Virginia
const HOME = '203.0.113.7'

describe('inDataCenter', () => {
  it("knows Google's and Amazon's servers", () => {
    expect(inDataCenter(GOOGLE)).toBe(true)
    expect(inDataCenter(AMAZON)).toBe(true)
    expect(inDataCenter(`::ffff:${GOOGLE}`)).toBe(true)
  })

  it('leaves every other address alone, and anything unreadable', () => {
    for (const ip of [HOME, '0.0.0.0', '255.255.255.255', '34.96.10.999'])
      expect(inDataCenter(ip), ip).toBe(false)
    for (const ip of ['', 'unknown', '2600:1900::1', '34.96.10'])
      expect(inDataCenter(ip), ip).toBe(false)
  })
})

describe('robotProof', () => {
  const proof = (userAgent: string | null, ip = HOME, webdriver = false) =>
    robotProof({ userAgent, ip, webdriver })

  it('takes a browser at its word when it says it is automated', () => {
    expect(proof(LINUX.replace('Chrome/', 'HeadlessChrome/'))).toBe('automated')
    expect(proof(MAC, HOME, true)).toBe('automated')
    expect(
      proof(
        'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)'
      )
    ).toBe('automated')
  })

  it('needs both Linux and a data center otherwise', () => {
    expect(proof(LINUX, GOOGLE)).toBe('data_center')
    expect(proof(LINUX, HOME)).toBeUndefined() // a person on Linux at home
    expect(proof(MAC, AMAZON)).toBeUndefined() // a person on a work VPN
    expect(proof(ANDROID, GOOGLE)).toBeUndefined()
  })

  it('is not fooled by a phone called CUBOT, or a missing browser name', () => {
    expect(
      proof('Mozilla/5.0 (Linux; Android 15; CUBOT KINGKONG) Chrome/142.0')
    ).toBeUndefined()
    expect(proof(null, GOOGLE)).toBeUndefined()
  })
})

describe('splitRobots', () => {
  let n = 0
  const ev = (
    type: string,
    vid: string | undefined,
    more: Partial<AnalyticsEvent> = {}
  ): AnalyticsEvent => ({
    type,
    vid,
    page: '/events',
    ts: `2027-01-05T12:00:${String(n++ % 60).padStart(2, '0')}.000Z`,
    ...more,
  })
  const bot = { robot: 'data_center' as const }
  const left = (events: AnalyticsEvent[]) => [...splitRobots(events).robots]

  it('leaves out a proven robot that opened one page and did nothing', () => {
    const { people, robots } = splitRobots([
      ev('page_view', 'robot', bot),
      ev('call_banner', 'robot', { ...bot, source: 'view' }),
      ev('cards_view', 'robot', bot),
      ev('map_unavailable', 'robot', bot),
      ev('page_view', 'person'),
    ])
    expect([...robots]).toEqual(['robot'])
    expect(people.map(e => e.vid)).toEqual(['person'])
  })

  it('counts anyone who did nothing, without proof', () => {
    expect(left([ev('page_view', 'a'), ev('page_view', 'b')])).toEqual([])
  })

  it('counts a visitor with proof after any sign of a person', () => {
    for (const sign of [
      ev(SIGN_OF_LIFE, 'v', bot),
      ev('page_view', 'v', { ...bot, page: '/jobs' }),
      ev('listing_click', 'v', bot),
      ev('chatbot_open', 'v', bot),
      ev('call_banner', 'v', { ...bot, source: 'click' }),
      // From another network, so without the proof.
      ev('page_view', 'v'),
    ]) {
      expect(left([ev('page_view', 'v', bot), sign]), sign.type).toEqual([])
      expect(left([sign, ev('page_view', 'v', bot)]), sign.type).toEqual([])
    }
  })

  it('counts a view with no visitor id, whatever the proof', () => {
    const { people } = splitRobots([ev('page_view', undefined, bot)])
    expect(people).toHaveLength(1)
  })

  it('never passes a sign of life on to the counts', () => {
    const { people } = splitRobots([
      ev('page_view', 'v', bot),
      ev(SIGN_OF_LIFE, 'v', bot),
    ])
    expect(people.map(e => e.type)).toEqual(['page_view'])
  })

  it('takes every event the store accepts as a sign of a person, bar four', () => {
    const quiet = [...ALLOWED_EVENT_TYPES].filter(
      type => left([ev(type, 'v', bot)]).length > 0
    )
    expect(quiet.sort()).toEqual(['cards_view', 'map_unavailable', 'page_view'])
    expect(left([ev('call_banner', 'v', { ...bot, source: 'view' })])).toEqual([
      'v',
    ])
  })
})

describe('withNextMonth', () => {
  const months = ['2026-11', '2026-12', '2027-01', '2027-02']
  const range = (from: string, to: string | null) => ({
    startMs: Date.parse(from),
    endMs: to ? Date.parse(to) - 1 : null,
  })

  it('reads one month past the range, where there is one', () => {
    expect(withNextMonth(months, range('2026-12-01', '2027-01-01'))).toEqual([
      '2026-12',
      '2027-01',
    ])
    expect(withNextMonth(months, range('2027-01-20', null))).toEqual([
      '2027-01',
      '2027-02',
    ])
    expect(withNextMonth(months, range('2020-01-01', '2020-02-01'))).toEqual([])
  })
})
