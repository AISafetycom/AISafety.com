'use client'

import type {
  ComponentPropsWithRef,
  InputHTMLAttributes,
  ReactNode,
  Ref,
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
import Tag from '@/components/Tag'
import Field, {
  boxAria,
  boxClass,
  join,
  typeClass,
  type FieldProps,
  type Labelled,
} from '@/components/Field'
import Icon from '@/components/Icon'
import ListingLogo from '@/components/ListingLogo'
import { matchSuggestions, type Suggestion } from '@/lib/suggestions'
import styles from './TextField.module.css'

/* Anything that's typed in: its label, the box, and the lines under it. Built from the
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
     (not in Figma)           → suggestions     a dropdown of what matches
     (not in Figma)           → tags            picked values, before the text
     (not in Figma)           → actions         buttons at the end of a text
                                                area that starts one line tall
     Label                    → label, or an aria-label for a box without one,
                                or aria-labelledby when it's elsewhere
     Helper text              → helper
     Character limit          → characterLimit  stops typing there, and counts
     Completed with error     → error           the message
     Completed with success   → success         the message
     (not in Figma)           → notice          a message that isn't an error
     Inactive                 → disabled
     Hover, focus             → nothing to pass

     <TextField label="Email" type="email" icon="/images/icons/mail.svg"
       button={{ label: 'Subscribe', type: 'submit' }} />
     <TextField as="textarea" label="What's wrong?" characterLimit={2000} />
     <TextField label="Which listing?" suggestions={[{ value: 'ARENA' }, …]}
       onSuggestion={pick} />

   A text area grows with what's typed instead of scrolling. A text box with
   suggestions opens a dropdown of the ones that match what's typed; the arrow
   keys and Enter or a click pick one. A menu with nothing to type is a
   <Select>. */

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

/** Values already picked, each in a <Tag> with a × (the cities in "Find events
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

type InputField = FieldProps &
  InputBoxProps & {
    as?: 'input'
    /** The <input> itself, e.g. to put the cursor in it. */
    inputRef?: Ref<HTMLInputElement>
    /** The most characters it takes, counted under the box ("16 / 100"). */
    characterLimit?: number
    /** Opens a dropdown under the box as it's typed in, with the ones that
     *  match. */
    suggestions?: readonly Suggestion[]
    /** Lists all of them while the box is empty, and every match, not only the
     *  first 8: for a list short enough to look through. */
    showAllSuggestions?: boolean
    /** Called with a suggestion's value when one is picked. */
    onSuggestion?: (value: string) => void
    /** The first match starts out highlighted, so Enter picks it, for a box
     *  where someone types the whole name (a city). */
    enterPicksFirst?: boolean
    /** Shown in the dropdown when something is typed and nothing matches. */
    noSuggestions?: string
  } & Omit<InputHTMLAttributes<HTMLInputElement>, 'className' | 'size'>

type TextAreaField = FieldProps & {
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

export type TextFieldProps = Labelled & (InputField | TextAreaField)

/** Grow a text area to fit its text and its own border. One that isn't shown
 *  yet measures 0, and keeps its starting height. */
function grow(el: HTMLTextAreaElement) {
  el.style.height = 'auto'
  if (el.scrollHeight === 0) return
  el.style.height = `${el.scrollHeight + el.offsetHeight - el.clientHeight}px`
}

// The field's own props; everything else goes on the box.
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
  'notice',
  'className',
  'suggestions',
  'showAllSuggestions',
  'onSuggestion',
  'enterPicksFirst',
  'noSuggestions',
] as const

