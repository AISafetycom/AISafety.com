'use client'

import {
  Suspense,
  useCallback,
  useEffect,
  useState,
  useMemo,
  useRef,
  useLayoutEffect,
  type Dispatch,
  type SetStateAction,
} from 'react'
import { useSearchParams } from 'next/navigation'
import { flushSync } from 'react-dom'
import FilterBar from '@/components/FilterBar'
import FilterDropdown from '@/components/FilterDropdown'
import ListingCard from '@/components/ListingCard'
import FeaturedCard from '@/components/FeaturedCard'
import ContributeButtons from '@/components/ContributeButtons'
import Tabs from '@/components/Tabs'
import StickyBar, { scrollToAnchor } from '@/components/StickyBar'
import { Community } from '@/lib/data/communities'
import {
  inTab,
  SHOW_ONLINE_EVENT,
  type CommunityTab,
} from '@/lib/community-tabs'
import { trackViewSwitch } from '@/lib/analytics'
import { filterItems, optionCounts } from '@/lib/filter-counts'
import { withUtm } from '@/lib/utm'
import { gridListings, placementsById } from '@/lib/placements'
import { communityCardProps, communityMeta } from './card'
import { coveredCountries, locationCountries } from './location'
// MOCK-UP ONLY: the Group type filter.
import {
  FIRST_CHAPTER_TYPE,
  GROUP_TYPES,
  groupTypeLabel,
  groupTypeOf,
  hasMockChapters,
} from '@/lib/data/mock-chapters'
import {
  pillGroupTypes,
  togglePillGroupType,
  useShownGroupTypes,
} from './group-type-filter'

interface CommunitiesClientProps {
  communities: Community[]
}

// Filter options based on Airtable data. Platform is an Online filter, so it
// leaves out In person: the Local tab is where in-person groups are.
const platformOptions = [
  'Discord',
  'Facebook',
  'Forum',
  'Gather',
  'Reddit',
  'Slack',
  'Telegram',
  'WhatsApp',
  'Other',
]
const activityOptions = ['Active', 'Semi-active', 'Inactive']
const focusOptions = ['Main focus is AI safety', 'Partial focus on AI safety']

// MOCK-UP ONLY: the Group type filter's value under the Online tab.
const NO_GROUP_TYPES: string[] = []

// No search box on this page, so every community passes the base filter.
const allPass = () => true

// The tab names as visitors see them, also what a tab switch is recorded as.
const TAB_LABELS: Record<CommunityTab, string> = {
  online: 'Online',
  local: 'Local',
}

// "Local" writes ?view=local so the local set has a shareable URL; "Online"
// is the default and keeps the bare URL. replaceState (not push) so
// switching never stacks history entries; history.state is passed through
// untouched because Next.js keeps its routing internals there. Same as the
// /events and /training tabs.
function syncViewParam(next: CommunityTab) {
  const url = new URL(window.location.href)
  if (next === 'local') url.searchParams.set('view', next)
  else url.searchParams.delete('view')
  window.history.replaceState(window.history.state, '', url)
}

// Mirrors the URL back into state — reactively, not just on mount, because a
// soft navigation can rewrite the query string without remounting the page
// (clicking the nav's link for this page strips ?view=). Its own
// null-rendering leaf behind a Suspense boundary so useSearchParams doesn't
// bail the statically-generated page out to client rendering. Layout effect
// so a shared link swaps sets before first paint.
function ViewParamSync({ onView }: { onView: (view: string | null) => void }) {
  const view = useSearchParams().get('view')
  useLayoutEffect(() => {
    onView(view)
  }, [view, onView])
  return null
}

