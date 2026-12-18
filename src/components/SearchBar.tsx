'use client'

import type { ComponentPropsWithoutRef, KeyboardEvent, RefObject } from 'react'
import { useRef } from 'react'
import TextField from '@/components/TextField'

// Touch devices show an on-screen keyboard; we use this to adjust focus
// behavior so we don't summon or trap that keyboard. Desktop is left as-is.
const isTouchDevice = () =>
  typeof window !== 'undefined' &&
  window.matchMedia('(pointer: coarse)').matches

interface SearchBarProps extends Omit<
  ComponentPropsWithoutRef<'input'>,
  'value' | 'onChange' | 'size'
> {
  value: string
  onChange: (value: string) => void
  /** Also its name for screen readers, unless there's an aria-label. */
  placeholder: string
  inputRef?: RefObject<HTMLInputElement | null>
  /** As on <TextField>. */
  variant?: 'teal' | 'teal-alt'
  size?: 'default' | 'small'
  icon?: string
  /** Classes on the field's wrapper. */
  className?: string
}

/* A <TextField> that searches as it's typed in: a × clears it, and so does
   ESC. */
export default function SearchBar({
  value,
  onChange,
  placeholder,
  maxLength = 256,
  inputRef,
  'aria-label': ariaLabel = placeholder,
  ...fieldProps
}: SearchBarProps) {
  const fallbackInputRef = useRef<HTMLInputElement>(null)
  const resolvedInputRef = inputRef ?? fallbackInputRef

  const clearSearch = () => {
    onChange('')
    // On desktop, keep the cursor in the box so the user can keep typing. On
    // touch devices we skip refocusing: the clear button stays visible after
    // the field has blurred, so refocusing would pop the on-screen keyboard
    // back up when the user is just clearing to browse. (A field still focused
    // mid-typing stays focused either way: <TextField>'s clear button never
    // takes the focus.)
    if (!isTouchDevice()) {
      resolvedInputRef.current?.focus()
    }
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    // The search filters live, so there's nothing to submit. On touch devices,
    // pressing the keyboard's return/search key blurs the input to dismiss the
    // on-screen keyboard. Desktop keeps the cursor in place.
    if (event.key === 'Enter' && isTouchDevice()) {
      resolvedInputRef.current?.blur()
    } else if (event.key === 'Escape') {
      // Clear the search but keep the cursor in the box.
      event.preventDefault()
      onChange('')
    }
  }

  return (
    <TextField
      {...fieldProps}
      aria-label={ariaLabel}
      inputRef={resolvedInputRef}
      placeholder={placeholder}
      maxLength={maxLength}
      value={value}
      onChange={event => onChange(event.target.value)}
      onKeyDown={handleKeyDown}
      clear={{ label: 'Clear search', onClick: clearSearch }}
    />
  )
}
