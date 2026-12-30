'use client'

import {
  useState,
  useEffect,
  useMemo,
  useRef,
  useLayoutEffect,
  type Dispatch,
  type SetStateAction,
} from 'react'
import FilterBar from '@/components/FilterBar'
import FilterDropdown from '@/components/FilterDropdown'
import FilterRange from '@/components/FilterRange'
import ListingCard from '@/components/ListingCard'
import ContributeButtons from '@/components/ContributeButtons'
import { Funder } from '@/lib/data/funding'
import {
  APPLICATION_STATUSES,
  FOCUSES,
  GRANT_LABELS,
  GRANT_TOP,
  WHO_CAN_APPLY,
  coversFocus,
  grantBars,
  grantOverlaps,
  grantRangeActive,
  grantRangeSummary,
  groupByCountryRule,
  openToCountry,
} from '@/lib/funding-meta'
import { setPageContext } from '@/lib/assistant/page-context'
import { COUNTRIES, COUNTRY_ALIASES } from '@/lib/countries'
import { filterItems, optionCounts } from '@/lib/filter-counts'
import { gridListings, placementsById } from '@/lib/placements'
import { suggestHref } from '@/lib/suggest-listing'
import { narrowToProject } from '@/lib/project-match'
import { funderCardProps } from './card'
import ProjectFilter from './ProjectFilter'

interface FundingClientProps {
  funders: Funder[]
}

const statusOptions = [...APPLICATION_STATUSES]
const whoOptions = [...WHO_CAN_APPLY]
const focusOptions = [...FOCUSES]

