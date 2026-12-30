'use client'

import Checkbox from './Checkbox'
import FilterPopover from './FilterPopover'
import SearchBar from './SearchBar'
import { Fragment, useState } from 'react'
import { trackFilterApply, trackFilterRemove } from '@/lib/analytics'
import { trackedFilterGroup, trackedFilterValue } from '@/lib/filter-tracking'
import styles from './FilterDropdown.module.css'

interface FilterDropdownProps {
  title: string
  options: string[]
  selected: string[]
  counts: Record<string, number>
  /** Switches one value on or off. The pill's × calls it once per ticked
   *  value in a row, so it must build on the latest state (a functional
   *  update: setX(current => ...)), not on `selected` as last rendered. */
  onToggle: (value: string) => void
  /** Optional 16×16 svg icon (path in /images) shown before the label. */
  icon?: string
  /** Analytics page name (e.g. 'Training'). When set, turning a value on
   *  records a filter_apply event under this page and the dropdown's title,
   *  and turning it off a filter_remove.
   *  Renamed titles and options keep logging their original names via
   *  lib/filter-tracking, so history stays in one line. */
  trackingPage?: string
  /** Record this filter under another name than its title, to tell apart two
   *  filters on one page that share a title. */
  trackingGroup?: string
  /** Show a search box above the options that narrows them as you type.
   *  For long lists; off by default. With a mouse, the box is ready to
   *  type in as the list opens; on a touch screen the visitor taps it
   *  first, so the keyboard doesn't cover the list. */
  searchable?: boolean
  /** Cap the option list at this many pixels tall and scroll inside it.
   *  For long lists; off by default. */
  maxListHeight?: number
  /** Show the options in a box that is always open, with no pill to click.
   *  The title isn't shown; screen readers still hear it. For a filter that
   *  has room to stay open, like the one on the communities map. */
  alwaysOpen?: boolean
  /** Draw a line above this option, to set the ones from here down apart from
   *  the ones above, where a list holds two different kinds of thing. */
  dividerBefore?: string
  /** Give the pill a lighter border while it is on. For one over the map,
   *  whose land is the color the pill turns. */
  lightBorder?: boolean
}

// A single pill-shaped filter that opens a checkbox popover. Used in the
// horizontal FilterBar on the data-driven sub-pages.
export default function FilterDropdown({
  title,
  options,
  selected,
  counts,
  onToggle,
  icon,
  trackingPage,
  trackingGroup,
  searchable,
  maxListHeight,
  alwaysOpen,
  dividerBefore,
  lightBorder,
}: FilterDropdownProps) {
  const [query, setQuery] = useState('')

  const needle = query.trim().toLowerCase()
  const visibleOptions = needle
    ? options.filter(option => option.toLowerCase().includes(needle))
    : options

  const label =
    selected.length === 0
      ? title
      : selected.length === 1
        ? `${title}: ${selected[0]}`
        : `${title}: ${selected[0]} +${selected.length - 1}`

  const toggle = (option: string) => {
    if (trackingPage) {
      const group = trackedFilterGroup(trackingPage, trackingGroup ?? title)
      const value = trackedFilterValue(trackingPage, group, option)
      if (selected.includes(option))
        trackFilterRemove(trackingPage, group, value)
      else trackFilterApply(trackingPage, group, value)
    }
    onToggle(option)
  }

  const list = (
    <div
      className={`flex flex-col gap-16px${maxListHeight ? ` ${styles.scrollList}` : ''}`}
      style={maxListHeight ? { maxHeight: maxListHeight } : undefined}
    >
      {searchable && visibleOptions.length === 0 && (
        <p className="paragraph-small color-teal-grey-300">Nothing found.</p>
      )}
      {visibleOptions.map((option, i) => (
        <Fragment key={option}>
          {option === dividerBefore && i > 0 && <div className="divider" />}
          <label
            className={`flex items-center gap-8px cursor-pointer ${styles.option}`}
          >
            <Checkbox
              checked={selected.includes(option)}
              onChange={() => toggle(option)}
            />
            <span className="paragraph-small color-white">
              {option}
              <span className="paragraph-xs color-teal-grey-300 margin-left-4px">
                {' '}
                ({counts[option] || 0})
              </span>
            </span>
          </label>
        </Fragment>
      ))}
    </div>
  )

  if (alwaysOpen)
    return (
      <div
        role="group"
        aria-label={title}
        className={`${styles.box} border-plus-fill drop-shadow-dark`}
      >
        {list}
      </div>
    )

  return (
    <FilterPopover
      label={label}
      active={selected.length > 0}
      // The × unticks every value, each recorded as unticking it would be.
      onClear={() => selected.forEach(toggle)}
      icon={icon}
      lightBorder={lightBorder}
      // Each opening starts from the full list. (A search changes the
      // popover's width; <Popover> re-fits itself to the screen.)
      onOpen={() => setQuery('')}
    >
      {searchable && (
        <SearchBar
          value={query}
          onChange={setQuery}
          placeholder="Search"
          aria-label={`Search ${title.toLowerCase()} options`}
          // The popover is teal itself.
          variant="teal-alt"
          className="margin-bottom-16px"
          // <Popover> focuses it once the list is in place, mouse only.
          data-autofocus
        />
      )}
      {list}
    </FilterPopover>
  )
}
