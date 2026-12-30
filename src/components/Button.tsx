import type { ComponentPropsWithoutRef, ElementType, ReactNode } from 'react'
import Icon from '@/components/Icon'
import Tooltip, {
  tooltipAnchor,
  type TooltipAlign,
  type TooltipPosition,
} from './Tooltip'
import styles from './Button.module.css'

/* The site's button, built from the Figma "Button" component set
   (file xQcFkuYX4dACj17xRVfDYD, node 11645:18071). Prop names and values
   mirror the Figma properties so design and code use the same words:

     Style          → variant        white | teal | teal-alt | clear | clear-border
     Small          → size           default | small | xs | xxs | fill
                                     (icon only: small, xs, xxs or fill; xs,
                                     xxs and fill: icon only)
     Icon position  → iconPosition   preceding | trailing | only
     State          → nothing to pass: hover, focus and disabled come from the
                      browser (:hover, :focus-visible, the `disabled` attribute)

   It renders a real <button> by default. For a link that looks like a button,
   pass the link element with `as`: as={Link} for pages on this site, as="a"
   for other sites, or a tracking wrapper such as as={TrackedLink}. Every other
   prop goes through to that element.

   Text type comes from the global .paragraph-small-bold / .paragraph-xs-bold
   classes; Button.module.css holds only shape and color. */

type Variant = 'white' | 'teal' | 'teal-alt' | 'clear' | 'clear-border'
type Size = 'default' | 'small'

type Look =
  /** A label, with an optional icon before or after it. */
  | {
      children: ReactNode
      variant?: Variant
      size?: Size
      /** Icon shape in /images/icons/, rendered through <Icon>. */
      icon?: string
      /** Where the icon sits. Default 'trailing'. */
      iconPosition?: 'preceding' | 'trailing'
      /** White buttons only: colors the icon teal-400 instead of the label's
          dark teal (the callcongress.ai banner's outbound arrow). */
      iconColor?: 'teal-400'
      iconSize?: never
      tooltip?: never
      tooltipPosition?: never
      tooltipAlign?: never
    }
  /** Just an icon, in a circle: small (40px, the default here) with a 24px
      icon, or xs (32px) with a 16px icon (or 12px with iconSize). fill is
      4px shorter than the box it sits in (2px above and below), with a 24px
      icon: only for a button inside another component, such as a <TextField>
      or a toggle. xxs (16px) has a 12px icon and is only for the × on a
      <Tag>: always clear, in the color of the text around it.
      There is no 48px icon-only button. Needs an aria-label so
      screen readers can name it, and shows that label as a <Tooltip> on hover
      and keyboard focus (not while disabled). */
  | ({
      children?: never
      icon: string
      iconPosition: 'only'
      'aria-label': string
      /** Tooltip text, if it should differ from the aria-label. false turns
          the tooltip off. */
      tooltip?: string | false
      /** Which side the tooltip appears on. Default 'below'. */
      tooltipPosition?: TooltipPosition
      /** 'start' lines a tooltip above or below up with the button's left
          edge, for a button close to the left edge of its box. Default
          'center'. */
      tooltipAlign?: TooltipAlign
      variant?: Variant
      iconColor?: never
    } & (
      | { size?: 'small' | 'fill'; iconSize?: never }
      | {
          size: 'xs'
          /** 12 swaps in the 12px icon (the x-small × on a filter pill). */
          iconSize?: 12
        }
      | { size: 'xxs'; variant: 'clear'; iconSize?: never }
    ))

export type ButtonProps<C extends ElementType = 'button'> = Look & {
  /** The element or component to render. Default 'button'. */
  as?: C
  /** Spins the repeat icon (at the button's base icon size, never at
      iconSize's 12px) in place of the icon while something is on its way (a
      form sending, say). The button keeps its normal colors. */
  loading?: boolean
  className?: string
} & Omit<
    ComponentPropsWithoutRef<C>,
    'as' | 'children' | 'className' | 'aria-label'
  >

const VARIANT_CLASS: Record<Variant, string> = {
  white: styles.white,
  teal: styles.teal,
  'teal-alt': styles.tealAlt,
  clear: styles.clear,
  'clear-border': styles.clearBorder,
}

export default function Button<C extends ElementType = 'button'>(
  props: ButtonProps<C>
) {
  const {
    as,
    children,
    variant = 'white',
    size: sizeProp,
    icon,
    iconPosition = 'trailing',
    iconSize: iconSizeProp,
    iconColor,
    className = '',
    loading = false,
    tooltip,
    tooltipPosition = 'below',
    tooltipAlign = 'center',
    ...rest
  } = props
  const Component: ElementType = as ?? 'button'

  const iconOnly = iconPosition === 'only'
  const size = sizeProp ?? (iconOnly ? 'small' : 'default')
  // No tooltip on a disabled (greyed-out) button: there's nothing to do.
  const disabled = (props as { disabled?: boolean }).disabled === true
  const tooltipText =
    iconOnly && tooltip !== false && !disabled
      ? (tooltip ?? (props as { 'aria-label': string })['aria-label'])
      : ''
  const classes = [
    styles.button,
    VARIANT_CLASS[variant],
    styles[size],
    iconOnly ? styles.iconOnly : '',
    loading ? styles.loading : '',
    tooltipText ? tooltipAnchor : '',
    className,
  ]
    .filter(Boolean)
    .join(' ')

  // Icon-only buttons: a 24px icon at small (40px) and fill, 16px at xs (32px),
  // unless an xs one's iconSize asks for 12px, and 12px at xxs (16px). Buttons
  // with a label always use 16px.
  // The spinner keeps the base size, since its files come only at 16 and 24.
  const baseIconSize = iconOnly && size !== 'xs' && size !== 'xxs' ? 24 : 16
  const iconSize = iconSizeProp ?? (size === 'xxs' ? 12 : baseIconSize)
  if (iconColor && variant !== 'white') {
    throw new Error(
      `<Button iconColor> is for white buttons only (got variant "${variant}").`
    )
  }
  const iconEl = loading ? (
    <Icon
      src={
        baseIconSize === 24
          ? '/images/icons/repeat-large.svg'
          : '/images/icons/repeat.svg'
      }
      size={baseIconSize}
      className={styles.spinner}
    />
  ) : icon ? (
    <Icon
      src={icon}
      size={iconSize}
      className={iconColor ? `color-${iconColor} ${styles.iconColor}` : ''}
    />
  ) : null

  const content = iconOnly ? (
    <>
      {iconEl}
      {tooltipText && (
        <Tooltip
          text={tooltipText}
          size={size === 'xs' || size === 'xxs' ? 'small' : 'default'}
          position={tooltipPosition}
          align={tooltipAlign}
          inTag={size === 'xxs'}
        />
      )}
    </>
  ) : (
    <>
      {iconPosition === 'preceding' && iconEl}
      <span
        className={
          size === 'small' ? 'paragraph-xs-bold' : 'paragraph-small-bold'
        }
      >
        {children}
      </span>
      {iconPosition === 'trailing' && iconEl}
    </>
  )

  // A bare <button> submits its form; make that opt-in with type="submit".
  const defaults = Component === 'button' ? { type: 'button' } : {}

  return (
    <Component
      className={classes}
      {...defaults}
      {...(loading ? { 'aria-busy': true } : {})}
      {...rest}
    >
      {content}
    </Component>
  )
}