export default function FundingClient({ funders }: FundingClientProps) {
  const [statusFilters, setStatusFilters] = useState<string[]>([])
  const [whoFilters, setWhoFilters] = useState<string[]>([])
  const [countryFilters, setCountryFilters] = useState<string[]>([])
  const [focusFilters, setFocusFilters] = useState<string[]>([])
  const [grantRange, setGrantRange] = useState<[number, number]>([0, GRANT_TOP])
  // The funders "Describe your project" leaves in the list, best fit first;
  // null while it's off.
  const [projectFunderIds, setProjectFunderIds] = useState<string[] | null>(
    null
  )

  // Each funder's slot in the full (unfiltered) page order, so a click is
  // tagged with the rank Bryce set — not its position within an active filter.
  const placements = useMemo(() => placementsById(funders), [funders])

  // What the other filters narrow, and in which order.
  const pool = useMemo(
    () => narrowToProject(funders, projectFunderIds),
    [funders, projectFunderIds]
  )

  // Grant size is a range rather than a list of options, so it narrows every
  // list and count as an always-on condition instead of one of the groups.
  const grantActive = grantRangeActive(grantRange[0], grantRange[1])
  const grantFilter = useMemo(
    () => (funder: Funder) =>
      !grantActive || grantOverlaps(funder, grantRange[0], grantRange[1]),
    [grantActive, grantRange]
  )

  const groups = useMemo(
    () => ({
      status: {
        selected: statusFilters,
        matches: (funder: Funder, value: string) =>
          funder.applicationStatus === value,
      },
      who: {
        selected: whoFilters,
        matches: (funder: Funder, value: string) =>
          funder.whoCanApply.includes(value),
      },
      country: {
        selected: countryFilters,
        matches: openToCountry,
      },
      focus: {
        selected: focusFilters,
        matches: (funder: Funder, value: string) =>
          coversFocus(funder.focus, value),
      },
    }),
    [statusFilters, whoFilters, countryFilters, focusFilters]
  )

  const filteredFunders = useMemo(
    () => filterItems(pool, grantFilter, groups),
    [pool, grantFilter, groups]
  )

  const filterCounts = useMemo(
    () => ({
      status: optionCounts(
        filterItems(pool, grantFilter, groups, 'status'),
        statusOptions,
        groups.status.matches
      ),
      who: optionCounts(
        filterItems(pool, grantFilter, groups, 'who'),
        whoOptions,
        groups.who.matches
      ),
      country: optionCounts(
        filterItems(pool, grantFilter, groups, 'country'),
        COUNTRIES,
        groups.country.matches
      ),
      focus: optionCounts(
        filterItems(pool, grantFilter, groups, 'focus'),
        focusOptions,
        groups.focus.matches
      ),
    }),
    [pool, grantFilter, groups]
  )

  // The bars above the slider show every funder, whatever else is ticked.
  const bars = useMemo(() => grantBars(funders), [funders])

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

  const changeGrantRange = (range: [number, number]) => {
    savedScrollY.current = window.scrollY
    setGrantRange(range)
  }

  useLayoutEffect(() => {
    if (savedScrollY.current !== null) {
      window.scrollTo(0, savedScrollY.current)
      savedScrollY.current = null
    }
  }, [filteredFunders])

  // Tell the chatbot which filters are on, so someone who has picked their
  // country isn't asked for it again.
  useEffect(() => {
    const state: Record<string, unknown> = {}
    if (statusFilters.length) state.applicationStatus = statusFilters
    if (whoFilters.length) state.whoCanApply = whoFilters
    if (countryFilters.length) state.basedIn = countryFilters
    if (focusFilters.length) state.focus = focusFilters
    if (grantActive)
      state.grantSize = grantRangeSummary(grantRange[0], grantRange[1])
    setPageContext({
      page: '/funding',
      filters: Object.keys(state).length > 0 ? state : undefined,
    })
    return () => setPageContext(null)
  }, [
    statusFilters,
    whoFilters,
    countryFilters,
    focusFilters,
    grantActive,
    grantRange,
  ])

  const count = filteredFunders.length

  // Featured funders show in the grid only once a filter is on; unfiltered,
  // the featured row above already has them.
  const filtering =
    projectFunderIds !== null ||
    statusFilters.length > 0 ||
    whoFilters.length > 0 ||
    countryFilters.length > 0 ||
    focusFilters.length > 0 ||
    grantActive
  const gridFunders = gridListings(filteredFunders, placements, filtering)

  // One list, or two labelled ones once the visitor has picked a country.
  const sections =
    countryFilters.length > 0
      ? groupByCountryRule(gridFunders)
      : [{ label: null, funders: gridFunders }]

  return (
    <>
      <ProjectFilter onChange={setProjectFunderIds} />

      <FilterBar
        count={count}
        noun="funder"
        label={
          // Not once a country splits the list in two: each part has its own
          // order then.
          projectFunderIds && countryFilters.length === 0 && count > 1
            ? `${count} funders, best fit first`
            : undefined
        }
      >
        <FilterDropdown
          trackingPage="Funding"
          title="Application status"
          icon="/images/icons/paper.svg"
          options={statusOptions}
          selected={statusFilters}
          counts={filterCounts.status}
          onToggle={v => toggleFilter(v, setStatusFilters)}
        />
        <FilterDropdown
          trackingPage="Funding"
          title="Who can apply"
          icon="/images/icons/team.svg"
          options={whoOptions}
          selected={whoFilters}
          counts={filterCounts.who}
          onToggle={v => toggleFilter(v, setWhoFilters)}
        />
        <FilterRange
          trackingPage="Funding"
          title="Grant size"
          icon="/images/icons/grant-size.svg"
          labels={GRANT_LABELS}
          bars={bars}
          value={grantRange}
          summary={grantRangeSummary(grantRange[0], grantRange[1])}
          onChange={changeGrantRange}
        />
        <FilterDropdown
          trackingPage="Funding"
          title="Focus"
          icon="/images/icons/target.svg"
          options={focusOptions}
          selected={focusFilters}
          counts={filterCounts.focus}
          onToggle={v => toggleFilter(v, setFocusFilters)}
        />
        <FilterDropdown
          trackingPage="Funding"
          title="Where you're based"
          hint="Where you live, or where your organization is registered"
          icon="/images/icons/pin.svg"
          options={COUNTRIES}
          selected={countryFilters}
          counts={filterCounts.country}
          onToggle={v => toggleFilter(v, setCountryFilters)}
          searchable
          searchAliases={COUNTRY_ALIASES}
          // Makes the popover as tall as the Country one on /communities, hint
          // included.
          maxListHeight={320}
        />
      </FilterBar>

      <div className="flex gap-56px">
        <div className="width-9-col padding-bottom-40px">
          {sections.map((section, i) => (
            <div
              key={section.label}
              className={i === 0 ? undefined : 'padding-top-32px'}
            >
              {section.label && (
                <h2 className="paragraph-small color-teal-grey-300 padding-bottom-24px">
                  {section.label}
                </h2>
              )}
              <ul role="list" className="collection-list">
                {section.funders.map(funder => (
                  <ListingCard
                    key={funder.id}
                    {...funderCardProps(funder, countryFilters)}
                    trackingPage="Funding"
                    listingId={funder.id}
                    placement={placements.get(funder.id)}
                    trackingSource={
                      projectFunderIds ? 'project-filter' : 'cards'
                    }
                  />
                ))}
              </ul>
            </div>
          ))}
          {filteredFunders.length === 0 && (
            <p className="paragraph-small color-teal-grey-300">
              Nothing found.
            </p>
          )}
        </div>

        <div className="hide-mobile width-3-col">
          <ContributeButtons
            trackingPage="Funding"
            suggestEntryUrl={suggestHref('Funding')}
            suggestCorrectionUrl="https://airtable.com/appF8XfZUGXtfi40E/pagndDvdya1DSqoxN/form"
            noun="funder"
            airtableUrl="https://airtable.com/appF8XfZUGXtfi40E/shr9Mki0gKgHFdcbd"
          />
        </div>
      </div>
    </>
  )
}
