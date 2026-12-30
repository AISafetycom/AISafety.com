/*
  A card's link, changed on /admin/newsletter (Rob, 9 December 2026: "Make
  the url editable in the newsletter editor", and to make such fixes here
  without a change to the pipeline on the owner's machine).

  Every card link in an email points at the click counter,
  https://aisafety.com/api/nl/<list>/<n>, and the list (newsletter/links/
  <list>.json on the Blob store) never changes once written: it is named by
  its own content, and every email already sent depends on it. So a new link
  gets a list of its own, one entry long, written the same way the pipeline
  writes its lists (~/Newsletter/render.py track_links: `{ v: 1, c, links:
  [{ u, k, t }] }`, named by the first 16 hex characters of the SHA-256 of
  those bytes) with the old entry's campaign name, card key and label. Its
  clicks then count toward the same issue, under the new address
  (newsletter-clicks.ts counts per campaign name and destination), and
  nothing already written is touched. The new address carries the tracking
  tags the old one had, so the destination's analytics still sees the
  newsletter.

  A link added to the intro (30 Dec 2026) gets a list of its own the same
  way (newTextHref below), and a rebuild keeps it with the edited intro.

  The pipeline knows nothing of a card's: a rebuild draws each card's link from
  the listing again. So the editor offers "Use this link on the site too"
  beside it (newsletter-listing.ts), after which a rebuild draws the new
  link anyway.
*/

import { createHash } from 'node:crypto'
import { put } from '@vercel/blob'
import { cleanLink } from '@/lib/admin/newsletter-site-rows'
import {
  LINKS_BASE,
  LIST_ID_RE,
  loadLinkList,
  type NewsletterLink,
} from '@/lib/newsletter-clicks'

/** A link change the page can't make; `detail` is written for the page. */
export class LinkError extends Error {
  readonly detail: string
  constructor(detail: string) {
    super(detail)
    this.detail = detail
  }
}

const COUNTER_RE =
  /^(https:\/\/(?:www\.)?aisafety\.com\/api\/nl\/)([0-9a-f]{16})\/(\d+)$/

/** Pure: the list and entry a click-counter link names, or null when the
 *  link goes straight to its destination (an email built before 28 Sept
 *  2026). */
export function counterRef(
  href: string
): { base: string; list: string; n: number } | null {
  const m = COUNTER_RE.exec(href)
  if (!m || !LIST_ID_RE.test(m[2])) return null
  return { base: m[1], list: m[2], n: Number(m[3]) }
}

/** Pure: `clean` with the tracking tags `old` carries (`utm_…`), in their
 *  order: the newsletter's own (`utm_source=aisafety.com`, `utm_medium=
 *  email`, `utm_campaign=funding-newsletter`) on a listing's link. */
export function withTagsOf(clean: string, old: string): string {
  let tags: [string, string][] = []
  try {
    tags = [...new URL(old).searchParams.entries()].filter(([k]) =>
      k.toLowerCase().startsWith('utm_')
    )
  } catch {
    return clean
  }
  if (tags.length === 0) return clean
  const url = new URL(clean)
  for (const [k, v] of tags) url.searchParams.set(k, v)
  return url.href
}

/** Pure: a one-link list as the pipeline writes it, and the name its bytes
 *  give it. */
export function linkListFile(
  campaign: string,
  link: Pick<NewsletterLink, 'u' | 'k' | 't'>
): { id: string; path: string; body: string } {
  const body = JSON.stringify({
    v: 1,
    c: campaign,
    links: [{ u: link.u, k: link.k, t: link.t }],
  })
  const id = createHash('sha256')
    .update(body, 'utf8')
    .digest('hex')
    .slice(0, 16)
  return { id, path: `newsletter/links/${id}.json`, body }
}

/** Where a card link sends the reader now: its list's entry for a counter
 *  link, else the link itself. Throws LinkError when the list can't be
 *  read. */
export async function linkTarget(href: string): Promise<{
  /** The address, tracking tags included. */
  url: string
  /** The list entry behind a counter link; null for a direct link. */
  entry: { campaign: string; k: string; t: string } | null
}> {
  const ref = counterRef(href)
  if (!ref) return { url: href, entry: null }
  const list = await loadLinkList(ref.list)
  const link = list?.links[ref.n]
  if (!list || !link || link.fallback)
    throw new LinkError(
      'the click counter’s list for this link couldn’t be read; try again in a minute'
    )
  return { url: link.u, entry: { campaign: list.c, k: link.k, t: link.t } }
}

