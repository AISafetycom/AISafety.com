// The site's listings, for the forms that name one: the correction form's
// "Which listing?" and the suggestion form's look for one already there.
// Browser only.

import type { SearchEntry } from '@/lib/data/search-index'

let index: Promise<SearchEntry[] | null> | null = null

/** The site search's index, loaded once, the first time a form asks for it,
 *  and kept for the page's life. null when it couldn't load: the forms then
 *  take any name, and the next one to ask tries again. */
export function loadListingIndex(): Promise<SearchEntry[] | null> {
  index ??= fetch('/api/search-index', { credentials: 'omit' })
    .then(res => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      return res.json() as Promise<unknown>
    })
    .then(body => {
      if (!Array.isArray(body)) throw new Error('not an array')
      return body as SearchEntry[]
    })
    .catch(err => {
      console.warn("The site's listings did not load for a form", err)
      index = null
      return null
    })
  return index
}
