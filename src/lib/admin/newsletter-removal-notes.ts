/*
  What /admin/newsletter says about a listing once its card was removed or
  put back: its Newsletter box and its Newsletter hold in Airtable
  (newsletter-listing.ts). A listing with a hold stays out of later issues
  whatever its box says, so no line may promise one (24 Dec 2026). Each line
  follows another, so it starts with a space. Pure, so the page can use it.
*/

import type {
  NewsletterRetickUpdate,
  NewsletterTickUpdate,
} from '@/lib/admin/newsletter-listing'

/** After Remove. `never` = "Never put it in a newsletter" was chosen. */
export function removedNote(
  tick: NewsletterTickUpdate | undefined,
  never: boolean
): string {
  if (tick?.status === 'unticked')
    return tick.hold
      ? ` Its Newsletter hold is “${tick.hold}”, so it stays out of later issues.`
      : ' Its Newsletter box in Airtable is unticked, so it can go in a later issue.'
  if (tick?.status === 'failed')
    return never
      ? ` Its Newsletter hold in Airtable couldn’t be set (${tick.reason}): set it to “Site only” there and untick Newsletter.`
      : ` Its Newsletter box in Airtable couldn’t be unticked (${tick.reason}): untick it there if it should go in a later issue.`
  return never && tick ? ` It has no Newsletter hold to set (${tick.why}).` : ''
}

/** After Undo or Put back. */
export function putBackNote(tick: NewsletterRetickUpdate | undefined): string {
  if (tick?.status === 'failed')
    return ` Its Newsletter box in Airtable couldn’t be ticked again (${tick.reason}): tick it there, or Pen may pick it for a later issue too.`
  if (tick?.status !== 'ticked') return ''
  const ticked = ' Its Newsletter box in Airtable is ticked again'
  if (tick.undone)
    return tick.hold
      ? `${ticked} and its hold is back to “${tick.hold}”.`
      : `${ticked} and its hold (“${tick.undone}”) emptied.`
  return tick.hold
    ? `${ticked}. Its Newsletter hold is still “${tick.hold}”.`
    : `${ticked}.`
}

/** After a whole section went: its listings that a hold keeps out. */
export function sectionHeldNote(held: number): string {
  if (held === 0) return ''
  return held === 1
    ? ' One listing has a Newsletter hold and stays out of later issues.'
    : ` ${held} listings have a Newsletter hold and stay out of later issues.`
}
