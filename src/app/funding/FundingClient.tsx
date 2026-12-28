'use client'

import {
  useState,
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
  grantBars,
  grantOverlaps,
  grantRangeActive,
  grantRangeSummary,
  openToCountry,
} from '@/lib/funding-meta'
import { COUNTRIES, COUNTRY_ALIASES } from '@/lib/countries'
import { filterItems, optionCounts } from '@/lib/filter-counts'
import { gridListings, placementsById } from '@/lib/placements'
import type { ProjectMatch } from '@/lib/project-match'
import { funderCardProps } from './card'
import ProjectSearch from './ProjectSearch'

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
  // What "Describe your project" found, best fit first; null without a search.
  const [matches, setMatches] = useState<ProjectMatch[] | null>(null)

  // Each funder's slot in the full (unfiltered) page order, so a click is
  // tagged with the rank Bryce set — not its position within an active filter.
  const placements = useMemo(() => placementsById(funders), [funders])

  // The funders the filters work on: all of them, or the ones that fit the
  // project, in order of fit.
  const pool = useMemo(
    () =>
      matches
        ? matches.flatMap(m => funders.find(f => f.id === m.funderId) ?? [])
        : funders,
    [matches, funders]
  )
  const similarGrants = useMemo(
    () => new Map(matches?.map(m => [m.funderId, m.similarGrants])),
    [matches]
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
          funder.focus.includes(value),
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

  const count = filteredFunders.length

  // Featured funders show in the grid only once a filter or a project search
  // is on; without one, the featured row above already has them.
  const filtering =
    matches !== null ||
    statusFilters.length > 0 ||
    whoFilters.length > 0 ||
    countryFilters.length > 0 ||
    focusFilters.length > 0 ||
    grantActive
  const gridFunders = gridListings(filteredFunders, placements, filtering)

  return (
    <>
      <ProjectSearch onMatches={setMatches} />

      <FilterBar
        count={count}
        noun="funder"
        label={
          matches
            ? `${count} funder${count === 1 ? '' : 's'}${count > 1 ? ', best fit first' : ''}`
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
        <FilterDropdown
          trackingPage="Funding"
          title="Your country"
          icon="/images/icons/pin.svg"
          options={COUNTRIES}
          selected={countryFilters}
          counts={filterCounts.country}
          onToggle={v => toggleFilter(v, setCountryFilters)}
          searchable
          searchAliases={COUNTRY_ALIASES}
          // The same height as the Country list on /communities.
          maxListHeight={386}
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
      </FilterBar>

      <div className="flex gap-56px">
        <ul
          role="list"
          className="collection-list padding-bottom-40px width-9-col"
        >
          {gridFunders.map(funder => (
            <ListingCard
              key={funder.id}
              {...funderCardProps(funder, similarGrants.get(funder.id))}
              trackingPage="Funding"
              listingId={funder.id}
              placement={placements.get(funder.id)}
              trackingSource={matches ? 'project-search' : 'cards'}
            />
          ))}
          {filteredFunders.length === 0 && (
            <li>
              <p className="paragraph-small color-teal-grey-300">
                Nothing found.
              </p>
            </li>
          )}
        </ul>

        <div className="hide-mobile width-3-col">
          <ContributeButtons
            trackingPage="Funding"
            suggestEntryUrl="https://airtable.com/appF8XfZUGXtfi40E/pagBI1UdaBbFplw20/form"
            suggestCorrectionUrl="https://airtable.com/appF8XfZUGXtfi40E/pagndDvdya1DSqoxN/form"
            noun="funder"
            airtableUrl="https://airtable.com/appF8XfZUGXtfi40E/shr9Mki0gKgHFdcbd"
          />
        </div>
      </div>
    </>
  )
}
