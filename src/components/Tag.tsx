import Button from '@/components/Button'
import Icon from '@/components/Icon'
import { TAG_COLOR_CLASS, type TagColor } from '@/lib/tag-colors'
import styles from './Tag.module.css'

/* A small colored label, such as a listing's type, built from the Figma "tag"
   component set (file xQcFkuYX4dACj17xRVfDYD, node 11852:17326):

     color  → color         orange | pink | green | blue | purple | yellow |
                            teal | grey | white | clear | opaque, and
                            cornflower (not in Figma), for the Protest event
                            type
     icon   → iconPosition  none | left (Figma: preceding) |
                            right (Figma: trailing)

   On the left is a 12px icon, a dot unless `icon` names another. On the right
   is always the × that removes the tag: a clear <Button> in the tag's color
   (grey on opaque), which calls onRemove. The rest of the tag isn't clickable. For a pill that
   goes somewhere, use <Pill>. */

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
      className={`inline-flex items-center paragraph-xs-bold ${TAG_COLOR_CLASS[color]} ${styles.tag} ${color === 'clear' ? styles.clear : ''} ${color === 'opaque' ? `${styles.opaque} drop-shadow` : ''} ${iconPosition === 'left' ? styles.iconLeft : 'padding-left-8px'} ${iconPosition === 'right' ? styles.removable : 'gap-4px padding-right-8px'} ${className}`}
    >
      {iconPosition === 'left' && (
        <Icon
          src={icon}
          size={12}
          className={
            color === 'clear' || color === 'opaque' ? 'color-teal-400' : ''
          }
        />
      )}
      {children}
      {iconPosition === 'right' && (
        // The × takes the color around it: the label's, or grey on opaque.
        <span
          className={`inline-flex ${color === 'opaque' ? 'color-teal-grey-500' : ''}`}
        >
          <Button
            variant="clear"
            size="xxs"
            icon="/images/icons/x-small.svg"
            iconPosition="only"
            aria-label={`Remove ${children}`}
            tooltip="Remove"
            // Leaves the cursor where it is, such as in the text box beside it.
            onMouseDown={e => e.preventDefault()}
            onClick={onRemove}
            disabled={disabled}
          />
        </span>
      )}
    </span>
  )
}
