import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getSchema } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import introEdit from './__fixtures__/newsletter-intro-edit.json'
import { blobFiles } from './__fixtures__/fake-ac'
import { editIntro, introOf } from './newsletter'
import {
  cleanIntro,
  docToIntro,
  introLink,
  introText,
  introToDoc,
  sameIntro,
  type Intro,
} from './newsletter-intro'
import { parseLinkList } from '@/lib/newsletter-clicks'

vi.mock('@vercel/blob', async () => ({
  put: (await import('./__fixtures__/fake-ac')).fakeBlobPut,
}))
vi.mock('@/lib/newsletter-clicks', async importOriginal => {
  const real = await importOriginal<typeof import('@/lib/newsletter-clicks')>()
  return {
    ...real,
    loadLinkList: async (id: string) => {
      const body = blobFiles.get(id)
      return body ? real.parseLinkList(JSON.parse(body)) : null
    },
  }
})

const SITE = 'https://aisafety.com/funding'
const TAGS = 'utm_source=aisafety.com&utm_medium=email'
const LIST = 'a'.repeat(16)
const COUNTER = 'https://aisafety.com/api/nl'
const [funding, updates] = introEdit.emails
/** The funding email with its intro's first link counted. */
const counted = funding.input.replace(
  `${SITE}?utm_source=funding-newsletter&amp;utm_medium=email`,
  `${COUNTER}/${LIST}/0`
)

beforeEach(() => {
  vi.stubEnv('BLOB_READ_WRITE_TOKEN', 'fake-blob-token')
  blobFiles.clear()
  blobFiles.set(
    LIST,
    JSON.stringify({
      v: 1,
      c: 'Funding · Issue #32, 2026',
      links: [
        { u: `${SITE}?utm_source=funding-newsletter`, k: 'page', t: 'x' },
        { u: `https://funder.org/?${TAGS}`, k: 'rec1', t: 'Funder' },
      ],
    })
  )
})

describe('the intro’s box', () => {
  it('reads what is typed as an address', () => {
    expect(introLink(' aisafety.com/map ')).toBe('https://aisafety.com/map')
    expect(introLink(`https://x.org/a?b=1&${TAGS}#c`)).toBe(
      'https://x.org/a?b=1#c'
    )
    expect(introLink('hi@aisafety.com')).toBe('mailto:hi@aisafety.com')
    expect(introLink('mailto:hi@aisafety.com')).toBe('mailto:hi@aisafety.com')
    for (const bad of ['', 'the map', 'javascript:alert(1)', 'map'])
      expect(introLink(bad)).toBeNull()
  })

  it('cleans spaces, joins like runs, and leaves empty paragraphs out', () => {
    expect(
      cleanIntro([
        [
          { text: ' See ' },
          { text: ' the  map ', href: 'https://x.org/' },
          { text: ' and ' },
          { text: 'more. ' },
        ],
        [{ text: ' ' }],
        [],
        [
          { text: 'Bye', strong: true },
          { text: ' ', em: false },
        ],
      ])
    ).toEqual([
      [
        { text: 'See ' },
        { text: 'the map', href: 'https://x.org/' },
        { text: ' and more.' },
      ],
      [{ text: 'Bye', strong: true }],
    ])
  })

  it('survives the editor and back', () => {
    const intro: Intro = [
      [
        { text: 'See ' },
        { text: 'the ', href: 'https://x.org/' },
        { text: 'map', href: 'https://x.org/', strong: true, em: true },
        { text: '.' },
      ],
      [{ text: 'Bye.' }],
    ]
    const node = getSchema([StarterKit]).nodeFromJSON(introToDoc(intro))
    node.check()
    expect(docToIntro(node.toJSON())).toEqual(intro)
    expect(docToIntro(introToDoc([]) as never)).toEqual([[]])
    expect(introText(intro)).toBe('See the map.\n\nBye.')
    expect(sameIntro(intro, [...intro, []])).toBe(true)
    expect(sameIntro(intro, [intro[0]])).toBe(false)
  })
})

