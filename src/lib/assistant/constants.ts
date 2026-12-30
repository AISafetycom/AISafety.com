import { suggestHref } from '@/lib/suggest-listing'

/** The page "Suggest a listing" opens for the listing type the bot is inviting
 *  the visitor to submit (the type it searched and found nothing for, NOT the
 *  page they're on): the site's suggestion form (/suggest) with that page
 *  chosen, as each resource page's add button opens it. These strings match
 *  search_listings' `type` values. `job` has none: the job board comes from
 *  80,000 Hours, so its button never shows. */
const SUGGEST_FORMS: Record<string, string> = {
  community: suggestHref('Communities'),
  event: suggestHref('Events'),
  // The upcoming programs (the /training page's Recurring tab has its own
  // choice in the form, but a visitor suggesting a program is almost always
  // suggesting a dated round — the team re-routes the rare evergreen one).
  training: suggestHref('Training programs'),
  funder: suggestHref('Funding'),
  course: suggestHref('Self-study'),
  'media-channel': suggestHref('Media channels'),
  'founder-resource': suggestHref('Founder toolkit'),
  advisor: suggestHref('Advisors'),
  org: suggestHref('Field map'),
}

/** Every listing type the bot may name in a [[suggest:TYPE:query]] token — the
 *  search_listings `type` values. `job` has no form of its own; it's still
 *  listed so the parser recognizes it. */
export const SUGGEST_TYPES = [
  'community',
  'event',
  'training',
  'funder',
  'course',
  'media-channel',
  'founder-resource',
  'advisor',
  'org',
  'job',
  // Pseudo-types (not listing types) for the update / contact / feedback
  // intents, so the parser recognizes them and the button can label itself
  // "Suggest a correction" / "Contact the team" / "Send feedback". They open
  // the site's pop-up form, not /suggest (openSuggestForm).
  'correction',
  'contact',
  'feedback',
] as const

/** The "Suggest a listing" form for the listing type the bot is
 *  inviting the visitor to submit. With no type, or one it doesn't know, the
 *  form opens with no page chosen. */
export function suggestFormUrl(type: string | null | undefined): string {
  const known = type?.trim().toLowerCase() ?? ''
  return Object.hasOwn(SUGGEST_FORMS, known)
    ? SUGGEST_FORMS[known]
    : suggestHref()
}
