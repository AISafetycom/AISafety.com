'use client'

import { useId, type SelectHTMLAttributes } from 'react'
import Field, {
  boxAria,
  boxClass,
  join,
  typeClass,
  type FieldProps,
  type Labelled,
} from '@/components/Field'
import styles from './Select.module.css'

/* A select menu: one choice from a short, fixed list, with nothing to type.
   It looks like a <TextField> and takes the same label, variant, size, helper,
   error, success and notice. The list that opens is the browser's own.

     <Select label="Which page?" options={['Events', …]} />

   For a box that's typed in and lists what matches, use <TextField
   suggestions>. To filter a page's listings, use <FilterDropdown>. */

export type SelectProps = Labelled &
  FieldProps & {
    size?: 'default' | 'small'
    options: readonly string[]
    /** The first, empty choice. Default "Select…". */
    placeholder?: string
  } & Omit<SelectHTMLAttributes<HTMLSelectElement>, 'className' | 'size'>

export default function Select({
  label,
  optional,
  variant,
  size,
  helper,
  error,
  success,
  notice,
  className,
  options,
  placeholder = 'Select…',
  ...rest
}: SelectProps & { label?: FieldProps['helper'] }) {
  const ownId = useId()
  const id = rest.id ?? ownId
  return (
    <Field
      {...{ id, label, optional, helper, error, success, notice, className }}
      disabled={rest.disabled}
    >
      <select
        {...rest}
        {...boxAria(
          id,
          { error, success, notice, helper },
          rest['aria-describedby']
        )}
        id={id}
        className={join(
          typeClass(size),
          'cursor-pointer',
          boxClass({ variant, size, error, success }),
          styles.select
        )}
      >
        <option value="">{placeholder}</option>
        {options.map(o => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    </Field>
  )
}
