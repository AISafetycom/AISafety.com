'use client'

import { useLayoutEffect, useRef, useState } from 'react'
import Icon from '@/components/Icon'
import styles from './Tabs.module.css'

/* A row of tabs that switches between views of the same content, one of them
   selected. Built from the Tabs component in Figma (.com file, "Tabs").

   - variant 'segmented' (default) sits the tabs in a teal-850 track;
     'standalone' has no track.
   - size 'default' or 'small'.
   - iconPosition: an icon before the label ('leading', the default), after it
     ('trailing'), or the icon alone ('only', with the label kept for screen
     readers and the tooltip). Tabs without an `icon` just show the label.

   Each tab is a <button> with aria-pressed, like the other on/off switches on
   the site. An unselected tab looks and hovers like the clear <Button>; the
   selected one is teal-alt with a shadow.

   With exactly two tabs, the selected look slides across when you switch:
   it's drawn by one indicator behind the tabs, measured from the selected
   tab. Until it has been measured (the server render, the first paint) the
   selected tab draws its own fill, so nothing flashes. */

export type Tab<V extends string> = {
  value: V
  label: string
  /** Icon shape in /images/icons/, e.g. '/images/icons/calendar.svg'. */
  icon?: string
}

export type TabsProps<V extends string> = {
  tabs: Tab<V>[]
  /** The selected tab's value. */
  value: V
  onChange: (value: V) => void
  /** What the tabs choose between, for screen readers ("Event format"). */
  ariaLabel: string
  variant?: 'segmented' | 'standalone'
  size?: 'default' | 'small'
  iconPosition?: 'leading' | 'trailing' | 'only'
  className?: string
}

export default function Tabs<V extends string>({
  tabs,
  value,
  onChange,
  ariaLabel,
  variant = 'segmented',
  size = 'default',
  iconPosition = 'leading',
  className = '',
}: TabsProps<V>) {
  const rowRef = useRef<HTMLDivElement>(null)
  const sliding = tabs.length === 2
  // Where the indicator sits: the selected tab's box within the row.
  const [box, setBox] = useState<{
    left: number
    top: number
    width: number
    height: number
  } | null>(null)
  // Off for the first placement, so the indicator doesn't slide in from 0.
  const [animate, setAnimate] = useState(false)

  useLayoutEffect(() => {
    const row = rowRef.current
    if (!sliding || !row) return
    const measure = () => {
      const tab = row.querySelector<HTMLElement>('[aria-pressed="true"]')
      if (!tab) return
      setBox({
        left: tab.offsetLeft,
        top: tab.offsetTop,
        width: tab.offsetWidth,
        height: tab.offsetHeight,
      })
    }
    measure()
    // Labels change width when the font loads or the screen resizes.
    const observer = new ResizeObserver(measure)
    observer.observe(row)
    return () => observer.disconnect()
  }, [sliding, value])

  useLayoutEffect(() => {
    if (!box || animate) return
    const frame = requestAnimationFrame(() => setAnimate(true))
    return () => cancelAnimationFrame(frame)
  }, [box, animate])

  const classes = [
    styles.tabs,
    variant === 'segmented' ? styles.segmented : '',
    size === 'small' ? styles.small : '',
    box ? styles.sliding : '',
    className,
  ]
    .filter(Boolean)
    .join(' ')
  const textClass =
    size === 'small' ? 'paragraph-xs-bold' : 'paragraph-small-bold'

  return (
    <div ref={rowRef} className={classes} role="group" aria-label={ariaLabel}>
      {sliding && box && (
        <span
          aria-hidden="true"
          className={`${styles.indicator} ${animate ? styles.animate : ''}`}
          style={{
            width: box.width,
            height: box.height,
            transform: `translate(${box.left}px, ${box.top}px)`,
          }}
        />
      )}
      {tabs.map(tab => {
        const iconOnly = iconPosition === 'only' && tab.icon
        const icon = tab.icon && <Icon src={tab.icon} />
        return (
          <button
            key={tab.value}
            type="button"
            className={`${styles.tab} ${iconOnly ? styles.iconOnly : ''} ${textClass}`}
            aria-pressed={tab.value === value}
            aria-label={iconOnly ? tab.label : undefined}
            title={iconOnly ? tab.label : undefined}
            onClick={() => onChange(tab.value)}
          >
            {iconOnly ? (
              icon
            ) : (
              <>
                {iconPosition === 'leading' && icon}
                <span>{tab.label}</span>
                {iconPosition === 'trailing' && icon}
              </>
            )}
          </button>
        )
      })}
    </div>
  )
}
