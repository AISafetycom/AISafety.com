import type { ReactNode } from 'react'
import Icon from '@/components/Icon'
import styles from './TextField.module.css'

/* What every form field has around its box: the label above it, and the error,
   success, notice and helper lines and the character count under it. <TextField> and
   <Select> are built on this. Use those on a page, not this. */

export type Labelled =
  /** Shown above the box, and read out for it. */
  | { label: ReactNode }
  /** No label to see, so the box needs a name for screen readers. */
  | { label?: never; 'aria-label': string }
  /** The label is a <label> elsewhere on the page: its id. */
  | { label?: never; 'aria-labelledby': string }

export interface FieldProps {
  /** Adds "(optional)" after the label, or this text in its place. */
  optional?: boolean | string
  variant?: 'teal' | 'teal-alt'
  /** A line of help under the box. */
  helper?: ReactNode
  /** Shown under the box in red; the box is marked invalid. It can hold a link
   *  to what to do instead. */
  error?: ReactNode
  /** Shown under the box in green. An error wins over it. */
  success?: string
  /** Something worth knowing that isn't wrong, shown under the box in white: a
   *  suggested listing that looks like one already on the page. The box itself
   *  doesn't change. An error or a success wins over it. */
  notice?: ReactNode
  /** Classes on the field's wrapper, e.g. its place in a grid. */
  className?: string
}

export function join(...classes: (string | false | undefined)[]) {
  return classes.filter(Boolean).join(' ')
}

/** Text type goes on the element that's typed in or picked from. */
export function typeClass(size: 'default' | 'small' | undefined) {
  return size === 'small' ? 'paragraph-xs' : 'paragraph-small'
}

/** The box's fill, border, size and ring. */
export function boxClass({
  variant,
  size,
  error,
  success,
  dropping,
}: FieldProps & { size?: 'default' | 'small'; dropping?: boolean }) {
  return join(
    'border-plus-fill color-white',
    styles.box,
    size === 'small' && styles.small,
    variant === 'teal-alt' && styles.tealAlt,
    dropping
      ? styles.dragging
      : error
        ? styles.error
        : success && styles.success
  )
}

/** Marks the box invalid, and ties the lines under it to it for screen
 *  readers. */
export function boxAria(
  id: string,
  { error, success, notice, helper }: FieldProps,
  describedBy?: string,
  counted = false
) {
  const ids = join(
    describedBy,
    error || success || notice ? `${id}-message` : undefined,
    helper ? `${id}-helper` : undefined,
    counted && `${id}-count`
  )
  return {
    ...(error && { 'aria-invalid': true }),
    ...(ids && { 'aria-describedby': ids }),
  }
}

export default function Field({
  id,
  label,
  optional,
  helper,
  error,
  success,
  notice,
  className,
  disabled,
  count,
  children,
}: Omit<FieldProps, 'variant'> & {
  /** The box's id. */
  id: string
  label?: ReactNode
  disabled?: boolean
  /** The characters typed so far, and the most it takes. */
  count?: { length: number; limit: number }
  /** The box. */
  children: ReactNode
}) {
  const message = error || success || notice
  const color = error
    ? 'color-red-300'
    : success
      ? 'color-green-300'
      : 'color-white'
  return (
    <div
      className={join(
        'flex flex-col gap-8px',
        styles.field,
        disabled && `opacity-50 ${styles.disabled}`,
        className
      )}
    >
      {label && (
        <label className="paragraph-xs-bold color-white" htmlFor={id}>
          {label}
          {optional && (
            <>
              {' '}
              <em className="paragraph-xs color-teal-grey-300">
                {typeof optional === 'string' ? optional : '(optional)'}
              </em>
            </>
          )}
        </label>
      )}
      <div className={`flex ${styles.control}`}>{children}</div>
      {message && (
        <p
          id={`${id}-message`}
          // Read out as it appears.
          role={error ? 'alert' : 'status'}
          className={`flex items-start gap-4px paragraph-xs ${color}`}
        >
          <span className={`flex items-center ${styles.messageIcon}`}>
            <Icon
              src={
                error
                  ? '/images/icons/exclamation.svg'
                  : success
                    ? '/images/icons/check-in-circle.svg'
                    : '/images/icons/info.svg'
              }
            />
          </span>
          {/* One piece, so the words around a notice's link stay in line. */}
          <span>{message}</span>
        </p>
      )}
      {(helper || count) && (
        <div
          className={`flex items-start gap-8px color-teal-grey-300 ${helper ? 'justify-between' : 'justify-end'}`}
        >
          {helper && (
            <p id={`${id}-helper`} className="paragraph-xs">
              {helper}
            </p>
          )}
          {count && (
            <p id={`${id}-count`} className={`paragraph-xs ${styles.count}`}>
              <span aria-hidden="true">
                {count.length} / {count.limit}
              </span>
              <span className="visually-hidden">
                {count.length} of {count.limit} characters
              </span>
            </p>
          )}
        </div>
      )}
    </div>
  )
}
