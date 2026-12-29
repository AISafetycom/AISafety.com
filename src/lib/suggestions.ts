// Which suggestions a text box shows for what's typed in it (<TextField
// suggestions>). Pure, so it can be tested without a browser.

import { foldForSearch } from './search'

export interface Suggestion {
  /** What picking it puts in the box. */
  value: string
  /** A second, quieter line under it, e.g. the page a listing is on. */
  detail?: string
  /** A listing's logo before it (<ListingLogo>): its image, or null for
   *  its initials. Left out, the row has none. */
  logo?: string | null
  /** A 16px shape in /images/icons/ before it, e.g. the pin by a city. */
  icon?: string
}

const MOST_SHOWN = 8

/** The suggestions that contain what's typed, ignoring case, accents, dots
 *  (as the site search does) and commas: those that start with it first, then those with a
 *  word that does, then the rest, each group in the list's own order. The
 *  first 8, and nothing for an empty box, unless `showAll`. */
export function matchSuggestions(
  suggestions: readonly Suggestion[],
  typed: string,
  showAll = false
): Suggestion[] {
  const q = foldForSearch(typed).replaceAll(',', '').trim()
  if (!q) return showAll ? [...suggestions] : []
  const starts: Suggestion[] = []
  const wordStarts: Suggestion[] = []
  const contains: Suggestion[] = []
  for (const s of suggestions) {
    const v = foldForSearch(s.value).replaceAll(',', '')
    const at = v.indexOf(q)
    if (at < 0) continue
    if (at === 0) starts.push(s)
    else if (/[\s(:/-]/.test(v[at - 1])) wordStarts.push(s)
    else contains.push(s)
  }
  const matches = [...starts, ...wordStarts, ...contains]
  return showAll ? matches : matches.slice(0, MOST_SHOWN)
}
