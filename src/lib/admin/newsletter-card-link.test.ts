import { describe, expect, it } from 'vitest'
import { cardGroups, setCardLinkRaw } from './newsletter'
import { counterRef, linkListFile, withTagsOf } from './newsletter-card-link'
import { matchesListId, parseLinkList } from '@/lib/newsletter-clicks'
import siteCardEdit from './__fixtures__/newsletter-site-card-edit.json'

/* A card's link, changed on /admin/newsletter (9 Dec 2026). */

const FUNDING = siteCardEdit.funding.input
const CORRIGIBILITY = 'recMjI8b5pKstyGHP'
const OLD =
  'https://corrigibilityresearch.org/?utm_source=aisafety.com&utm_medium=email&utm_campaign=funding-newsletter'

/** The fixture with its card links pointed at the click counter, as every
 *  email since 28 Sept 2026 has them. */
const COUNTER = 'https://aisafety.com/api/nl/01b71a55eda20580/3'
const COUNTED = FUNDING.split(`href="${OLD.replace(/&/g, '&amp;')}"`)
  .join(`href="${COUNTER}"`)
  .replace(/<!--aisafety-cards:([A-Za-z0-9+/=]+)-->/, (_, b64: string) => {
    const manifest = JSON.parse(
      Buffer.from(b64, 'base64').toString('utf8')
    ) as { text: Array<{ t: string }> }
    for (const seg of manifest.text) seg.t = seg.t.split(OLD).join(COUNTER)
    return `<!--aisafety-cards:${Buffer.from(JSON.stringify(manifest), 'utf8').toString('base64')}-->`
  })

describe('counterRef', () => {
  it('reads the list and entry of a click-counter link', () => {
    expect(
      counterRef('https://aisafety.com/api/nl/01b71a55eda20580/3')
    ).toEqual({
      base: 'https://aisafety.com/api/nl/',
      list: '01b71a55eda20580',
      n: 3,
    })
    expect(
      counterRef('https://www.aisafety.com/api/nl/01b71a55eda20580/12')?.n
    ).toBe(12)
  })

  it('is null for a link straight to its destination, or a mangled one', () => {
    expect(counterRef(OLD)).toBeNull()
    expect(counterRef('https://aisafety.com/api/nl/notalist/3')).toBeNull()
    expect(
      counterRef('https://evil.example/api/nl/01b71a55eda20580/3')
    ).toBeNull()
  })
})

describe('withTagsOf', () => {
  it('gives the new address the old one’s tracking tags', () => {
    expect(withTagsOf('https://corrigibilityresearch.org/fund/', OLD)).toBe(
      'https://corrigibilityresearch.org/fund/?utm_source=aisafety.com&utm_medium=email&utm_campaign=funding-newsletter'
    )
  })

  it('keeps the new address’s own query and fragment', () => {
    expect(withTagsOf('https://example.org/apply?track=b#form', OLD)).toBe(
      'https://example.org/apply?track=b&utm_source=aisafety.com&utm_medium=email&utm_campaign=funding-newsletter#form'
    )
  })

  it('adds nothing when the old link had no tags', () => {
    expect(withTagsOf('https://example.org/', 'https://old.example/')).toBe(
      'https://example.org/'
    )
  })
})

describe('linkListFile', () => {
  it('is a list the click counter accepts, named by its own bytes', () => {
    const file = linkListFile('Funding · Issue #29, 2026', {
      u: 'https://corrigibilityresearch.org/fund/?utm_source=aisafety.com',
      k: CORRIGIBILITY,
      t: 'Corrigibility Research Fund',
    })
    expect(file.path).toBe(`newsletter/links/${file.id}.json`)
    expect(matchesListId(file.id, new TextEncoder().encode(file.body))).toBe(
      true
    )
    expect(parseLinkList(JSON.parse(file.body))).toEqual({
      c: 'Funding · Issue #29, 2026',
      links: [
        {
          u: 'https://corrigibilityresearch.org/fund/?utm_source=aisafety.com',
          k: CORRIGIBILITY,
          t: 'Corrigibility Research Fund',
        },
      ],
    })
  })
})

describe('setCardLinkRaw', () => {
  const NEW = 'https://aisafety.com/api/nl/0123456789abcdef/0'

  it('swaps the card’s link in both its anchors and its plain text', () => {
    const before = cardGroups(COUNTED)
    expect(
      before?.flatMap(g => g.cards).find(c => c.key === CORRIGIBILITY)?.link
    ).toBe('https://aisafety.com/api/nl/01b71a55eda20580/3')
    const { html, text } = setCardLinkRaw(COUNTED, 'g0', CORRIGIBILITY, NEW)
    expect(html.split(`href="${NEW}"`).length - 1).toBe(2)
    expect(html).not.toContain('01b71a55eda20580/3')
    expect(text).toContain(`  ${NEW}\n`)
    expect(text).not.toContain('01b71a55eda20580/3')
    const card = cardGroups(html)
      ?.flatMap(g => g.cards)
      .find(c => c.key === CORRIGIBILITY)
    expect(card?.link).toBe(NEW)
    // Nothing else on the card changed.
    expect(card?.fields.map(f => f.value)).toEqual(
      before
        ?.flatMap(g => g.cards)
        .find(c => c.key === CORRIGIBILITY)
        ?.fields.map(f => f.value)
    )
  })

  it('works on a link straight to its destination, escaping it for HTML', () => {
    const next = 'https://corrigibilityresearch.org/fund/?a=1&b=2'
    const { html, text } = setCardLinkRaw(FUNDING, 'g0', CORRIGIBILITY, next)
    expect(html).toContain(
      'href="https://corrigibilityresearch.org/fund/?a=1&amp;b=2" class="cardlink"'
    )
    expect(text).toContain(`  ${next}\n`)
    expect(text).not.toContain(OLD)
  })

  it('leaves the other cards alone', () => {
    const others = (h: string) =>
      cardGroups(h)
        ?.flatMap(g => g.cards)
        .filter(c => c.key !== CORRIGIBILITY)
        .map(c => c.link)
    expect(
      others(setCardLinkRaw(COUNTED, 'g0', CORRIGIBILITY, NEW).html)
    ).toEqual(others(COUNTED))
  })

  it('refuses an unknown card', () => {
    expect(() =>
      setCardLinkRaw(COUNTED, 'g0', 'recNotInThisEmail', NEW)
    ).toThrow(/unknown card/)
  })
})

describe('cardGroups: which site line each text is', () => {
  it('names the site’s line for every row of a funder’s card', () => {
    const card = cardGroups(FUNDING)
      ?.flatMap(g => g.cards)
      .find(c => c.key === CORRIGIBILITY)
    expect(card?.fields.map(f => [f.label, f.site])).toEqual([
      ['Title', 'title'],
      ['Description', 'desc'],
      ['Accepting applications', 'status'],
      ['Who can apply', 'who'],
      ['Grant size', 'grant'],
    ])
  })

  it('names them on training and event cards too', () => {
    for (const kind of ['training', 'events'] as const) {
      const fields = cardGroups(siteCardEdit[kind].input)?.flatMap(g =>
        g.cards.flatMap(c => c.fields)
      )
      expect(fields?.find(f => f.name === 'title')?.site).toBe('title')
      expect(fields?.find(f => f.name === 'desc')?.site).toBe('desc')
      for (const f of fields ?? [])
        if (f.label === 'Location') expect(f.site).toBe('place')
    }
  })
})
