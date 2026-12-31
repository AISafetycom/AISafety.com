import type { InputHTMLAttributes } from 'react'
import styles from './Checkbox.module.css'

/* A checkbox, built from the Figma "check box" component set (file
   xQcFkuYX4dACj17xRVfDYD, node 11862:21775): default, hover and checked. It
   is the box only, a real <input type="checkbox">, so the keyboard, forms and
   screen readers work as usual. Put its text in a <label> around it, or tie a
   <label> to it with htmlFor:

     <label className="flex items-center gap-8px cursor-pointer">
       <Checkbox checked={on} onChange={e => setOn(e.target.checked)} />
       <span className="paragraph-small color-white">Label</span>
     </label>

   A box with no text beside it needs an aria-label. There is no disabled
   look, since none is designed yet: a disabled box looks the same but doesn't
   react to the pointer. */

export type CheckboxProps = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'type'
> & {
  /** Extra classes to place the box, such as a margin. */
  className?: string
  /** Shows the hover look, for a box in a row that is hovered as a whole. */
  hovered?: boolean
}

export default function Checkbox({
  className = '',
  hovered,
  ...props
}: CheckboxProps) {
  return (
    <input
      type="checkbox"
      className={`bg-teal-800 ${props.disabled ? '' : 'cursor-pointer'} ${styles.checkbox}${hovered ? ` ${styles.hovered}` : ''} ${className}`}
      {...props}
    />
  )
}
