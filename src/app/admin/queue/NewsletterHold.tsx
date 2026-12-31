'use client'

/*
  A listing's Newsletter hold (newsletter-hold.ts), with its choices side by
  side in one fixed place beside the card, above the name (Bryce, 31 Dec 2026: "make
  the newsletter hold field more obvious. I'm finding myself checking it very
  often and changing it pretty often too"). As a field among the others it
  was a small cell when set and, when empty, one more name in the "Not set"
  line at the foot of the item: to see that a listing was NOT held you had to
  look for something that wasn't there.

  A click picks one, and N steps to the next on an item still waiting. The
  choice is an edit like any other: kept on the row and written by the
  decision, or saved at once on a listing that is live.
*/

import { useEffect, useRef } from 'react'
import {
  HOLD_NONE,
  holdChoices,
  holdOf,
  nextHold,
  SITE_ONLY,
} from '@/lib/admin/newsletter-hold'
import styles from './queue.module.css'
import own from './NewsletterHold.module.css'

export default function NewsletterHold({
  value,
  choices,
  canEdit,
  stepTick,
  marks,
  onPick,
}: {
  /** The hold as it stands with the edits made here; empty for none. */
  value: unknown
  /** The field's options, in Airtable's order. */
  choices: readonly string[]
  canEdit: boolean
  /** Bumped by N. Left out where a pick is saved on the live listing at
   *  once: there it takes a click. */
  stepTick?: number
  /** What the field's label carries: "edited", "by Fable", "flagged". */
  marks?: React.ReactNode
  /** The option picked, '' for no hold. */
  onPick: (value: string) => void
}) {
  const now = holdOf(value) ?? ''
  const options = holdChoices(choices, now)
  const seen = useRef(stepTick)
  useEffect(() => {
    if (stepTick === seen.current) return
    seen.current = stepTick
    if (canEdit) onPick(nextHold(options, now))
  })
  return (
    <div className={styles.fieldRow} role="group" aria-label="Newsletter hold">
      <span className={styles.label}>
        Newsletter hold
        {canEdit && stepTick !== undefined && <kbd>N</kbd>}
        {marks}
      </span>
      <span className={own.choices}>
        {options.map(o => (
          <button
            key={o}
            type="button"
            className={
              o !== now
                ? undefined
                : o === ''
                  ? own.none
                  : o === SITE_ONLY
                    ? own.site
                    : own.until
            }
            aria-pressed={o === now}
            disabled={!canEdit}
            onClick={() => {
              if (o !== now) onPick(o)
            }}
          >
            {o || HOLD_NONE}
          </button>
        ))}
      </span>
    </div>
  )
}