describe('editIntro', () => {
  it('shows where each link goes, without tracking tags', async () => {
    const intro = await introOf(counted)
    expect(intro?.original).toBeNull()
    expect(intro?.value[0][1]).toEqual({
      text: 'AISafety.com/funding',
      href: SITE,
    })
    expect(intro?.value[1]).toContainEqual({ text: 'R&D grants', strong: true })
    expect(await introOf('<p>x</p>')).toBeNull()
  })

  it('keeps a link it has, and adds a counted one with the email’s tags', async () => {
    const next: Intro = [
      [
        { text: 'New at ' },
        { text: 'our page', href: SITE },
        { text: ' & at ' },
        { text: 'their ', href: 'x.org/a?b="1"' },
        { text: 'site', href: 'x.org/a?b="1"', strong: true },
        { text: ', or ' },
        { text: 'write', href: 'hi@aisafety.com' },
      ],
    ]
    const { html, text } = await editIntro(counted, next, '')
    const made = [...blobFiles.keys()].filter(id => id !== LIST)
    expect(made).toHaveLength(1)
    expect(parseLinkList(JSON.parse(blobFiles.get(made[0])!))).toEqual({
      c: 'Funding · Issue #32, 2026',
      links: [
        { u: `https://x.org/a?b=%221%22&${TAGS}`, k: 'page', t: 'their site' },
      ],
    })
    expect(html).toMatch(
      new RegExp(
        `New at <a [^>]*href="${COUNTER}/${LIST}/0"[^>]*>our page</a> &amp; at ` +
          `<a style="color:#a6dad9;[^"]*" href="${COUNTER}/${made[0]}/0">their <strong>site</strong></a>, ` +
          `or <a style="[^"]*" href="mailto:hi@aisafety.com">write</a></p>`
      )
    )
    expect(text).toContain('New at our page & at their site, or write')
    const saved = await introOf(html)
    expect(saved?.original).toEqual((await introOf(counted))?.value)
    expect(saved?.value[0][3]).toEqual({
      text: 'their ',
      href: 'https://x.org/a?b=%221%22',
    })
    // Sent again with new words around it: no new list, the same link.
    const more = await editIntro(
      html,
      [[{ text: 'Hi. ' }, ...saved!.value[0]]],
      ''
    )
    expect(more.html).toContain(`${COUNTER}/${made[0]}/0`)
    expect(blobFiles.size).toBe(2)
    // As built: the same paragraphs, byte for byte.
    const back = await editIntro(more.html, saved!.original!, '')
    expect((await introOf(back.html))?.original).toBeNull()
    expect(back.html.replace(/<!--aisafety-(intro|cards):[^>]*-->/g, '')).toBe(
      counted.replace(/<!--aisafety-(intro|cards):[^>]*-->/g, '')
    )
  })

  it('takes a link’s address change and removal', async () => {
    const { value } = (await introOf(counted))!
    const [before, link, after] = value[0]
    const moved = await editIntro(
      counted,
      [[before, { ...link, href: 'https://www.aisafety.com/map' }, after]],
      ''
    )
    const list = [...blobFiles.values()].pop()!
    // To the site: tagged like the email's own links there.
    expect(JSON.parse(list).links[0].u).toBe(
      'https://www.aisafety.com/map?utm_source=funding-newsletter'
    )
    const saved = (await introOf(moved.html))!
    expect(saved.value[0][1].href).toBe('https://www.aisafety.com/map')
    const plain = await editIntro(moved.html, [[{ text: 'No links.' }]], '')
    expect((await introOf(plain.html))?.value).toEqual([
      [{ text: 'No links.' }],
    ])
  })

  it('links straight there in an email whose links aren’t counted', async () => {
    const { html, text } = await editIntro(
      updates.input,
      [
        [
          { text: 'See ' },
          { text: 'this', href: 'https://a.substack.com/p/b' },
        ],
      ],
      updates.text!
    )
    expect(html).toMatch(
      /See <a [^>]*href="https:\/\/a\.substack\.com\/p\/b">this<\/a><\/p>/
    )
    expect(text).toContain('\n\nSee this\n\n== NEW FEATURES ==')
    expect(blobFiles.size).toBe(1)
  })

  it('refuses what isn’t an address, an empty intro, and an unread list', async () => {
    const link = (href: string): Intro => [[{ text: 'x', href }]]
    await expect(editIntro(counted, link('the map'), '')).rejects.toThrow(
      /isn’t a web address/
    )
    await expect(editIntro(counted, [[{ text: ' ' }]], '')).rejects.toThrow(
      /empty/
    )
    blobFiles.clear()
    await expect(editIntro(counted, link('x.org'), '')).rejects.toThrow(
      /couldn’t be read/
    )
  })
})
