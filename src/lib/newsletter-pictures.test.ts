import { describe, expect, it } from 'vitest'
import nextConfig from '../../next.config'

// Every newsletter sent since January 2027 shows its pictures through this
// rule (render.py SHORT_PICTURES), so it can never go or change.
describe('the newsletters’ short picture addresses', () => {
  it('serves the pictures under newsletter/ in the store, and nothing else', async () => {
    const rules = await nextConfig.rewrites!()
    const list = Array.isArray(rules) ? rules : (rules.afterFiles ?? [])
    const rule = list.find(r => r.source.startsWith('/n/'))!
    expect(rule.destination).toBe(
      'https://vfnmdozpctvdobh7.public.blob.vercel-storage.com/newsletter/:path'
    )
    const path = new RegExp(`^/n/${rule.source.match(/:path(.+)$/)![1]}$`)
    for (const ok of [
      '/n/icons/pin.png',
      '/n/icons/v2/tag.png',
      '/n/logos/t4/attbEUFblgEbn4iKn.png',
      '/n/aisafety-logo-teal-3x.png',
      '/n/glow/abc-1280.jpg',
    ])
      expect(path.test(ok)).toBe(true)
    for (const no of [
      '/n/cards/19c33ab4b874df21.json',
      '/n/web/events/week-41-2026.html',
      '/n/icons/pin.svg',
      '/n/',
    ])
      expect(path.test(no)).toBe(false)
  })
})
