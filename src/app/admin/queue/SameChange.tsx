'use client'

/*
  "Same change on 6 other listings", under a change proposed in the Queue
  chat for several listings at once, with one button for all of them
  (queue-same-change.ts; Bryce, 29 Dec 2026). It lists every listing the
  button would write to, with what each holds now and, for a logo, the very
  file that goes on it, so nothing is applied that was not on screen. A
  click on a listing opens its own item.

  Only what it is given is drawn: which items belong, and what a press
  does, is QueueAdmin's.
*/

import { useState } from 'react'
import Icon from '@/components/Icon'
import { NO_KEY_PRESS } from './keys'
import styles from './queue.module.css'

export interface SameChangeRow {
  id: string
  name: string
  page: string | null
  /** Its picture in the list: what the listing shows now. */
  logo: string | null
  /** The old value, for a change of words; null for a picture. */
  was: string | null
  /** The files this one would get. */
  pictures: { url: string; onWhite: boolean }[]
  /** Why it stays behind (needsOwnLook); null = it goes with the rest. */
  alone: string | null
}

/** A picture that leaves its plain box when its link has run out. */
function Thumb({
  src,
  onWhite = false,
}: {
  src: string | null
  onWhite?: boolean
}) {
  const [dead, setDead] = useState<string | null>(null)
  if (!src || dead === src) {
    return <span className={`${styles.rowLogo} ${styles.rowLogoEmpty}`} />
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className={`${styles.rowLogo} ${onWhite ? styles.pictureOnWhite : ''}`}
      src={src}
      alt=""
      onError={() => setDead(src)}
    />
  )
}

export default function SameChange({
  others,
  label,
  title,
  disabled,
  onAll,
  onOpen,
}: {
  /** The other listings; the item in view is not repeated. */
  others: SameChangeRow[]
  /** The button's words ("Apply all 7"). */
  label: string
  /** Its tooltip: why it can't be pressed, when it can't. */
  title?: string
  disabled: boolean
  onAll: () => void
  onOpen: (id: string) => void
}) {
  const n = others.length
  return (
    <section className={styles.block} data-same-change>
      <div className={styles.sameHead}>
        <h3 className={styles.h3}>
          Same change on {n} other listing{n === 1 ? '' : 's'}
        </h3>
        <button
          className={styles.button}
          {...NO_KEY_PRESS}
          disabled={disabled}
          title={title}
          onClick={onAll}
        >
          <Icon src="/images/icons/check-small.svg" size={12} />
          {label}
        </button>
      </div>
      <ul className={styles.sameList}>
        {others.map(row => (
          <li key={row.id}>
            <button className={styles.sameRow} onClick={() => onOpen(row.id)}>
              <Thumb src={row.logo} />
              <span className={styles.rowBody}>
                <span className={styles.rowTitle}>{row.name}</span>
                <span className={styles.rowMeta}>
                  {row.page && <span>{row.page}</span>}
                  {row.was !== null && (
                    <span className={styles.sameWas}>{row.was}</span>
                  )}
                  {row.alone && (
                    <span className={styles.maybe}>
                      Not included, {row.alone}
                    </span>
                  )}
                </span>
              </span>
              {row.pictures.length > 0 && (
                <span className={styles.sameNew}>
                  <Icon src="/images/icons/arrow-right.svg" size={16} />
                  {row.pictures.map(p => (
                    <Thumb key={p.url} src={p.url} onWhite={p.onWhite} />
                  ))}
                </span>
              )}
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
