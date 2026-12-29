/**
 * The Applications filter on /events and /training. Listings announced before
 * their applications open (the "not yet open" tick in Airtable) count as closed
 * everywhere else, but here they get their own choice, so a visitor can find
 * what's coming up apart from what has closed.
 */
export const APPLICATION_FILTER_OPTIONS = ['Open', 'Not yet open', 'Closed']

// /events opens on every event you can attend or plan for: open ones, and ones
// whose sign-up opens later (few visitors change this filter, so hidden ones
// went unseen). Closed events stay out until someone asks for them. These ticks
// aren't "a filter the visitor chose" – anyFilterActive in EventsClient reads
// changes against them.
export const EVENTS_DEFAULT_STATUS = ['Open', 'Not yet open']

export function applicationFilterValue(listing: {
  applicationStatus: 'Open' | 'Closed'
  notYetOpen: boolean
}): string {
  return listing.notYetOpen ? 'Not yet open' : listing.applicationStatus
}
