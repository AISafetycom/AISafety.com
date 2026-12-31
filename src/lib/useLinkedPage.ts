import { useSyncExternalStore } from 'react'
import { pageFromSlug, type SuggestPage } from '@/lib/suggest-listing'

// A link to /suggest or /correction can choose the form's page (?page=map): a
// resource page's own button, the Field map, the poster map's QR code. It's
// read in the browser because reading it on the server would mean building the
// page anew on every visit, and some of those visits waited many seconds.

/** The page the address chooses, when it names one. Browser only. */
export function linkedPage(): SuggestPage | undefined {
  return pageFromSlug(new URLSearchParams(window.location.search).get('page'))
}

const never = () => () => {}

/** linkedPage() for rendering: undefined until the page is running in the
 *  browser. */
export function useLinkedPage(): SuggestPage | undefined {
  return useSyncExternalStore(never, linkedPage, () => undefined)
}
