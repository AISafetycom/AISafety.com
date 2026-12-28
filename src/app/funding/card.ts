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

// The metadata lines on a funder's card: application status, who can apply,
// countries, focus and grant size, each left out when the funder has no value
// for it. Shared by the grid cards and the featured cards. In the results of
// "Describe your project" the grants it has made for similar work follow.
export function funderMeta(
  funder: Funder,
  similarGrants: string[] = []
): ListingCardMeta[] {
  const status = applicationLabel(funder.applicationStatus, funder.deadline)
  const who = whoCanApplyLabel(funder.whoCanApply)
  const countries = countriesLabel(funder)
  const focus = focusLabel(funder.focus)
  const grant = grantSizeLabel(funder.grantSize)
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
    ...(countries
      ? [{ icon: '/images/icons/pin.svg', label: null, value: countries }]
      : []),
    ...(focus
      ? [{ icon: '/images/icons/target.svg', label: null, value: focus }]
      : []),
    ...(grant
      ? [{ icon: '/images/icons/grant-size.svg', label: null, value: grant }]
      : []),
    ...similarGrants.map(value => ({
      icon: '/images/icons/clock-arrow-back.svg',
      label: null,
      value,
    })),
  ]
}

// The ListingCard props for one funder, exactly as the /funding grid renders
// it. Plain TS (no JSX) so the page's client component and the admin Queue's
// "how it will look on the site" preview build the same card.
export function funderCardProps(
  funder: Funder,
  similarGrants?: string[]
): CardProps {
  return {
    href: funder.url !== '#' ? funder.url : undefined,
    name: funder.name,
    description: funder.description,
    logo: funder.logo,
    meta: funderMeta(funder, similarGrants),
  }
}
