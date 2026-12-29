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
import ListingCard from '@/components/ListingCard'
import { founderResourceCardProps } from './card'
import ContributeButtons from '@/components/ContributeButtons'
import { FounderResource } from '@/lib/data/founders'
import { filterItems, optionCounts } from '@/lib/filter-counts'
import { gridListings, placementsById } from '@/lib/placements'
import { suggestHref } from '@/lib/suggest-listing'

interface FoundersClientProps {
  resources: FounderResource[]
}

const typeOptions = [
  'Article/tool',
  'Fiscal sponsor',
  'Incubator',
  'Venture capitalist',
]

const allPass = () => true

export default function FoundersClient({ resources }: FoundersClientProps) {
  const [typeFilters, setTypeFilters] = useState<string[]>([])

  // Each resource's slot in the full page order, stamped onto a click so the
  // dashboard can tie clicks to page position even after later reordering.
  const placements = useMemo(() => placementsById(resources), [resources])

  const groups = useMemo(
    () => ({
      type: {
        selected: typeFilters,
        matches: (resource: FounderResource, value: string) =>
          resource.type
            .split(',')
            .map(t => t.trim())
            .includes(value),
      },
    }),
    [typeFilters]
  )

  const filteredResources = useMemo(
    () => filterItems(resources, allPass, groups),
    [resources, groups]
  )

  const filterCounts = useMemo(
    () => ({
      type: optionCounts(
        filterItems(resources, allPass, groups, 'type'),
        typeOptions,
        groups.type.matches
      ),
    }),
    [resources, groups]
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
  }, [filteredResources])

  // Featured resources show in the grid only once a filter is on; unfiltered,
  // the featured row above already has them.
  const gridResources = gridListings(
    filteredResources,
    placements,
    typeFilters.length > 0
  )

  return (
    <>
      <FilterBar count={filteredResources.length} noun="resource">
        <FilterDropdown
          trackingPage="Founders"
          title="Type"
          icon="/images/icons/tag.svg"
          options={typeOptions}
          selected={typeFilters}
          counts={filterCounts.type}
          onToggle={v => toggleFilter(v, setTypeFilters)}
        />
      </FilterBar>

      <div className="flex gap-56px">
        <ul
          role="list"
          className="collection-list padding-bottom-40px width-9-col"
        >
          {gridResources.map(resource => (
            <ListingCard
              key={resource.id}
              {...founderResourceCardProps(resource)}
              trackingPage="Founders"
              listingId={resource.id}
              placement={placements.get(resource.id)}
              trackingSource="cards"
            />
          ))}
          {filteredResources.length === 0 && (
            <li>
              <p className="paragraph-small color-teal-grey-300">
                Nothing found.
              </p>
            </li>
          )}
        </ul>

        <div className="hide-mobile width-3-col">
          <ContributeButtons
            trackingPage="Founders"
            suggestEntryUrl={suggestHref('Founder toolkit')}
            suggestCorrectionUrl="https://airtable.com/appF8XfZUGXtfi40E/pagndDvdya1DSqoxN/form"
            noun="resource"
            airtableUrl="https://airtable.com/appF8XfZUGXtfi40E/shr63cQohkMqyzOZv"
          />
        </div>
      </div>
    </>
  )
}
