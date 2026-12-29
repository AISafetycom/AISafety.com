'use client'

import Icon from '@/components/Icon'
import { MAX_WEEKS, reviewAgainAt, weeksTyped } from '@/lib/admin/queue-later'
import motion from '../motion.module.css'
import styles from './queue.module.css'

// "Review again in …", opened with W or its button, in the bar's one line
// (Bryce, 24 Dec 2026: "Maybe we can choose exactly how many weeks or
// something"). As with the reject reasons, picking IS the decision: a
// number key (1 to 9) or a press on one sets the item aside at once. Enter
// takes the marked one: a week, or what a teammate suggested. W again goes
// to the box, for any number up to MAX_WEEKS.

const PICKS = [1, 2, 3, 4]

/** What Enter goes with: the box's number, null while that isn't one, else
 *  the marked week. The page's key handler asks this too. */
export function weeksPicked(
  typed: string,
  suggested: number | null
): number | null {
  if (typed.trim()) return weeksTyped(typed)
  return suggested ?? 1
}

/** A suggested wait that has no button of its own starts in the box. */
export function weeksToType(suggested: number | null): string {
  return suggested !== null && !PICKS.includes(suggested)
    ? String(suggested)
    : ''
}

function backOn(weeks: number): string {
  const at = new Date(reviewAgainAt(Date.now(), weeks))
  return at.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })
}

export default function ReviewAgain({
  typed,
  onType,
  suggested,
  suggests,
  soon,
  busy,
  onPick,
  onCancel,
  boxRef,
  children,
}: {
  /** The box's text. */
  typed: string
  onType: (text: string) => void
  /** The weeks a teammate suggested on this item, or null. */
  suggested: number | null
  /** This person's decisions are suggestions (queue-suggest.ts). */
  suggests: boolean
  /** The listing's own next date, "Closes 14 Jan", so a wait past it is
   *  never picked unknowingly: the item would be gone by then. */
  soon: string | null
  busy: boolean
  onPick: (weeks: number) => void
  onCancel: () => void
  boxRef: React.Ref<HTMLInputElement>
  children?: React.ReactNode
}) {
  const marked = weeksPicked(typed, suggested)
  const exact = weeksTyped(typed)
  return (
    <div className={`${styles.buttons} ${motion.fade}`}>
      <span className={styles.withIcon}>
        <Icon src="/images/icons/clock.svg" size={16} />
        {suggests ? 'Suggest review again in' : 'Review again in'}
      </span>
      {PICKS.map(n => (
        <button
          key={n}
          className={`${styles.chip} ${styles.weekChip} ${!typed.trim() && marked === n ? styles.chipOn : ''}`}
          disabled={busy}
          title={`Back on ${backOn(n)}`}
          onClick={() => onPick(n)}
        >
          <kbd>{n}</kbd> {n === 1 ? 'week' : 'weeks'}
        </button>
      ))}
      <span className={styles.weeksOther}>
        or
        <input
          ref={boxRef}
          className={`${styles.input} ${styles.weeksBox}`}
          inputMode="numeric"
          maxLength={2}
          value={typed}
          disabled={busy}
          aria-label={`Another number of weeks, up to ${MAX_WEEKS}`}
          title={`Any number up to ${MAX_WEEKS}`}
          onChange={e => onType(e.target.value.replace(/\D/g, ''))}
          onKeyDown={e => {
            if (e.key === 'Enter') {
              e.preventDefault()
              if (!busy && marked !== null) onPick(marked)
            } else if (e.key === 'Escape' && !busy) {
              e.stopPropagation()
              onCancel()
            }
          }}
        />
        weeks
        {!typed.trim() && <kbd>W</kbd>}
      </span>
      {typed.trim() && (
        <button
          className={`${styles.button} ${styles.primary}`}
          disabled={busy || exact === null}
          onClick={() => exact !== null && onPick(exact)}
        >
          {exact === null ? `Up to ${MAX_WEEKS}` : `Until ${backOn(exact)}`}{' '}
          <kbd>↵</kbd>
        </button>
      )}
      <button className={styles.ghost} disabled={busy} onClick={onCancel}>
        Cancel <kbd>Esc</kbd>
      </button>
      {soon && <span className={styles.note}>{soon}</span>}
      {children}
    </div>
  )
}
