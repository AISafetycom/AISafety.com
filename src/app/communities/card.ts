import type { CardProps } from '@/components/ListingCard'
import type { Community } from '@/lib/data/communities'
import { activityIcon } from './activity-icon'

// The meta rows under a community's name, the same on the grid cards and
// the featured cards.
export function communityMeta(community: Community): CardProps['meta'] {
  return [
    {
      icon: '/images/icons/globe-2.svg',
      label: 'Type',
      value: community.scope,
    },
    {
      icon: '/images/icons/computer.svg',
      label: 'Platform',
      value: community.platformText || community.platform.join(', '),
    },
    ...(community.activityLevel
      ? [
          {
            icon: activityIcon(community.activityLevel),
            label: 'Activity level',
            value: community.activityLevel,
          },
        ]
      : []),
    ...(community.focus
      ? [
          {
            icon: '/images/icons/target.svg',
            label: 'Focus',
            value: community.focus,
          },
        ]
      : []),
  ]
}

// The ListingCard props for one community, exactly as the /communities grid
// renders it. Plain TS (no JSX) so the page's client component and the admin
// Queue's "how it will look on the site" preview build the same card.
export function communityCardProps(community: Community): CardProps {
  return {
    href: community.joinLink !== '#' ? community.joinLink : undefined,
    name: community.name,
    description: community.description,
    logo: community.logo,
    meta: communityMeta(community),
  }
}
