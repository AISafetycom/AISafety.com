'use client'

import type { InvalidEvent } from 'react'
import { useCallback, useId, useRef, useState } from 'react'
import Dropdown from '@/components/Dropdown'
import Field, {
  boxAria,
  boxClass,
  join,
  typeClass,
  type FieldProps,
  type Labelled,
} from '@/components/Field'
import Icon from '@/components/Icon'
import { selectionText, type DropdownOption } from '@/lib/dropdown-options'
import styles from './Select.module.css'

/* A select menu: a choice from a fixed list, with nothing to type. Built from
   the Figma "select menu" component set (file xQcFkuYX4dACj17xRVfDYD, node
   11919:19256). It looks like a <TextField> and takes the same label, variant,
   size, helper, error, success and notice. Its list is a <Dropdown>.

     <Select label="Which page?" options={['Events', …]} value={page}
       onChange={setPage} />
     <Select multiple searchable label="Cities"
       options={[{ value: 'London, UK', icon: '/images/icons/pin.svg' }, …]} />

   - multiple: picks several, with checkboxes. The value is then a list.
   - searchable: a search box on top of the list, for a long one
   - an option is its text, or an object to give it an icon or another label

   For a box that's typed in and lists what matches, use <TextField
   suggestions>. To filter a page's listings, use <FilterDropdown>. */

interface Common extends FieldProps {
  size?: 'default' | 'small'
  options: readonly (string | DropdownOption)[]
  /** Shown while nothing is picked. Default "Select…". */
  placeholder?: string
  searchable?: boolean
  /** Its form can't be sent until something is picked. In a form without
   *  noValidate, trying to shows an error here. */
  required?: boolean
  disabled?: boolean
  /** The box's id. */
  id?: string
  'aria-describedby'?: string
  /** Focused when the <Popover> it's in opens. */
  'data-autofocus'?: boolean
}

type Single = {
  multiple?: false
  /** The picked option's value, or '' for none. Left out, the field keeps
   *  track itself, starting from defaultValue. */
  value?: string
  defaultValue?: string
  onChange?: (value: string) => void
}

type Multiple = {
  multiple: true
  value?: readonly string[]
  defaultValue?: readonly string[]
  onChange?: (value: string[]) => void
}

export type SelectProps = Labelled & Common & (Single | Multiple)

const toList = (value: string | readonly string[] | undefined) =>
  typeof value === 'string' ? (value ? [value] : []) : (value ?? [])

export default function Select(props: SelectProps) {
  const {
    label,
    optional,
    variant,
    size,
    helper,
    success,
    notice,
    className,
    placeholder = 'Select…',
    searchable,
    required,
    disabled,
  } = props
  const ownId = useId()
  const id = props.id ?? ownId
  const listId = `${id}-list`
  const boxRef = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const close = useCallback(() => setOpen(false), [])
  const [own, setOwn] = useState(() => toList(props.defaultValue))
  // Set when its form was sent with nothing picked.
  const [missing, setMissing] = useState(false)

  const options = props.options.map(o =>
    typeof o === 'string' ? { value: o } : o
  )
  const selected = props.value === undefined ? own : toList(props.value)
  const text = selectionText(options, selected)
  const error =
    props.error ||
    (missing && selected.length === 0 ? 'Choose an option.' : undefined)
  const quiet =
    variant === 'teal-alt' ? styles.quietOnAlt : 'color-teal-grey-500'
  const ariaLabel = 'aria-label' in props ? props['aria-label'] : undefined
  const ariaLabelledBy =
    'aria-labelledby' in props ? props['aria-labelledby'] : undefined

  function pick(value: string) {
    if (props.multiple) {
      const next = selected.includes(value)
        ? selected.filter(v => v !== value)
        : [...selected, value]
      setOwn(next)
      props.onChange?.(next)
      return
    }
    setOwn([value])
    props.onChange?.(value)
    close()
    boxRef.current?.focus()
  }

  // Its own error in place of the browser's bubble. When it's the first field
  // to fix, it gets the focus, after the browser has moved it to the first
  // field that uses the bubble.
  function showMissing(e: InvalidEvent<HTMLSelectElement>) {
    e.preventDefault()
    setMissing(true)
    const first = e.currentTarget.form?.querySelector(
      'input:invalid, select:invalid, textarea:invalid'
    )
    if (first === e.currentTarget) setTimeout(() => boxRef.current?.focus())
  }

  return (
    <Field
      {...{ id, label, optional, helper, error, success, notice, className }}
      disabled={disabled}
    >
      <button
        ref={boxRef}
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-required={required || undefined}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        {...boxAria(
          id,
          { error, success, notice, helper },
          props['aria-describedby']
        )}
        data-autofocus={props['data-autofocus']}
        disabled={disabled}
        className={join(
          typeClass(size),
          'flex items-center gap-8px padding-left-16px padding-right-16px cursor-pointer',
          boxClass({ variant, size, error, success }),
          styles.box
        )}
        onClick={e => {
          // Safari doesn't focus a button that's clicked, and the list's keys
          // only work while this has the focus.
          e.currentTarget.focus()
          setOpen(o => !o)
        }}
        onKeyDown={e => {
          // While it's open the Dropdown handles the keys, and has already
          // taken (prevented) any that closed it.
          if (open || e.defaultPrevented) return
          if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) {
            e.preventDefault()
            setOpen(true)
          }
        }}
        // Some browsers click a button as the space bar comes up, which would
        // undo what pressing it did.
        onKeyUp={e => {
          if (e.key === ' ') e.preventDefault()
        }}
      >
        <span className={join(styles.value, !text && quiet)}>
          {text || placeholder}
        </span>
        <Icon
          src="/images/icons/chevron-down-small.svg"
          size={12}
          className={`${quiet} ${styles.chevron}`}
        />
      </button>
      {required && (
        // Out of sight: makes the form's own check cover this field.
        <select
          className="visually-hidden"
          aria-hidden="true"
          tabIndex={-1}
          required
          value={selected[0] ?? ''}
          onChange={() => {}}
          onInvalid={showMissing}
        >
          <option value="" />
          {selected[0] && <option value={selected[0]} />}
        </select>
      )}
      <Dropdown
        open={open}
        onClose={close}
        triggerRef={boxRef}
        id={listId}
        label={typeof label === 'string' ? label : (ariaLabel ?? 'Options')}
        options={options}
        selected={selected}
        onSelect={pick}
        size={size}
        multiple={props.multiple}
        searchable={searchable}
      />
    </Field>
  )
}
