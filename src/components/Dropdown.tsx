'use client'

import type { ReactNode, Ref, RefObject } from 'react'
import { useEffect, useId, useRef, useState } from 'react'
import Checkbox from '@/components/Checkbox'
import Icon from '@/components/Icon'
import ListingLogo from '@/components/ListingLogo'
import Popover from '@/components/Popover'
import SearchBar from '@/components/SearchBar'
import {
  filterOptions,
  nextStartingWith,
  optionLabel,
  type DropdownOption,
} from '@/lib/dropdown-options'
import styles from './Dropdown.module.css'

/* A list of options to pick from, built from the Figma "dropdown" component
   set (file xQcFkuYX4dACj17xRVfDYD, node 11917:18449). It hangs under
   whatever opens it, at the same width: a <Select>, or a <TextField> with
   suggestions. Both bring their own, so a page rarely needs this by itself.
   It goes in the same position: relative element as what opens it.

     <Dropdown open={open} onClose={close} triggerRef={inputRef} label="City"
       options={[{ value: 'London, UK', icon: '/images/icons/pin.svg' }]}
       selected={[city]} onSelect={pick} />

   - size: default (48px rows) or small (40px)
   - multiple: checkboxes, for picking several. Otherwise the picked option
     has a check mark after it.
   - searchable: a search box on top that narrows the list
   - an option's icon or logo goes before its text, its detail under it

   The keyboard's focus stays on the trigger, or in the search box, and the
   arrow keys and Enter work the list from there. */

export type DropdownSize = 'default' | 'small'

interface DropdownListProps {
  /** Called on Escape, Tab, or a press outside. */
  onClose: () => void
  /** What it hangs from: the button or text box that has the focus. */
  triggerRef: RefObject<HTMLElement | null>
  /** Names the list for screen readers. */
  label: string
  options: readonly DropdownOption[]
  /** The values that are picked. */
  selected: readonly string[]
  /** Called with the option that's clicked. With `multiple`, that switches it
   *  on or off. The list stays open until `open` is false. */
  onSelect: (value: string) => void
  size?: DropdownSize
  multiple?: boolean
  searchable?: boolean
  /** Shown when there's nothing to list. It can hold a link to what to do
   *  instead. */
  emptyText?: ReactNode
  /** Everything in the dropdown, e.g. to tell whether the focus is in it. */
  panelRef?: Ref<HTMLDivElement>
  /** The list's id, for the trigger's aria-controls. */
  id?: string
}

export type DropdownProps = DropdownListProps & { open: boolean }

export default function Dropdown({ open, ...list }: DropdownProps) {
  return (
    <Popover
      open={open}
      onClose={list.onClose}
      triggerRef={list.triggerRef}
      matchWidth
      escapeClearsText
    >
      {/* Mounted afresh by each opening, so the search box starts empty. */}
      <DropdownList {...list} />
    </Popover>
  )
}

