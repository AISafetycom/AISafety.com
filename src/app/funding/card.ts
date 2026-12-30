import type { CardProps, ListingCardMeta } from '@/components/ListingCard'
import type { Funder } from '@/lib/data/funding'
import {
  applicationLabel,
  countriesLabel,
  focusLabel,
  grantSizeLabel,
  whoCanApplyLabel,
} from '@/lib/funding-meta'

// Exported for the admin Queue, which draws the same icon beside the field.
export const STATUS_ICONS: Record<string, string> = {
  'Applications open': '/images/icons/form-check.svg',
  'Not currently accepting applications': '/images/icons/form-pause.svg',
  'Invite only, no applications': '/images/icons/paper-with-x.svg',
}

// The metadata lines on a funder's card, in the filters' order: application
// status, who can apply, grant size and focus, each left out when the funder
// has no value for it. Shared by the grid cards and the featured cards.
// Countries come last, and only once the visitor has picked where they're
// based (`basedIn`): most visitors don't need them, and they crowded out the
// lines everyone does.
export function funderMeta(
  funder: Funder,
  basedIn: string[] = []
): ListingCardMeta[] {
  const status = applicationLabel(funder.applicationStatus, funder.deadline)
  const who = whoCanApplyLabel(funder.whoCanApply)
  const grant = grantSizeLabel(funder.grantSize)
  const focus = focusLabel(funder.focus)
  const countries = basedIn.length > 0 ? countriesLabel(funder, basedIn) : null
  return [
    ...(status
      ? [
          {
            icon: STATUS_ICONS[funder.applicationStatus],
            label: null,
            value: status,
          },
        ]
      : []),
    ...(who
      ? [{ icon: '/images/icons/team.svg', label: null, value: who }]
      : []),
    ...(grant
      ? [{ icon: '/images/icons/grant-size.svg', label: null, value: grant }]
      : []),
    ...(focus
      ? [{ icon: '/images/icons/target.svg', label: null, value: focus }]
      : []),
    ...(countries
      ? [{ icon: '/images/icons/pin.svg', label: null, value: countries }]
      : []),
  ]
}

// The ListingCard props for one funder, exactly as the /funding grid renders
// it. Plain TS (no JSX) so the page's client component and the admin Queue's
// "how it will look on the site" preview build the same card.
export function funderCardProps(
  funder: Funder,
  basedIn: string[] = []
): CardProps {
  return {
    href: funder.url !== '#' ? funder.url : undefined,
    name: funder.name,
    description: funder.description,
    logo: funder.logo,
    meta: funderMeta(funder, basedIn),
  }
}
