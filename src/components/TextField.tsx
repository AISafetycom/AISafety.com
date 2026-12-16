'use client'

import type {
  ComponentPropsWithRef,
  InputHTMLAttributes,
  ReactNode,
  Ref,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from 'react'
import {
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import Button from '@/components/Button'
import Icon from '@/components/Icon'
import ListingLogo from '@/components/ListingLogo'
import { matchSuggestions, type Suggestion } from '@/lib/suggestions'
import styles from './TextField.module.css'

/* A form field: its label, the box, and the lines under it. Built from the
   Figma "Text inputs / Pill" and "Text area" component sets (file
   xQcFkuYX4dACj17xRVfDYD, nodes 11770:14375 and 11789:15317). Prop names
   mirror the Figma properties so design and code use the same words:

     Style                    → variant         teal | teal-alt (on a card or
                                                popover, where teal would
                                                disappear)
     Size                     → size            default (48px) | small (40px)
     Icons                    → icon, iconPosition   left | right
     Button                   → button          the round button inside the box
     (not in Figma)           → clear           a × that shows once there's text
     (not in Figma)           → tags            picked values, before the text
     (not in Figma)           → actions         buttons at the end of a text
                                                area that starts one line tall
     Label                    → label, or an aria-label for a box without one
     Helper text              → helper
     Character limit          → characterLimit  stops typing there, and counts
     Completed with error     → error           the message
     Completed with success   → success         the message
     Inactive                 → disabled
     Hover, focus             → nothing to pass

     <TextField label="Email" type="email" icon="/images/icons/mail.svg"
       button={{ label: 'Subscribe', type: 'submit' }} />
     <TextField as="textarea" label="What's wrong?" characterLimit={2000} />
     <TextField as="select" label="Which page?" options={['Events', …]} />
     <TextField label="Which listing?" suggestions={[{ value: 'ARENA' }, …]}
       onSuggestion={pick} />

   A text area grows with what's typed instead of scrolling. A text box with
   suggestions lists the ones that match what's typed under it, as the
   /events "Find events near you" box does; the arrow keys and Enter or a
   click pick one. */

type Labelled =
  /** Shown above the box, and read out for it. */
  | { label: ReactNode }
  /** No label to see, so the box needs a name for screen readers. */
  | { label?: never; 'aria-label': string }

interface Common {
  /** Adds "(optional)" after the label, or this text in its place. */
  optional?: boolean | string
  variant?: 'teal' | 'teal-alt'
  /** A line of help under the box. */
  helper?: ReactNode
  /** Shown under the box in red; the box is marked invalid. */
  error?: string
  /** Shown under the box in green. An error wins over it. */
  success?: string
  /** Classes on the field's wrapper, e.g. its place in a grid. */
  className?: string
}

/** The round button at the right end of a text box. */
interface FieldButton {
  /** Read out for it, and its tooltip. */
  label: string
  /** A 24px shape in /images/icons/. Default: the right arrow. */
  icon?: string
  /** 'submit' sends the form the box is in. Default 'button'. */
  type?: 'button' | 'submit'
  onClick?: () => void
  /** Spins while something is on its way. */
  loading?: boolean
}

/** The × at the right end of a text box, there once it holds something. */
interface FieldClear {
  /** Read out for it, and its tooltip. */
  label: string
  onClick: () => void
}

/** Values already picked, each in a pill with a × (the cities in "Find events
 *  near you"). The box grows as they fill more rows. */
interface FieldTags {
  values: readonly string[]
  onRemove: (value: string) => void
}

interface InputBoxProps {
  variant?: 'teal' | 'teal-alt'
  size?: 'default' | 'small'
  /** A 16px shape in /images/icons/. */
  icon?: string
  /** Which end of the box the icon sits at. Default 'left'. */
  iconPosition?: 'left' | 'right'
  button?: FieldButton
  clear?: FieldClear
  tags?: FieldTags
}

type InputField = Common &
  InputBoxProps & {
    as?: 'input'
    /** The <input> itself, e.g. to put the cursor in it. */
    inputRef?: Ref<HTMLInputElement>
    /** The most characters it takes, counted under the box ("16 / 100"). */
    characterLimit?: number
    /** Shown under the box as it's typed in, the ones that match. */
    suggestions?: readonly Suggestion[]
    /** Called with a suggestion's value when one is picked. */
    onSuggestion?: (value: string) => void
    /** Shown in the list when something is typed and nothing matches. */
    noSuggestions?: string
  } & Omit<InputHTMLAttributes<HTMLInputElement>, 'className' | 'size'>

type TextAreaField = Common & {
  as: 'textarea'
  /** The <textarea> itself, e.g. to put the cursor in it. */
  inputRef?: Ref<HTMLTextAreaElement>
  /** Buttons at the right end, e.g. a <Button size="fill">. The text area then
   *  starts one line tall, in the pill, and scrolls once it's a few lines
   *  (the chatbot's message box). */
  actions?: ReactNode
  /** The most characters it takes, counted under the box ("16 / 2000"). */
  characterLimit?: number
} & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'className'>

type SelectField = Common & {
  as: 'select'
  size?: 'default' | 'small'
  options: readonly string[]
  /** The first, empty choice. Default "Select…". */
  placeholder?: string
} & Omit<SelectHTMLAttributes<HTMLSelectElement>, 'className' | 'size'>

export type TextFieldProps = Labelled &
  (InputField | TextAreaField | SelectField)

/** Grow a text area to fit its text and its own border. One that isn't shown
 *  yet measures 0, and keeps its starting height. */
function grow(el: HTMLTextAreaElement) {
  el.style.height = 'auto'
  if (el.scrollHeight === 0) return
  el.style.height = `${el.scrollHeight + el.offsetHeight - el.clientHeight}px`
}

// The field's own props; everything else goes on the box. A dropdown's
// placeholder is its first, empty choice; a text box's is the box's own.
const OWN_PROPS = [
  'as',
  'label',
  'optional',
  'variant',
  'size',
  'icon',
  'iconPosition',
  'button',
  'clear',
  'tags',
  'actions',
  'inputRef',
  'helper',
  'characterLimit',
  'error',
  'success',
  'className',
  'options',
  'suggestions',
  'onSuggestion',
  'noSuggestions',
] as const

function boxAttributes(props: TextFieldProps): Record<string, unknown> {
  const rest: Record<string, unknown> = { ...props }
  for (const key of OWN_PROPS) delete rest[key]
  if (props.as === 'select') delete rest.placeholder
  return rest
}

function join(...classes: (string | false | undefined)[]) {
  return classes.filter(Boolean).join(' ')
}

export default function TextField(props: TextFieldProps) {
  const ownId = useId()
  const areaRef = useRef<HTMLTextAreaElement>(null)
  // A text area fits its text as it first shows and whenever its value
  // changes from outside (a saved draft coming back), not only as it's typed.
  useLayoutEffect(() => {
    if (areaRef.current) grow(areaRef.current)
  }, [props.value])
  useImperativeHandle(
    props.as === 'textarea' ? props.inputRef : undefined,
    () => areaRef.current as HTMLTextAreaElement
  )
  // For the count under a box that keeps its own value (no `value` prop).
  const [typed, setTyped] = useState(String(props.defaultValue ?? '').length)

  const { label, optional, variant, helper, error, success, className } = props
  const size = props.as === 'textarea' ? 'default' : props.size
  const limit = props.as === 'select' ? undefined : props.characterLimit
  const length = props.value === undefined ? typed : String(props.value).length
  const id = props.id ?? ownId
  const message = error || success
  const messageId = `${id}-message`
  const helperId = `${id}-helper`
  const countId = `${id}-count`
  const describedBy = join(
    props['aria-describedby'],
    message && messageId,
    helper ? helperId : undefined,
    limit !== undefined && countId
  )
  const attributes = {
    ...boxAttributes(props),
    id,
    ...(limit !== undefined && { maxLength: limit }),
    ...(error && { 'aria-invalid': true }),
    ...(describedBy && { 'aria-describedby': describedBy }),
  }
  // Text type goes on the element that's typed in.
  const typeClass = size === 'small' ? 'paragraph-xs' : 'paragraph-small'
  const boxClass = join(
    'border-plus-fill color-white',
    styles.box,
    size === 'small' && styles.small,
    variant === 'teal-alt' && styles.tealAlt,
    error ? styles.error : success && styles.success
  )

  let box: ReactNode
  if (props.as === 'textarea') {
    const { onInput, actions } = props
    const areaAttributes: ComponentPropsWithRef<'textarea'> = {
      ...attributes,
      ref: areaRef,
      onInput: e => {
        grow(e.currentTarget)
        setTyped(e.currentTarget.value.length)
        onInput?.(e)
      },
    }
    box = actions ? (
      <InputBox className={boxClass} actions={actions}>
        <textarea
          rows={1}
          {...areaAttributes}
          className={join(
            typeClass,
            'padding-top-8px padding-bottom-8px',
            styles.input,
            styles.oneLine
          )}
        />
      </InputBox>
    ) : (
      <textarea
        {...areaAttributes}
        className={join(typeClass, boxClass, styles.textarea)}
      />
    )
  } else if (props.as === 'select') {
    const { options, placeholder = 'Select…' } = props
    box = (
      <select
        {...(attributes as SelectHTMLAttributes<HTMLSelectElement>)}
        className={join(typeClass, 'cursor-pointer', boxClass, styles.select)}
      >
        <option value="">{placeholder}</option>
        {options.map(o => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    )
  } else {
    const { onInput } = props
    const inputAttributes: ComponentPropsWithRef<'input'> = {
      type: 'text',
      ...attributes,
      ref: props.inputRef,
      className: `${typeClass} ${styles.input}`,
      onInput: e => {
        setTyped(e.currentTarget.value.length)
        onInput?.(e)
      },
    }
    const inBox = (input: ReactNode) => (
      <InputBox
        className={boxClass}
        variant={variant}
        icon={props.icon}
        iconPosition={props.iconPosition}
        button={props.button}
        clear={
          length > 0 || props.tags?.values.length ? props.clear : undefined
        }
        tags={props.tags}
        disabled={props.disabled}
      >
        {input}
      </InputBox>
    )
    box = props.suggestions ? (
      <SuggestingInput
        attributes={inputAttributes}
        inBox={inBox}
        suggestions={props.suggestions}
        onSuggestion={props.onSuggestion}
        noSuggestions={props.noSuggestions}
      />
    ) : (
      inBox(<input {...inputAttributes} />)
    )
  }

  return (
    <div
      className={join(
        'flex flex-col gap-8px',
        props.disabled && `opacity-50 ${styles.disabled}`,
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
      <div className={`flex ${styles.control}`}>{box}</div>
      {message && (
        <p
          id={messageId}
          // Read out as it appears.
          role={error ? 'alert' : 'status'}
          className={`flex items-start gap-4px paragraph-xs ${error ? 'color-red-300' : 'color-green-300'}`}
        >
          <span className={`flex items-center ${styles.messageIcon}`}>
            <Icon
              src={
                error
                  ? '/images/icons/exclamation.svg'
                  : '/images/icons/check-in-circle.svg'
              }
            />
          </span>
          {message}
        </p>
      )}
      {(helper || limit !== undefined) && (
        <div
          className={`flex items-start gap-8px color-teal-grey-300 ${helper ? 'justify-between' : 'justify-end'}`}
        >
          {helper && (
            <p id={helperId} className="paragraph-xs">
              {helper}
            </p>
          )}
          {limit !== undefined && (
            <p id={countId} className={`paragraph-xs ${styles.count}`}>
              <span aria-hidden="true">
                {length} / {limit}
              </span>
              <span className="visually-hidden">
                {length} of {limit} characters
              </span>
            </p>
          )}
        </div>
      )}
    </div>
  )
}

/** The pill around an <input>, or around a one-line text area with actions:
 *  the icon, the box that's typed in, and its buttons. */
function InputBox({
  className,
  variant,
  icon,
  iconPosition = 'left',
  button,
  clear,
  tags,
  actions,
  disabled,
  children,
}: InputBoxProps & {
  className: string
  actions?: ReactNode
  disabled?: boolean
  children: ReactNode
}) {
  // With tags the box can be several rows tall: what's beside them stays level
  // with the first row.
  const beside = (el: ReactNode) =>
    el && tags ? (
      <span className={`flex items-center ${styles.firstRow}`}>{el}</span>
    ) : (
      el
    )
  const iconEl = beside(
    icon && <Icon src={icon} className="color-teal-grey-300" />
  )
  return (
    <div
      className={join(
        'flex gap-8px padding-left-16px',
        tags ? 'items-start' : actions ? 'items-end' : 'items-center',
        // The × then lines up with where a right icon sits.
        clear ? 'padding-right-8px' : 'padding-right-16px',
        className,
        styles.row,
        tags && styles.tagged,
        Boolean(actions) && styles.withActions,
        Boolean(button || actions) && styles.snugEnd
      )}
      // A click on the pill's padding or its icon goes to the box that's typed
      // in, without taking the focus off it first.
      onMouseDown={e => {
        if ((e.target as Element).closest('input, textarea, button')) return
        e.preventDefault()
        e.currentTarget
          .querySelector<HTMLElement>('input:not([hidden]), textarea')
          ?.focus()
      }}
    >
      {iconPosition === 'left' && iconEl}
      {tags ? (
        <div
          className={`flex flex-wrap items-center gap-8px padding-top-4px padding-bottom-4px ${styles.tags}`}
        >
          {tags.values.map(value => (
            <span
              key={value}
              className={`flex items-center padding-left-12px paragraph-xs ${variant === 'teal-alt' ? 'bg-teal-750' : 'bg-teal-800'} ${styles.tag}`}
            >
              {value}
              <Button
                variant="clear"
                size="xs"
                icon="/images/icons/x-small.svg"
                iconSize={12}
                iconPosition="only"
                aria-label={`Remove ${value}`}
                tooltip="Remove"
                onMouseDown={e => e.preventDefault()}
                onClick={() => tags.onRemove(value)}
                disabled={disabled}
              />
            </span>
          ))}
          {children}
        </div>
      ) : (
        children
      )}
      {iconPosition === 'right' && iconEl}
      {beside(
        clear && (
          <Button
            variant="clear"
            size="xs"
            icon="/images/icons/x.svg"
            iconPosition="only"
            aria-label={clear.label}
            // Leaves the cursor where it is.
            onMouseDown={e => e.preventDefault()}
            onClick={clear.onClick}
            disabled={disabled}
          />
        )
      )}
      {actions && (
        <div className={`flex items-center gap-4px ${styles.actions}`}>
          {actions}
        </div>
      )}
      {button && (
        <Button
          // The other teal, so it stands out from the box.
          variant={variant === 'teal-alt' ? 'teal' : 'teal-alt'}
          size="fill"
          icon={button.icon ?? '/images/icons/arrow-right-large.svg'}
          iconPosition="only"
          aria-label={button.label}
          type={button.type}
          onClick={button.onClick}
          loading={button.loading}
          disabled={disabled}
        />
      )}
    </div>
  )
}

/** A text box with its suggestions in a list under it (a combobox). The
 *  list shows while the box has focus and some suggestions match; the arrow
 *  keys move through it, and Enter or a click picks one. */
function SuggestingInput({
  attributes,
  inBox,
  suggestions,
  onSuggestion,
  noSuggestions,
}: {
  attributes: ComponentPropsWithRef<'input'>
  /** Puts the input in its pill. */
  inBox: (input: ReactNode) => ReactNode
  suggestions: readonly Suggestion[]
  onSuggestion?: (value: string) => void
  noSuggestions?: string
}) {
  const listId = useId()
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const typed = String(attributes.value ?? '')
  const matches = open ? matchSuggestions(suggestions, typed) : []
  // Once the box holds exactly the one suggestion left, the list has
  // nothing more to offer.
  const shown =
    matches.length === 1 &&
    matches[0].value.toLowerCase() === typed.trim().toLowerCase()
      ? []
      : matches
  const none = open && !!noSuggestions && !!typed.trim() && matches.length === 0

  function pick(s: Suggestion) {
    onSuggestion?.(s.value)
    setOpen(false)
    setActive(-1)
  }

  return (
    <>
      {inBox(
        <input
          {...attributes}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={shown.length > 0}
          aria-controls={listId}
          aria-activedescendant={
            shown[active] ? `${listId}-${active}` : undefined
          }
          autoComplete="off"
          onChange={e => {
            attributes.onChange?.(e)
            setOpen(true)
            setActive(-1)
          }}
          onFocus={e => {
            attributes.onFocus?.(e)
            setOpen(true)
          }}
          onBlur={e => {
            attributes.onBlur?.(e)
            setOpen(false)
          }}
          onKeyDown={e => {
            attributes.onKeyDown?.(e)
            if (shown.length === 0) return
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault()
              const step = e.key === 'ArrowDown' ? 1 : -1
              setActive(a => (a + step + shown.length) % shown.length)
            } else if (e.key === 'Enter' && shown[active]) {
              // Picks the suggestion instead of sending the form.
              e.preventDefault()
              pick(shown[active])
            }
          }}
        />
      )}
      {shown.length > 0 && (
        <div
          id={listId}
          role="listbox"
          className={`border-plus-fill drop-shadow-dark ${styles.suggestions}`}
        >
          {shown.map((s, i) => (
            <div
              key={`${s.value}\n${s.detail ?? ''}`}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              className={`flex items-center gap-12px cursor-pointer ${styles.suggestion}${
                i === active ? ` ${styles.suggestionActive}` : ''
              }`}
              // Keeps the focus in the box, so it doesn't close the list
              // before the click lands.
              onPointerDown={e => e.preventDefault()}
              onMouseDown={e => e.preventDefault()}
              onMouseEnter={() => setActive(i)}
              onClick={() => pick(s)}
            >
              {s.logo !== undefined && (
                <ListingLogo title={s.value} logo={s.logo} />
              )}
              <span className="flex flex-col">
                <span className="paragraph-small">{s.value}</span>
                {s.detail && (
                  <span className="paragraph-xs color-teal-grey-300">
                    {s.detail}
                  </span>
                )}
              </span>
            </div>
          ))}
        </div>
      )}
      {none && (
        <div
          className={`border-plus-fill drop-shadow-dark ${styles.suggestions}`}
        >
          <p className="paragraph-small color-teal-grey-300 padding-top-12px padding-bottom-12px padding-left-16px padding-right-16px">
            {noSuggestions}
          </p>
        </div>
      )}
    </>
  )
}