function DropdownList({
  onClose,
  triggerRef,
  label,
  options,
  selected,
  onSelect,
  size = 'default',
  multiple = false,
  searchable = false,
  emptyText = 'Nothing found.',
  panelRef,
  id,
}: DropdownListProps) {
  const ownId = useId()
  const listId = id ?? ownId
  const searchRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const [query, setQuery] = useState('')
  // The lit row. It starts on what's already picked.
  const [active, setActive] = useState(() =>
    options.findIndex(o => selected.includes(o.value))
  )
  const shown = searchable ? filterOptions(options, query) : options
  const activeId = shown[active] ? `${listId}-${active}` : undefined
  const text = size === 'small' ? 'paragraph-xs' : 'paragraph-small'

  // The keys, on whichever element has the focus. Added again each render, so
  // they always see the list as it is now.
  useEffect(() => {
    const control = searchable ? searchRef.current : triggerRef.current
    if (!control) return
    const isTextBox = control instanceof HTMLInputElement

    const moveTo = (i: number) => {
      setActive(i)
      listRef.current?.children[i]?.scrollIntoView({ block: 'nearest' })
    }
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Tab') {
        // To a link in the line that nothing matches.
        if (!searchable && shown.length === 0) return
        // On to whatever comes after the trigger, not after the list.
        triggerRef.current?.focus()
        onClose()
        return
      }
      if (shown.length === 0 || e.metaKey || e.ctrlKey || e.altKey) return
      const last = shown.length - 1
      if (e.key === 'ArrowDown') moveTo(active >= last ? 0 : active + 1)
      else if (e.key === 'ArrowUp') moveTo(active <= 0 ? last : active - 1)
      else if (e.key === 'Enter' && shown[active]) onSelect(shown[active].value)
      // In a text box, the rest of the keys are for typing.
      else if (isTextBox) return
      else if (e.key === 'Home') moveTo(0)
      else if (e.key === 'End') moveTo(last)
      else if (e.key === ' ') {
        if (shown[active]) onSelect(shown[active].value)
      } else if (e.key.length === 1) {
        const i = nextStartingWith(shown, e.key, active)
        if (i >= 0) moveTo(i)
      } else return
      e.preventDefault()
    }

    // Tells screen readers which row is lit while the focus stays put.
    if (activeId) control.setAttribute('aria-activedescendant', activeId)
    control.addEventListener('keydown', handleKey)
    // Typing in a text box changes what's listed, so no row stays lit. (The
    // search box lights the first match itself.)
    const unlight = () => setActive(-1)
    if (!searchable) control.addEventListener('input', unlight)
    return () => {
      control.removeAttribute('aria-activedescendant')
      control.removeEventListener('keydown', handleKey)
      control.removeEventListener('input', unlight)
    }
  })

  return (
    <div ref={panelRef} className={`flex flex-col ${styles.panel}`}>
      {searchable && (
        <div className="padding-top-8px padding-left-8px padding-right-8px">
          <SearchBar
            size={size}
            icon="/images/icons/magnifying-glass.svg"
            inputRef={searchRef}
            value={query}
            onChange={value => {
              setQuery(value)
              setActive(value.trim() ? 0 : -1)
            }}
            placeholder="Search"
            aria-label={`Search ${label}`}
            role="combobox"
            aria-autocomplete="list"
            aria-expanded
            aria-controls={listId}
            autoComplete="off"
            data-autofocus
          />
        </div>
      )}
      <div
        ref={listRef}
        id={listId}
        role="listbox"
        aria-label={label}
        aria-multiselectable={multiple || undefined}
        hidden={shown.length === 0}
        className={styles.list}
        onMouseLeave={() => setActive(-1)}
      >
        {shown.map((option, i) => {
          const picked = selected.includes(option.value)
          return (
            <div
              // The same name can be listed twice, on different pages.
              key={`${option.value}\n${option.detail ?? ''}`}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={picked}
              className={`flex items-center gap-8px cursor-pointer color-white ${text} ${styles.option}${
                size === 'small' ? ` ${styles.small}` : ''
              }${i === active ? ` ${styles.active}` : ''}`}
              // Keeps the focus where it is.
              onMouseDown={e => e.preventDefault()}
              // Move, not enter: scrolling with the arrow keys slides rows
              // under a still pointer, which shouldn't light them.
              onMouseMove={() => setActive(i)}
              onClick={() => onSelect(option.value)}
            >
              {multiple && (
                // Only shows the state: the row is what's clicked and what
                // screen readers read.
                <span inert className="flex">
                  <Checkbox checked={picked} readOnly hovered={i === active} />
                </span>
              )}
              {option.icon && (
                <Icon src={option.icon} className="color-teal-grey-300" />
              )}
              {option.logo !== undefined && (
                <ListingLogo title={optionLabel(option)} logo={option.logo} />
              )}
              <span className="flex flex-col">
                <span>{optionLabel(option)}</span>
                {option.detail && (
                  <span className="paragraph-xs color-teal-grey-300">
                    {option.detail}
                  </span>
                )}
              </span>
              {picked && !multiple && (
                <Icon
                  src="/images/icons/check-in-circle.svg"
                  className="color-teal-400"
                />
              )}
            </div>
          )
        })}
      </div>
      {shown.length === 0 && (
        <p
          role="status"
          className={`color-teal-grey-300 padding-top-12px padding-bottom-12px padding-left-16px padding-right-16px ${text}`}
          // Keeps the focus in the text box, so it doesn't close before a
          // click on a link in here lands.
          onMouseDown={e => e.preventDefault()}
          // It stays while the link's new tab is in front, so the focus is
          // still on the link when they come back.
          onBlur={e => {
            if (document.activeElement !== e.target) onClose()
          }}
        >
          {emptyText}
        </p>
      )}
    </div>
  )
}
