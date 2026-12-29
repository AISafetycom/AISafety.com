// Is something a visitor is suggesting already on the page? The suggestion
// form (/suggest) asks this of the name and the link as each is typed, and
// names the listing it finds under the box. It's a hint, not a check: a new
// round of a program often keeps the old link, so anything can still be sent.
// Pure: no fetch, no DOM.

import type { SearchEntry } from '@/lib/data/search-index'
import { resourceOf } from '@/lib/listing-pick'
import { parseLink } from '@/lib/parse-link'
import { SUGGEST_PAGES, type SuggestPage } from '@/lib/suggest-listing'
import { withUtm } from '@/lib/utm'

/** A published listing, as the notice shows it. */
export interface ListedAlready {
  /** Its Airtable record id. */
  id: string
  title: string
  /** Its card on the site, or its own site when its page doesn't show it. */
  href: string
}

/** A listing with what it's compared by worked out once. */
interface Comparable extends ListedAlready {
  names: ComparableName[]
  link: ComparableLink | null
}

interface ComparableName {
  /** Every word, in order, with nothing between them. */
  joined: string
  /** The words that tell it apart from others: no "AI Safety", no "2027". */
  telling: string[]
}

interface ComparableLink {
  host: string
  /** The path's parts. */
  path: string[]
  /** What's left of the query once the tracking is gone, in a fixed order. */
  query: string
}

// Words half the listings share, so having them in common says nothing.
const COMMON_WORDS = new Set(
  `a an and at by for from in of on the to with
   ai ais aisafety artificial intelligence agi safety safe alignment aligned
   risk risks existential governance policy technical research researchers
   institute center centre foundation organization initiative project network
   lab labs group groups club society community communities hub team
   university college student students
   program programs programme programmes fellowship fellowships fellow fellows
   bootcamp bootcamps course courses curriculum intro introduction
   introductory fundamentals workshop workshops conference conferences summit
   hackathon hackathons meetup meetups event events seminar webinar talk talks
   reading camp school retreat residency internship mentorship scholars
   scholarship online virtual person hybrid international global
   podcast newsletter blog channel news weekly monthly
   fund funds funding grant grants
   round cohort batch edition session part phase track version series annual
   spring summer autumn fall winter
   january february march april may june july august september october
   november december jan feb mar apr jun jul aug sep sept oct nov dec`.split(
    /\s+/
  )
)

/** "7", "2027", "8.0" as its parts, "3rd", "v2", "iv": which round it is. */
const ROUND_RE = /^(v?\d+(st|nd|rd|th)?|i{1,3}|iv|vi{0,3})$/