function boxAttributes(props: TextFieldProps): Record<string, unknown> {
  const rest: Record<string, unknown> = { ...props }
  for (const key of OWN_PROPS) delete rest[key]
  return rest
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

  const { variant, error, success } = props
  const size = props.as === 'textarea' ? 'default' : props.size
  const limit = props.characterLimit
  const length = props.value === undefined ? typed : String(props.value).length
  const id = props.id ?? ownId
  const attributes = {
    ...boxAttributes(props),
    id,
    ...(limit !== undefined && { maxLength: limit }),
    ...boxAria(id, props, props['aria-describedby'], limit !== undefined),
  }
  const type = typeClass(size)
  const boxClasses = boxClass({ variant, size, error, success })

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
      <InputBox className={boxClasses} actions={actions}>
        <textarea
          rows={1}
          {...areaAttributes}
          className={join(type, styles.input, styles.oneLine)}
        />
      </InputBox>
    ) : (
      <textarea
        {...areaAttributes}
        className={join(type, boxClasses, styles.textarea)}
      />
    )
  } else {
    const { onInput } = props
    const inputAttributes: ComponentPropsWithRef<'input'> = {
      type: 'text',
      ...attributes,
      ref: props.inputRef,
      className: `${type} ${styles.input}`,
      onInput: e => {
        setTyped(e.currentTarget.value.length)
        onInput?.(e)
      },
    }
    const inBox = (input: ReactNode) => (
      <InputBox
        className={boxClasses}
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
        showAll={props.showAllSuggestions}
        onSuggestion={props.onSuggestion}
        enterPicksFirst={props.enterPicksFirst}
        noSuggestions={props.noSuggestions}
        picksTags={!!props.tags}
      />
    ) : (
      inBox(<input {...inputAttributes} />)
    )
  }

  return (
    <Field
      id={id}
      label={props.label}
      optional={props.optional}
      helper={props.helper}
      error={error}
      success={success}
      notice={props.notice}
      className={props.className}
      disabled={props.disabled}
      count={limit === undefined ? undefined : { length, limit }}
    >
      {box}
    </Field>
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
  if (tags && disabled) {
    throw new Error(
      "<TextField> with tags can't be disabled: a <Tag> has no disabled state yet."
    )
  }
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
        tags ? 'flex-wrap items-start' : actions ? 'items-end' : 'items-center',
        // The × then lines up with where a right icon sits.
        clear ? 'padding-right-8px' : 'padding-right-16px',
        className,
        styles.row,
        tags && `${styles.autoHeight} ${styles.tagged}`,
        Boolean(actions) && styles.autoHeight,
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
        <div className={`flex flex-wrap items-center gap-8px ${styles.tags}`}>
          {tags.values.map(value => (
            <Tag
              key={value}
              color="opaque"
              iconPosition="right"
              onRemove={() => tags.onRemove(value)}
            >
              {value}
            </Tag>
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

/** A text box with a dropdown of suggestions under it (a combobox). The
 *  dropdown shows while the box has focus and some suggestions match; the arrow
 *  keys move through it, Enter or a click picks one, and Escape closes it. */
function SuggestingInput({
  attributes,
  inBox,
  suggestions,
  showAll = false,
  onSuggestion,
  enterPicksFirst = false,
  noSuggestions,
  picksTags,
}: {
  attributes: ComponentPropsWithRef<'input'>
  /** Puts the input in its pill. */
  inBox: (input: ReactNode) => ReactNode
  suggestions: readonly Suggestion[]
  showAll?: boolean
  onSuggestion?: (value: string) => void
  enterPicksFirst?: boolean
  noSuggestions?: string
  /** A pick becomes a tag instead of the box's text. */
  picksTags: boolean
}) {
  const listId = useId()
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  // Whether the mouse is what's moving through the list. When it's lying
  // still, rows that appear or scroll past under it don't light up.
  const mouseInUse = useRef(false)
  const typed = String(attributes.value ?? '')
  const matches = open ? matchSuggestions(suggestions, typed, showAll) : []
  // Once the box holds exactly the one suggestion left, the list has
  // nothing more to offer, unless it's still to be picked as a tag.
  const shown =
    !picksTags &&
    matches.length === 1 &&
    matches[0].value.toLowerCase() === typed.trim().toLowerCase()
      ? []
      : matches
  // The highlighted row, which is the one Enter picks.
  const current = active < 0 && enterPicksFirst ? 0 : active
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
            shown[current] ? `${listId}-${current}` : undefined
          }
          autoComplete="off"
          onChange={e => {
            attributes.onChange?.(e)
            setOpen(true)
            setActive(-1)
            mouseInUse.current = false
          }}
          onFocus={e => {
            attributes.onFocus?.(e)
            mouseInUse.current = false
            setOpen(true)
          }}
          onBlur={e => {
            attributes.onBlur?.(e)
            setOpen(false)
          }}
          onKeyDown={e => {
            attributes.onKeyDown?.(e)
            if (e.defaultPrevented) return
            const arrow = e.key === 'ArrowDown' || e.key === 'ArrowUp'
            if (e.key === 'Escape') setOpen(false)
            if (arrow) mouseInUse.current = false
            if (arrow && !open) {
              e.preventDefault()
              setOpen(true)
              setActive(-1)
            }
            if (shown.length === 0) return
            if (arrow) {
              e.preventDefault()
              const step = e.key === 'ArrowDown' ? 1 : -1
              // From none, up goes to the last one.
              const from = current < 0 && step < 0 ? 0 : current
              const next = (from + step + shown.length) % shown.length
              setActive(next)
              document
                .getElementById(`${listId}-${next}`)
                ?.scrollIntoView({ block: 'nearest' })
            } else if (e.key === 'Enter' && shown[current]) {
              // Picks the suggestion instead of sending the form.
              e.preventDefault()
              pick(shown[current])
            }
          }}
        />
      )}
      {shown.length > 0 && (
        <div
          id={listId}
          role="listbox"
          className={`border-plus-fill drop-shadow-dark ${styles.suggestions}`}
          onWheel={() => {
            mouseInUse.current = true
          }}
        >
          {shown.map((s, i) => (
            <div
              key={`${s.value}\n${s.detail ?? ''}`}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === current}
              className={`flex items-center ${s.icon ? 'gap-8px' : 'gap-12px'} cursor-pointer ${styles.suggestion}${
                i === current ? ` ${styles.suggestionActive}` : ''
              }`}
              // Keeps the focus in the box, so it doesn't close the list
              // before the click lands.
              onPointerDown={e => e.preventDefault()}
              onMouseDown={e => e.preventDefault()}
              onMouseMove={() => {
                mouseInUse.current = true
                if (i !== active) setActive(i)
              }}
              // Scrolling brings another row under the mouse.
              onMouseEnter={() => {
                if (mouseInUse.current) setActive(i)
              }}
              onClick={() => pick(s)}
            >
              {s.icon && <Icon src={s.icon} className="color-teal-grey-300" />}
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
