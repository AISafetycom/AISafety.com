import type { ListingMatch, ListingState } from './queue-listing'
import { HYPHEN_RE } from './queue-search'

// The Queue's search through every listing in Airtable, whatever its state
// (Bryce, 11 Dec 2026: "I want to search our entire site, including
// listings that aren't currently active, to see if we've ever added this
// program"). The Queue holds every suggestion since 9 September 2026,
// declined ones included, but a declined listing is deleted from its table;
// the tables hold everything else, hidden listings from before the Queue
// among them. The page's search reads both: its Earlier group the Queue's
// past decisions, and this the listings.
//
// Airtable narrows each table with a formula, then the words are matched
// here as the rest of the search matches them (queue-search.ts). The
// formula only has to let through everything that might match: a word
// anywhere, case, accents and hyphens aside.

/** The field types whose text a listing search reads. Formulas, lookups
 *  and links stay out: a formula that errors would make the whole formula
 *  fail on that record. */
export const LISTING_TEXT_TYPES = new Set([
  'singleLineText',
  'multilineText',
  'richText',
  'url',
  'email',
  'singleSelect',
  'multipleSelects',
])

/** The most words of a search the formula holds, the longest first: the
 *  rest are matched here, on what it lets through. Keeps the request short. */
export const FORMULA_WORDS_MAX = 3

// Each plain letter with the accented ones it may stand for: a search for
// "zurich" has to let "Zürich" through.
const ACCENTED: Record<string, string> = {
  a: 'aàáâãäåāăą',
  c: 'cçćč',
  e: 'eèéêëēėęě',
  i: 'iìíîïīį',
  n: 'nñńň',
  o: 'oòóôõöøō',
  u: 'uùúûüūůű',
  y: 'yýÿ',
  s: 'sśšş',
  z: 'zźżž',
}

/** One character of a word as Airtable's regular expressions read it,
 *  written without a backslash (a formula's quoted text would need its own
 *  escaping for one): a bracket, a backslash, a caret or a quote becomes
 *  "any character", which only lets more through. */
function charPattern(c: string): string {
  const accented = ACCENTED[c]
  if (accented) return `[${accented}]`
  if (/^[a-z0-9]$/.test(c)) return c
  if (c === ']' || c === '\\' || c === '^' || c === '"') return '.'
  return `[${c}]`
}

/** A folded word (lower case, no accents) as the regular expression the
 *  formula looks for: any case, any of its letters' accents, a hyphen
 *  between any two letters or none. Null for a word with no letters left. */
export function wordPattern(word: string): string | null {
  const chars = [...word.replace(HYPHEN_RE, '')]
  if (!chars.length) return null
  return `(?i)${chars.map(charPattern).join('[-‐‑]?')}`
}

/** The formula that lets through a table's records holding every word (up
 *  to FORMULA_WORDS_MAX, the longest) in one of the given text fields. */
export function listingFormula(fieldIds: string[], words: string[]): string {
  const text = `CONCATENATE(${fieldIds.map(id => `{${id}}`).join(',"  ",')})`
  const patterns = [...words]
    .sort((a, b) => b.length - a.length)
    .map(wordPattern)
    .filter((p): p is string => p !== null)
    .slice(0, FORMULA_WORDS_MAX)
  if (!patterns.length) return 'FALSE()'
  return `AND(${patterns.map(p => `REGEX_MATCH(${text},"${p}")`).join(',')})`
}

const STATE_ORDER: Record<ListingState, number> = {
  published: 0,
  unpublished: 1,
  hidden: 2,
}

/** The order the page lists them in: those with every word in their name
 *  first, then what is on the site, then suggestions nobody published, then
 *  hidden ones; by name within each. */
export function rankListings(matches: ListingMatch[]): ListingMatch[] {
  return [...matches].sort(
    (a, b) =>
      Number(b.inName) - Number(a.inName) ||
      STATE_ORDER[a.state] - STATE_ORDER[b.state] ||
      a.name.localeCompare(b.name)
  )
}
