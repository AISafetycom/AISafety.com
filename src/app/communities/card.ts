import type { CardProps } from '@/components/ListingCard'
import type { Community } from '@/lib/data/communities'
import { homeTab, type CommunityTab } from '@/lib/community-tabs'
import { activityIcon } from './activity-icon'

// The meta rows under a community's name, the same on the grid cards and
// the featured cards. Every card says where the group meets (Platform);
// Local cards say first where it is (Location), the tab's own filter. Most
// local groups meet in person, but some only online (a city's Slack), and
// the Platform row is how a visitor tells them apart. A network open to
// anyone that shows under Local too has no Location, so it reads Worldwide,
// with a globe instead of the pin.
export function communityMeta(
  community: Community,
  tab: CommunityTab = homeTab(community)
): CardProps['meta'] {
  return [
    ...(tab === 'local'
      ? [
          {
            // The globe for Worldwide, as the old Type row had for Global.
            icon: community.location
              ? '/images/icons/pin.svg'
              : '/images/icons/globe-2.svg',
            label: 'Location',
            value: community.location ?? 'Worldwide',
          },
        ]
      : []),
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
// renders it under `tab`. Plain TS (no JSX) so the page's client component
// and the admin Queue's "how it will look on the site" preview build the
// same card; the preview leaves out the tab and gets the community's own.
export function communityCardProps(
  community: Community,
  tab?: CommunityTab
): CardProps {
  return {
    href: community.joinLink !== '#' ? community.joinLink : undefined,
    name: community.name,
    description: community.description,
    logo: community.logo,
    meta: communityMeta(community, tab),
  }
}