/** Store a one-link list where the click counter reads it. Throws
 *  LinkError when it can't be: the card then keeps its old link. */
async function keepLinkList(file: {
  id: string
  path: string
  body: string
}): Promise<void> {
  if (!process.env.BLOB_READ_WRITE_TOKEN)
    throw new LinkError(
      'the new link couldn’t be saved for the click counter (BLOB_READ_WRITE_TOKEN isn’t set here)'
    )
  let url: string
  try {
    ;({ url } = await put(file.path, file.body, {
      access: 'public',
      addRandomSuffix: false,
      allowOverwrite: false,
      contentType: 'application/json; charset=utf-8',
    }))
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    // The same link given to the same card before: the name is the
    // content, so the list there is this one.
    if (/already exists/i.test(msg)) return
    console.error(`[newsletter] keeping ${file.path} failed: ${msg}`)
    throw new LinkError(
      'the new link couldn’t be saved for the click counter; try again in a minute'
    )
  }
  if (url !== `${LINKS_BASE}${file.id}.json`) {
    console.error(
      `[newsletter] ${file.path} landed at ${url}, not ${LINKS_BASE}`
    )
    throw new LinkError(
      'the new link was saved somewhere the click counter doesn’t read'
    )
  }
}

/** The href a card gets for the address `typed`, in place of `oldHref`: a
 *  new counter link (its list stored first) for a counted link, else the
 *  address itself. Both carry the old link's tracking tags. */
export async function newCardHref(
  oldHref: string,
  typed: string
): Promise<string> {
  const clean = cleanLink(typed)
  if (!clean) throw new LinkError('that isn’t a web address')
  const target = await linkTarget(oldHref)
  const url = withTagsOf(clean, target.url)
  const ref = counterRef(oldHref)
  if (!ref || !target.entry) return url
  const file = linkListFile(target.entry.campaign, {
    u: url,
    k: target.entry.k,
    t: target.entry.t,
  })
  await keepLinkList(file)
  return `${ref.base}${file.id}/0`
}

/** Whether an address is a page of the site. */
const onSite = (url: string) =>
  /^https?:\/\/(?:[a-z0-9-]+\.)*aisafety\.com(?=[:/?#]|$)/i.test(url)

/** The href a link added to the email's text gets (the intro, 30 Dec 2026):
 *  a counter link of its own when the email's links are counted, under the
 *  issue's campaign name with `label` as its words, else the address
 *  itself. It carries the tracking tags of the email's other links of its
 *  kind (to the site, or elsewhere). An email address stays as it is. */
export async function newTextHref(
  html: string,
  address: string,
  label: string
): Promise<string> {
  if (address.startsWith('mailto:')) return address
  const hrefs = [...html.matchAll(/<a\b[^>]*?\shref="([^"]*)"/gi)].map(m =>
    m[1].replace(/&amp;/g, '&')
  )
  const refs = hrefs.flatMap(h => counterRef(h) ?? [])
  const lists = await Promise.all(
    [...new Set(refs.map(r => r.list))].map(id => loadLinkList(id))
  )
  const list = lists.find(l => l !== null)
  if (refs.length > 0 && !list)
    throw new LinkError(
      'the click counter’s list for this email couldn’t be read; try again in a minute'
    )
  const others = list
    ? lists.flatMap(l => l?.links.map(link => link.u) ?? [])
    : hrefs
  // Substack links go untagged, as in the pipeline (sitecards.py tag_url).
  const alike = /^https?:\/\/(?:[^/?#]+\.)?substack\.com(?=[:/?#]|$)/i.test(
    address
  )
    ? undefined
    : others.find(u => onSite(u) === onSite(address) && /[?&]utm_/i.test(u))
  const url = alike ? withTagsOf(address, alike) : address
  if (!list) return url
  const file = linkListFile(list.c, {
    u: url,
    k: 'page',
    t: label.slice(0, 200),
  })
  await keepLinkList(file)
  return `${refs[0].base}${file.id}/0`
}
