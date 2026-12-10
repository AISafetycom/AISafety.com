import type { ReactNode } from 'react'
import Button from './Button'
import styles from './Banner.module.css'

/**
 * A site-wide notice card: a 64px teal-850 card with a teal-700 outline, a
 * centered message, an optional action (usually a small white <Button>) and
 * an optional × at the right end (Figma "banners", file
 * xQcFkuYX4dACj17xRVfDYD, node 11830:44735). On phones the message and the
 * action stack and the card grows to fit.
 *
 * It only draws the card. Where it sits, who sees it and what closing it
 * remembers belong to the component that uses it (CallBanner, for example).
 */
export default function Banner({
  children,
  action,
  onClose,
  closeLabel = 'Close',
}: {
  /** The message. A sentence or two, plain text. */
  children: ReactNode
  /** A button or link after the message. */
  action?: ReactNode
  /** Shows the × when given. */
  onClose?: () => void
  closeLabel?: string
}) {
  return (
    <div
      className={`${styles.banner} bg-teal-850 drop-shadow-dark flex items-center justify-center padding-left-56px padding-right-56px`}
    >
      <div className="flex items-center justify-center gap-16px flex-col-mobile">
        <p className={`${styles.message} paragraph-small`}>{children}</p>
        {action}
      </div>
      {onClose && (
        <div className={styles.close}>
          {/* An X plainly means close, so no tooltip (Melissa, 23 November
              2026). */}
          <Button
            variant="clear"
            icon="/images/icons/x-large.svg"
            iconPosition="only"
            aria-label={closeLabel}
            tooltip={false}
            onClick={onClose}
          />
        </div>
      )}
    </div>
  )
}
