import Button from '@/components/Button'
import Icon from '@/components/Icon'
import styles from './Tag.module.css'

/* A small colored label, such as a listing's type, built from the Figma "tag"
   component set (file xQcFkuYX4dACj17xRVfDYD, node 11852:17326):

     color  → color         orange | pink | green | blue | purple | yellow |
                            teal | grey | white | clear
     icon   → iconPosition  none | left (Figma: preceding) |
                            right (Figma: trailing)

   On the left is a 12px icon, a dot unless `icon` names another. On the right
   is always the × that removes the tag: a clear <Button> in the tag's color,
   which calls onRemove. The rest of the tag isn't clickable. For a pill that
   goes somewhere, use <Pill>. */

const COLOR_CLASS = {
  orange: 'color-orange-300',
  pink: 'color-pink-300',
  green: 'color-green-300',
  blue: 'color-blue-300',
  purple: 'color-purple-300',
  yellow: 'color-yellow-300',
  teal: 'color-teal-400',
  grey: 'color-teal-grey-300',
  white: 'color-white',
  clear: 'color-teal-grey-300',
} as const

export type TagColor = keyof typeof COLOR_CLASS

export const TAG_COLORS = Object.keys(COLOR_CLASS) as TagColor[]

export type TagProps = {
  /** The label. Also names the × for screen readers ("Remove Berlin"). */
  children: string
  color: TagColor
  /** Extra classes to place the tag, such as a margin. */
  className?: string
} & (
  | {
      iconPosition?: 'none'
      icon?: never
      onRemove?: never
      disabled?: never
    }
  | {
      iconPosition: 'left'
      /** A 12px icon shape in /images/icons/ (its name ends in -small). */
      icon?: string
      onRemove?: never
      disabled?: never
    }
  | {
      iconPosition: 'right'
      icon?: never
      /** Called when the × is pressed. Take the tag off the page here. */
      onRemove: () => void
      /** Greys out the × so the tag can't be removed. */
      disabled?: boolean
    }
)

export default function Tag({
  children,
  color,
  iconPosition = 'none',
  icon = '/images/icons/dot-small.svg',
  onRemove,
  disabled = false,
  className = '',
}: TagProps) {
  return (
    <span
      className={`inline-flex items-center padding-left-8px paragraph-xs-bold ${COLOR_CLASS[color]} ${styles.tag} ${color === 'clear' ? styles.clear : ''} ${iconPosition === 'right' ? styles.removable : 'gap-4px padding-right-8px'} ${className}`}
    >
      {iconPosition === 'left' && (
        <Icon
          src={icon}
          size={12}
          className={color === 'clear' ? 'color-teal-400' : ''}
        />
      )}
      {children}
      {iconPosition === 'right' && (
        <Button
          variant="clear"
          size="xxs"
          icon="/images/icons/x-small.svg"
          iconPosition="only"
          aria-label={`Remove ${children}`}
          tooltip="Remove"
          onClick={onRemove}
          disabled={disabled}
        />
      )}
    </span>
  )
}