function words(text: string): string[] {
  return (
    text
      .normalize('NFKD')
      // Accents, now on their own: "é" as "e".
      .replace(/\p{M}+/gu, '')
      // "Women's" is one word.
      .replace(/['’]/g, '')
      .toLowerCase()
      .match(/[\p{L}\p{N}]+/gu) ?? []
  )
}

function comparableName(text: string): ComparableName | null {
  const all = words(text)
  if (all.length === 0) return null
  return {
    joined: all.join(''),
    telling: all.filter(w => !COMMON_WORDS.has(w) && !ROUND_RE.test(w)),
  }
}

/** A name, and each half of one that comes with its acronym: "ML Alignment
 *  & Theory Scholars (MATS)" is also known by either. */
function comparableNames(text: string): ComparableName[] {
  const parts = [text]
  const acronym = /^(.*?)\(([^()]{2,})\)(.*)$/.exec(text)
  // Not "(Online)" or "(March 2027)", which aren't names.
  if (acronym && comparableName(acronym[2])?.telling.length) {
    parts.push(`${acronym[1]} ${acronym[3]}`, acronym[2])
  }
  return parts.map(comparableName).filter(n => n !== null)
}

/** Whether two words are the same but for a slip of the keyboard: one letter
 *  wrong, missing, extra, or swapped with the next. */
function nearlyEqual(a: string, b: string): boolean {
  if (a === b) return true
  // Short names differ by a letter all the time ("ARC", "ARB").
  if (Math.min(a.length, b.length) < 6) return false
  if (Math.abs(a.length - b.length) > 1) return false
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  const restA = a.slice(i)
  const restB = b.slice(i)
  return (
    restA.slice(1) === restB.slice(1) ||
    restA.slice(1) === restB ||
    restA === restB.slice(1) ||
    (restA[0] === restB[1] &&
      restA[1] === restB[0] &&
      restA.slice(2) === restB.slice(2))
  )
}

const sameWords = (a: string[], b: string[]) =>
  a.length > 0 &&
  a.length === b.length &&
  a.every(word => b.some(other => nearlyEqual(word, other)))

/** How well two names match: 2 the same, 1 nearly (the same but for the round,
 *  the common words or a slip), 0 not. */
function nameScore(a: ComparableName, b: ComparableName): number {
  if (a.joined === b.joined) return 2
  if (nearlyEqual(a.joined, b.joined)) return 1
  return sameWords(a.telling, b.telling) ? 1 : 0
}

// Query settings that only say where a visitor came from.
const TRACKING_RE =
  /^(utm_.*|fbclid|gclid|mc_[ce]id|ref|referrer|source|s|si|igshid|share.*)$/i

/** A web address to compare, or null when it isn't one. "example.org" is taken
 *  as it's meant, with no https:// in front. */
function comparableLink(text: string): ComparableLink | null {
  const url = parseLink(text)
  if (!url) return null
  const query = [...url.searchParams]
    .filter(([key]) => !TRACKING_RE.test(key))
    .map(([key, value]) => `${key}=${value}`)
    .sort()
    .join('&')
  return {
    host: url.hostname.toLowerCase().replace(/^www\./, ''),
    path: url.pathname
      .split('/')
      .filter(Boolean)
      .map(p => p.toLowerCase()),
    query,
  }
}

// Sites where each page belongs to someone else, so being on one says nothing.
const SHARED_HOSTS = new Set([
  'alignmentforum.org',
  'forum.effectivealtruism.org',
  'lesswrong.com',
  'manifund.org',
])

/** How well two links match, more the closer they are: 2 the same page, 1 to 2
 *  a page within the listing's own ("arena.education/apply" and
 *  "arena.education"), 0 to 1 the other way round (an organization's home page,
 *  when a program of theirs is listed), 0 not. */
function linkScore(typed: ComparableLink, listed: ComparableLink): number {
  if (typed.host !== listed.host) return 0
  const [short, long] =
    typed.path.length < listed.path.length ? [typed, listed] : [listed, typed]
  if (!short.path.every((part, i) => long.path[i] === part)) return 0
  if (short.path.length === long.path.length) {
    return typed.query === listed.query ? 2 : 0
  }
  if (short.query || SHARED_HOSTS.has(listed.host)) return 0
  const closeness = (short.path.length + 1) / (long.path.length + 1)
  return short === listed ? 1 + closeness : closeness
}

/** Where to see a listing. The card's anchor is its record id, and only the tab
 *  it's under has it. */
function listingHref(e: SearchEntry, page: SuggestPage): string {
  if (e.filteredOut) return withUtm(e.url, 'Suggest')
  const { path } = SUGGEST_PAGES[page]
  return `${path}${e.view ? `?view=${e.view}` : ''}#${e.id}`
}

/** The listings on one page of the site to compare with, from the site
 *  search's index. */
export function comparableListings(
  index: readonly SearchEntry[],
  page: SuggestPage
): Comparable[] {
  const out: Comparable[] = []
  for (const e of index) {
    if (!e.id || resourceOf(e) !== page) continue
    out.push({
      id: e.id,
      title: e.title.trim(),
      href: listingHref(e, page),
      names: [e.title, ...(e.formerNames ?? [])].flatMap(comparableNames),
      // A listing without a link of its own has its page's path here.
      link: e.url.startsWith('/') ? null : comparableLink(e.url),
    })
  }
  return out
}

/** The best match, the first of equals. */
function best(
  listings: readonly Comparable[],
  score: (l: Comparable) => number
): ListedAlready | null {
  let found: Comparable | null = null
  let top = 0
  for (const l of listings) {
    const s = score(l)
    if (s > top) {
      top = s
      found = l
    }
  }
  return found && { id: found.id, title: found.title, href: found.href }
}

/** The listing with this name, or nearly this name. */
export function matchName(
  listings: readonly Comparable[],
  name: string
): ListedAlready | null {
  const typed = comparableNames(name)
  return best(listings, l =>
    Math.max(0, ...typed.flatMap(a => l.names.map(b => nameScore(a, b))))
  )
}

/** The listing with this link, or whose own page is under it or over it. */
export function matchLink(
  listings: readonly Comparable[],
  link: string
): ListedAlready | null {
  const typed = comparableLink(link)
  if (!typed) return null
  return best(listings, l => (l.link ? linkScore(typed, l.link) : 0))
}

/** The listing the name looks like and the one the link does, for the notice
 *  under each box. When both are the same listing, only the name's. */
export function alreadyListed(
  listings: readonly Comparable[],
  typed: { name: string; link: string }
): { name: ListedAlready | null; link: ListedAlready | null } {
  const name = matchName(listings, typed.name)
  const link = matchLink(listings, typed.link)
  return { name, link: link?.id === name?.id ? null : link }
}
