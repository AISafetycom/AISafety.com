'use client'

import Checkbox from './Checkbox'
import FilterPopover from './FilterPopover'
import SearchBar from './SearchBar'
import { useState, type KeyboardEvent } from 'react'
import { trackFilterApply, trackFilterRemove } from '@/lib/analytics'
import { trackedFilterGroup, trackedFilterValue } from '@/lib/filter-tracking'
import { searchOptions } from '@/lib/option-search'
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
  /** Show a search box above the options that narrows them as you type.
   *  For long lists; off by default. With a mouse, the box is ready to
   *  type in as the list opens; on a touch screen the visitor taps it
   *  first, so the keyboard doesn't cover the list. */
  searchable?: boolean
  /** Other names the search box finds an option by ("England" for UK). */
  searchAliases?: Record<string, string[]>
  /** Cap the option list at this many pixels tall and scroll inside it.
   *  For long lists; off by default. */
  maxListHeight?: number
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
  searchable,
  searchAliases,
  maxListHeight,
}: FilterDropdownProps) {
  const [query, setQuery] = useState('')

  const visibleOptions = searchOptions(options, query, searchAliases)

  const label =
    selected.length === 0
      ? title
      : selected.length === 1
        ? `${title}: ${selected[0]}`
        : `${title}: ${selected[0]} +${selected.length - 1}`

  const toggle = (option: string) => {
    if (trackingPage) {
      const group = trackedFilterGroup(trackingPage, title)
      const value = trackedFilterValue(trackingPage, group, option)
      if (selected.includes(option))
        trackFilterRemove(trackingPage, group, value)
      else trackFilterApply(trackingPage, group, value)
    }
    onToggle(option)
  }

  // The up and down arrows move through the search box and the options, round
  // to the start again at the end, and Enter ticks the option they're on (the
  // browser itself only ticks a checkbox with the space bar).
  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const target = e.target as HTMLInputElement
    if (e.key === 'Enter' && target.type === 'checkbox') {
      e.preventDefault()
      // Once per press, however long it's held.
      if (!e.repeat) target.click()
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const stops = [...e.currentTarget.querySelectorAll('input')]
      const step = e.key === 'ArrowDown' ? 1 : -1
      // The search box's × counts as the box.
      const from = Math.max(stops.indexOf(target), 0)
      const next = stops[(from + step + stops.length) % stops.length]
      // Scrolls just far enough. Left to itself, focus() centers the option
      // on the screen, and the page jumps.
      next.focus({ preventScroll: true })
      next.closest(`.${styles.stop}`)?.scrollIntoView({ block: 'nearest' })
    }
  }

  return (
    <FilterPopover
      label={label}
      active={selected.length > 0}
      // The × unticks every value, each recorded as unticking it would be.
      onClear={() => selected.forEach(toggle)}
      icon={icon}
      // Each opening starts from the full list. (A search changes the
      // popover's width; <Popover> re-fits itself to the screen.)
      onOpen={() => setQuery('')}
    >
      <div onKeyDown={handleKeyDown}>
        {searchable && (
          <SearchBar
            value={query}
            onChange={setQuery}
            placeholder="Search"
            aria-label={`Search options for ${title.toLowerCase()}`}
            // The popover is teal itself.
            variant="teal-alt"
            className={`margin-bottom-16px ${styles.stop}`}
            // <Popover> focuses it once the list is in place, mouse only.
            data-autofocus
          />
        )}
        <div
          className={`flex flex-col gap-16px${maxListHeight ? ` ${styles.scrollList}` : ''}`}
          style={maxListHeight ? { maxHeight: maxListHeight } : undefined}
        >
          {searchable && visibleOptions.length === 0 && (
            <p className="paragraph-small color-teal-grey-300">
              Nothing found.
            </p>
          )}
          {visibleOptions.map(option => (
            <label
              key={option}
              className={`flex items-center gap-8px cursor-pointer ${styles.option} ${styles.stop}`}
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
          ))}
        </div>
      </div>
    </FilterPopover>
  )
}