export default function CommunitiesClient({
  communities,
}: CommunitiesClientProps) {
  // Online first: the map above already shows the local groups, and most
  // visitors who open a community from the list below open an online one.
  const [tab, setTab] = useState<CommunityTab>('online')
  const [platformFilters, setPlatformFilters] = useState<string[]>([])
  const [activityFilters, setActivityFilters] = useState<string[]>([])
  const [focusFilters, setFocusFilters] = useState<string[]>([])
  const [countryFilters, setCountryFilters] = useState<string[]>([])
  // MOCK-UP ONLY: shared with the map. Every movement group is local, so it
  // counts under the Local tab alone.
  const showGroupTypes = useMemo(
    () => hasMockChapters(communities),
    [communities]
  )
  const shownGroupTypes = useShownGroupTypes()
  const groupTypeFilters = useMemo(
    () => (tab === 'local' ? pillGroupTypes(shownGroupTypes) : NO_GROUP_TYPES),
    [tab, shownGroupTypes]
  )
  const noGroupTypes = tab === 'local' && shownGroupTypes.length === 0

  // Every country a community names itself, alphabetical so a visitor can
  // find their own in a long list.
  const countryOptions = useMemo(
    () =>
      [
        ...new Set(communities.flatMap(c => locationCountries(c.location))),
      ].sort((a, b) => a.localeCompare(b)),
    [communities]
  )

  // Each community's covered countries (regions expanded), parsed once for
  // the Country filter, which checks them for every option on each change.
  const coveredById = useMemo(
    () => new Map(communities.map(c => [c.id, coveredCountries(c.location)])),
    [communities]
  )

  const toggleAnchorRef = useRef<HTMLDivElement>(null)

  // Each tab has its own filter: Platform under Online, Country under Local.
  // Switching drops the other tab's one, so no hidden filter is left on.
  const clearOtherTabFilter = (next: CommunityTab) => {
    if (next === 'online') setCountryFilters([])
    else setPlatformFilters([])
  }

  // URL -> state, fed by ViewParamSync below. Only ?view=local selects the
  // local set; anything else resolves to Online. A deep link doesn't
  // auto-scroll the way a click does, and isn't recorded as a switch.
  const applyViewParam = useCallback((view: string | null) => {
    const next: CommunityTab = view === 'local' ? 'local' : 'online'
    if (next === 'online') setCountryFilters([])
    else setPlatformFilters([])
    setTab(next)
  }, [])

  // Switching sets replaces the whole grid, so jump back to the top of the
  // listings (just below the global nav) for the new set. The new tab is
  // drawn inside the jump (flushSync): the featured row shows under Online
  // only, and as it comes or goes the browser moves the page by its height,
  // so scrollToAnchor reads where the page was before it draws the new tab.
  function switchTab(next: CommunityTab) {
    if (next === tab) return
    scrollToAnchor(toggleAnchorRef.current, () =>
      flushSync(() => {
        clearOtherTabFilter(next)
        setTab(next)
      })
    )
    syncViewParam(next)
    trackViewSwitch('Communities', TAB_LABELS[next])
  }

  // The map's "View online communities" button: back to Online, without the
  // jump (the button scrolls to the list itself) and not recorded as a tab
  // switch (the button click is recorded on its own).
  useEffect(() => {
    const showOnline = () => {
      setCountryFilters([])
      setTab('online')
      syncViewParam('online')
    }
    window.addEventListener(SHOW_ONLINE_EVENT, showOnline)
    return () => window.removeEventListener(SHOW_ONLINE_EVENT, showOnline)
  }, [])

  // The communities under the open tab, in page order.
  const tabCommunities = useMemo(
    () => communities.filter(c => inTab(c, tab)),
    [communities, tab]
  )

  // The featured cards that belong to the open tab, in their rank order.
  const featuredCommunities = useMemo(
    () =>
      (['1', '2'] as const)
        .map(rank => tabCommunities.find(c => c.featured === rank))
        .filter((c): c is Community => c != null),
    [tabCommunities]
  )

  // Each community's slot in the open tab's full order, stamped onto a click
  // so the dashboard can tie clicks to page position even after later
  // reordering.
  const placements = useMemo(
    () => placementsById(tabCommunities),
    [tabCommunities]
  )

  // Live counts (the shared filter-counts idiom): each dropdown's numbers are
  // computed over the communities passing every OTHER group, so a count
  // answers "what would I get if I also ticked this?".
  const groups = useMemo(
    () => ({
      platform: {
        selected: platformFilters,
        matches: (community: Community, value: string) =>
          community.platform.includes(value),
      },
      activity: {
        selected: activityFilters,
        matches: (community: Community, value: string) =>
          community.activityLevel === value,
      },
      focus: {
        selected: focusFilters,
        matches: (community: Community, value: string) =>
          community.focus === value,
      },
      country: {
        selected: countryFilters,
        matches: (community: Community, value: string) =>
          coveredById.get(community.id)!.includes(value),
      },
      groupType: {
        // Every box on the map unticked shows no groups, here as on the map.
        // An empty list would read as "no filter", so it gets a value that
        // matches nothing.
        selected: noGroupTypes ? ['none'] : groupTypeFilters,
        matches: (community: Community, value: string) =>
          groupTypeOf(community) === value,
      },
    }),
    [
      platformFilters,
      activityFilters,
      focusFilters,
      countryFilters,
      groupTypeFilters,
      noGroupTypes,
      coveredById,
    ]
  )

  const filteredCommunities = useMemo(
    () => filterItems(tabCommunities, allPass, groups),
    [tabCommunities, groups]
  )

  const filterCounts = useMemo(
    () => ({
      platform: optionCounts(
        filterItems(tabCommunities, allPass, groups, 'platform'),
        platformOptions,
        groups.platform.matches
      ),
      activity: optionCounts(
        filterItems(tabCommunities, allPass, groups, 'activity'),
        activityOptions,
        groups.activity.matches
      ),
      focus: optionCounts(
        filterItems(tabCommunities, allPass, groups, 'focus'),
        focusOptions,
        groups.focus.matches
      ),
      country: optionCounts(
        filterItems(tabCommunities, allPass, groups, 'country'),
        countryOptions,
        groups.country.matches
      ),
      groupType: optionCounts(
        filterItems(tabCommunities, allPass, groups, 'groupType'),
        GROUP_TYPES,
        groups.groupType.matches
      ),
    }),
    [tabCommunities, groups, countryOptions]
  )

  const savedScrollY = useRef<number | null>(null)

  const toggleFilter = (
    value: string,
    setter: Dispatch<SetStateAction<string[]>>
  ) => {
    savedScrollY.current = window.scrollY
    setter(current =>
      current.includes(value)
        ? current.filter(v => v !== value)
        : [...current, value]
    )
  }

  useLayoutEffect(() => {
    if (savedScrollY.current !== null) {
      window.scrollTo(0, savedScrollY.current)
      savedScrollY.current = null
    }
  }, [filteredCommunities])

  const count = filteredCommunities.length

  // Featured communities show in the grid only once a filter is on;
  // unfiltered, the featured row above already has them.
  const filtering =
    platformFilters.length > 0 ||
    activityFilters.length > 0 ||
    focusFilters.length > 0 ||
    countryFilters.length > 0 ||
    groupTypeFilters.length > 0
  const gridCommunities = gridListings(
    filteredCommunities,
    placements,
    filtering
  )

  // MOCK-UP ONLY: every Local card says what kind of group it is, in the last
  // row, as the filter is last in the bar.
  const cardProps = (community: Community) => {
    const props = communityCardProps(community, tab)
    if (tab !== 'local' || !showGroupTypes) return props
    return {
      ...props,
      meta: [
        ...(props.meta ?? []),
        {
          icon: '/images/icons/team.svg',
          label: 'Group type',
          value: groupTypeLabel(community),
        },
      ],
    }
  }

  return (
    <>
      <Suspense fallback={null}>
        <ViewParamSync onView={applyViewParam} />
      </Suspense>
      {/* Sticky so it's always clear which of the two sets is shown */}
      <div ref={toggleAnchorRef} aria-hidden="true" />
      <StickyBar className="margin-bottom-32px">
        <Tabs
          value={tab}
          onChange={switchTab}
          ariaLabel="Online or local communities"
          tabs={[
            {
              value: 'online',
              icon: '/images/icons/computer.svg',
              label: TAB_LABELS.online,
            },
            {
              value: 'local',
              icon: '/images/icons/pin.svg',
              label: TAB_LABELS.local,
            },
          ]}
        />
      </StickyBar>

      {/* Featured Communities: two width-6-col cards fill the row; gap-56px
          must match GRID_GAP in FeaturedCard so the shared gradient lines up.
          Only the open tab's featured communities show, so a tab without
          any has no row. */}
      {featuredCommunities.length > 0 && (
        <ul role="list" className="flex flex-wrap gap-56px padding-bottom-80px">
          {featuredCommunities.map((community, i) => (
            <FeaturedCard
              key={community.id}
              className="width-6-col"
              href={community.joinLink !== '#' ? community.joinLink : undefined}
              tagline={community.featuredTagline!}
              name={community.name}
              description={community.description}
              logo={community.logo ?? undefined}
              meta={communityMeta(community, tab)}
              trackingPage="Communities"
              trackingId={community.id}
              trackingPosition={placements.get(community.id)}
              trackingSource="cards"
              index={i}
              count={featuredCommunities.length}
            />
          ))}
        </ul>
      )}

      <FilterBar
        count={count}
        noun="community"
        label={`${count} ${TAB_LABELS[tab].toLowerCase()} ${
          count === 1 ? 'community' : 'communities'
        }`}
      >
        {tab === 'local' ? (
          <FilterDropdown
            trackingPage="Communities"
            title="Country"
            icon="/images/icons/pin.svg"
            options={countryOptions}
            selected={countryFilters}
            counts={filterCounts.country}
            onToggle={v => toggleFilter(v, setCountryFilters)}
            searchable
            // 386 + the search box and padding keeps the whole popover
            // about 500px tall, the height agreed for this list.
            maxListHeight={386}
          />
        ) : (
          <FilterDropdown
            trackingPage="Communities"
            title="Platform"
            icon="/images/icons/computer.svg"
            options={platformOptions}
            selected={platformFilters}
            counts={filterCounts.platform}
            onToggle={v => toggleFilter(v, setPlatformFilters)}
          />
        )}
        <FilterDropdown
          trackingPage="Communities"
          title="Activity level"
          icon="/images/icons/activity.svg"
          options={activityOptions}
          selected={activityFilters}
          counts={filterCounts.activity}
          onToggle={v => toggleFilter(v, setActivityFilters)}
        />
        <FilterDropdown
          trackingPage="Communities"
          title="Focus"
          icon="/images/icons/target.svg"
          options={focusOptions}
          selected={focusFilters}
          counts={filterCounts.focus}
          onToggle={v => toggleFilter(v, setFocusFilters)}
        />
        {tab === 'local' && showGroupTypes && (
          <FilterDropdown
            trackingPage="Communities"
            title="Group type"
            icon="/images/icons/team.svg"
            options={GROUP_TYPES}
            dividerBefore={FIRST_CHAPTER_TYPE}
            selected={groupTypeFilters}
            counts={filterCounts.groupType}
            onToggle={togglePillGroupType}
          />
        )}
      </FilterBar>

      <div className="flex gap-56px">
        <ul
          role="list"
          className="collection-list padding-bottom-40px width-9-col"
        >
          {gridCommunities.map(community => (
            <ListingCard
              key={community.id}
              {...cardProps(community)}
              trackingPage="Communities"
              listingId={community.id}
              placement={placements.get(community.id)}
              trackingSource="cards"
            />
          ))}
          {filteredCommunities.length === 0 && (
            <li>
              <p className="paragraph-small color-teal-grey-300">
                Nothing found.
              </p>
            </li>
          )}
        </ul>

        <div className="hide-mobile width-3-col">
          {/* Related resources (moved here from the featured section, since the
              new full-width featured cards leave no room beside them) */}
          <div className="padding-bottom-40px">
            <p className="paragraph-small-bold padding-bottom-32px">
              Related resources
            </p>
            <a
              href={withUtm(
                'https://www.lesswrong.com/community',
                'Communities'
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="block padding-bottom-40px hover-opacity-80"
            >
              <h3 className="padding-bottom-16px">
                Map of LessWrong groups{' '}
                <span className="color-teal-grey-300">→</span>
              </h3>
              <p className="paragraph-small color-teal-grey-300">
                People in Rationalist groups like these often overlap with those
                in AI safety
              </p>
            </a>
            <a
              href={withUtm(
                'https://forum.effectivealtruism.org/groups',
                'Communities'
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="block hover-opacity-80"
            >
              <h3 className="padding-bottom-16px">
                Map of EA groups <span className="color-teal-grey-300">→</span>
              </h3>
              <p className="paragraph-small color-teal-grey-300">
                Effective Altruism groups also tend to be concerned with AI
                safety
              </p>
            </a>
          </div>

          <ContributeButtons
            trackingPage="Communities"
            suggestEntryUrl="https://airtable.com/appF8XfZUGXtfi40E/pagKhplUqu07DwVqC/form"
            suggestCorrectionUrl="https://airtable.com/appF8XfZUGXtfi40E/pagndDvdya1DSqoxN/form"
            noun="community"
            airtableUrl="https://airtable.com/appF8XfZUGXtfi40E/shrA9iDx7G2roYKwq"
          />
        </div>
      </div>
    </>
  )
}
