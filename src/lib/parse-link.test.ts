import { describe, expect, it } from 'vitest'
import { parseLink } from '@/lib/parse-link'

describe('parseLink', () => {
  it('puts https:// in front when it was left out', () => {
    expect(parseLink(' example.org/a ')?.href).toBe('https://example.org/a')
    expect(parseLink('http://example.org')?.href).toBe('http://example.org/')
    expect(parseLink('discord.gg/AbC')?.href).toBe('https://discord.gg/AbC')
  })

  it.each([
    '',
    'example',
    'not a link',
    'javascript:alert(1)',
    'mailto:a@b.org',
    'data:text/html,hi',
    'https://user:pass@example.org',
    'ftp://example.org',
    'a@b.org',
  ])('refuses %j', typed => {
    expect(parseLink(typed)).toBeNull()
  })
})
