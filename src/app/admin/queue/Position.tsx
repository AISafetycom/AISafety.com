'use client'

/*
  Where an addition goes on its page. The pages that keep a manual order
  (Funding, Self-study, Communities, Media channels, Advisors, Projects,
  Founder toolkit, Recurring training) show their cards by Sort, and an
  addition with no Sort lands at the very top (Bryce, 30 Sept 2026: "we
  need a way of setting where in the list it's sorted to"). This shows
  where it sits now among the published listings and opens the whole list
  to put it after any one of them. The choice is an edit to Sort like any
  other: kept on the row, written by Publish.

  A change on one of those pages gets the same box from "Edit another
  field" or P, to move a listing already on the page (Bryce, 13 Dec 2026:
  "make position appear here"); Apply writes the new Sort.

  Each listing has its logo beside its name, as in the Queue's own list
  (Bryce, 30 Dec 2026: "Can we add little logos next to the names?"). A
  page that keeps no pictures (Projects) has no room set aside for them.

  Until someone opens the list on an addition, the box stands out a little
  (Bryce, 9 Dec 2026: "make Position highlighted subtly until clicked by
  Rob or me – because we keep forgetting to do it"). Opening it is kept on
  the row (seePosition), so it stops standing out for everyone.
*/

import { useEffect, useMemo, useRef, useState } from 'react'
import Icon from '@/components/Icon'
import {
  roomFor,
  slotOf,
  sortForSlot,
  sortValue,
  type Placed,
} from '@/lib/admin/queue-place'
import SafeImg from './SafeImg'
import styles from './queue.module.css'
import own from './Position.module.css'
import motion from '../motion.module.css'

const API = '/api/admin/queue'
const ORDER_TTL_MS = 2 * 60 * 1000

// Each page's order, read once and shared by every addition to it; a
// decision on that table drops it (forgetOrder), and it goes stale after
// two minutes in case Airtable was changed by hand.
const orders = new Map<string, { at: number; read: Promise<Placed[] | null> }>()

export function forgetOrder(table: string | null | undefined): void {
  if (table) orders.delete(table)
}

function readOrder(table: string): Promise<Placed[] | null> {
  const hit = orders.get(table)
  if (hit && Date.now() - hit.at < ORDER_TTL_MS) return hit.read
  const read = fetch(`${API}?order=${encodeURIComponent(table)}`, {
    cache: 'no-store',
  }).then(async res => {
    const data = (await res.json()) as {
      order?: Placed[] | null
      error?: string
    }
    if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`)
    return data.order ?? null
  })
  orders.set(table, { at: Date.now(), read })
  read.catch(() => forgetOrder(table))
  return read
}

/** A page's order for the field list on a change: undefined while it is
 *  read (or with no table), null when the page orders itself. A failed read
 *  is logged, and the list shows no place. */
export function usePageOrder(
  table: string | null
): Placed[] | null | undefined {
  const [got, setGot] = useState<{
    table: string
    order: Placed[] | null
  } | null>(null)
  useEffect(() => {
    if (!table) return
    let cancelled = false
    readOrder(table).then(
      order => {
        if (!cancelled) setGot({ table, order })
      },
      e =>
        console.warn(
          `[queue] The order of ${table} could not be read: ${
            e instanceof Error ? e.message : String(e)
          }`
        )
    )
    return () => {
      cancelled = true
    }
  }, [table])
  return table && got?.table === table ? got.order : undefined
}

type Row =
  | { kind: 'top' }
  | { kind: 'new' }
  | { kind: 'listing'; p: Placed; index: number }

/** What tells a row from the others, whatever the order does. */
const keyOf = (row: Row): string =>
  row.kind === 'listing' ? row.p.id : row.kind

/** A listing's logo, or the Queue's plain box for one with none. */
function RowLogo({ logo }: { logo: string | null }) {
  const box = `${styles.rowLogo} ${own.logo}`
  return (
    <SafeImg
      className={box}
      src={logo}
      lazy
      empty={
        <span className={`${box} ${styles.rowLogoEmpty}`}>
          <Icon src="/images/icons/table.svg" size={12} />
        </span>
      }
    />
  )
}

export default function Position({
  table,
  record,
  name,
  logo,
  category,
  value,
  edited,
  canEdit,
  unseen = false,
  focusTick,
  onChange,
  onOpen,
  tag = 'New',
  verb = 'Publishing',
  openOnMount = false,
}: {
  table: string
  record: string
  /** The listing's name, for its own row in the list. */
  name: string
  logo: string | null
  /** What kind of listing it is, with any edit in; null on a page that
   *  does not say. */
  category: string | null
  /** Its Sort as the page holds it: an edit's text, or the record's. */
  value: unknown
  edited: boolean
  canEdit: boolean
  /** Nobody has opened the list on this addition yet, and its place is
   *  not edited: the box stands out until someone does. */
  unseen?: boolean
  /** Bumped by P: open the list. */
  focusTick: number
  onChange: (sort: number) => void
  /** The list was opened. */
  onOpen?: () => void
  /** The mark on the listing's own row: New for an addition. */
  tag?: string
  /** What makes room for it ("Publishing moves … down one"). */
  verb?: string
  /** Open the list as soon as the page's order is read: the box was just
   *  asked for. */
  openOnMount?: boolean
}) {
  const [order, setOrder] = useState<Placed[] | null | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  // The row the cursor is on, by its key: a page read again while the list
  // is open keeps it on the same listing. Null is the first row.
  const [at, setAt] = useState<string | null>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const rowRefs = useRef<(HTMLLIElement | null)[]>([])

  useEffect(() => {
    let cancelled = false
    readOrder(table).then(
      o => {
        if (!cancelled) {
          setOrder(o)
          setError(null)
        }
      },
      e => {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e))
      }
    )
    return () => {
      cancelled = true
    }
  }, [table, attempt])

  const list = useMemo(
    () => (order ?? []).filter(p => p.id !== record),
    [order, record]
  )
  // A listing already on the page goes by the name the page has for it.
  const onPage = order?.find(p => p.id === record)
  const ownName = onPage?.name ?? name
  const ownLogo = onPage?.logo ?? logo
  const pictured = list.some(p => p.logo)
  const sort = sortValue(value)
  const slot = slotOf(list, sort)
  // A listing with no Sort sits above every numbered one, so nothing can
  // be put above it.
  const firstNumbered = list.findIndex(p => p.sort !== null)
  const unsorted = firstNumbered === -1 ? list.length : firstNumbered
  const above = slot > 0 ? list[slot - 1] : null
  const moves = sort === null ? [] : roomFor(list, sort, record)

  const q = query.trim().toLowerCase()
  const rows = useMemo<Row[]>(() => {
    if (q) {
      return list
        .map((p, index) => ({ kind: 'listing' as const, p, index }))
        .filter(r => r.p.name.toLowerCase().includes(q))
    }
    const out: Row[] = unsorted === 0 ? [{ kind: 'top' }] : []
    list.forEach((p, index) => {
      if (index === slot) out.push({ kind: 'new' })
      out.push({ kind: 'listing', p, index })
    })
    if (slot >= list.length) out.push({ kind: 'new' })
    return out
  }, [list, q, slot, unsorted])

  const cursor = Math.max(
    0,
    rows.findIndex(r => keyOf(r) === at)
  )
  const moveTo = (i: number) => {
    if (rows[i]) setAt(keyOf(rows[i]))
  }

  const place = (s: number) => onChange(sortForSlot(list, s))
  // A row stands for "put it after this one"; the top row for the top.
  const pick = (row: Row) => {
    if (row.kind === 'new') return
    place(row.kind === 'top' ? 0 : row.index + 1)
    close()
  }
  const close = () => {
    setOpen(false)
    setQuery('')
  }
  const show = () => {
    if (!canEdit || !order) return
    // The cursor starts on the row above the addition, so Enter keeps it
    // where it is.
    const mine = rows.findIndex(r => r.kind === 'new')
    moveTo(mine > 0 ? mine - 1 : mine + 1)
    setOpen(true)
    // On an item left open for hours the page may have moved on, and the
    // logos' links have run out: read again, unless it was just read.
    setAttempt(n => n + 1)
    onOpen?.()
  }

  // P opens the list (a tick from the page; the first value is not a
  // press), once the page's order is read: a press before that waits for
  // it, as does a box that opens with its list.
  const [seenTick, setSeenTick] = useState(focusTick)
  const [wantOpen, setWantOpen] = useState(openOnMount)
  if (focusTick !== seenTick) {
    setSeenTick(focusTick)
    setWantOpen(true)
  }
  useEffect(() => {
    if (!wantOpen || order === undefined) return
    setWantOpen(false)
    show()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantOpen, order])

  useEffect(() => {
    if (!open) return
    inputRef.current?.focus()
    const onDown = (e: MouseEvent) => {
      if (!panelRef.current?.contains(e.target as Node)) close()
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  // Opening scrolls the addition's own row into the middle of the list.
  useEffect(() => {
    if (!open) return
    const i = rows.findIndex(r => r.kind === 'new')
    rowRefs.current[i]?.scrollIntoView({ block: 'center' })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  useEffect(() => {
    if (open) rowRefs.current[cursor]?.scrollIntoView({ block: 'nearest' })
  }, [cursor, open])

  const step = (from: number, by: 1 | -1) => {
    for (let i = from + by; i >= 0 && i < rows.length; i += by) {
      if (rows[i].kind !== 'new') return i
    }
    return from
  }

  if (order === null) return null

  const summary =
    order === undefined ? (
      error ? (
        <span className={own.error}>
          The page&apos;s order could not be read: {error}{' '}
          <button
            type="button"
            className={own.link}
            onClick={() => {
              setError(null)
              setAttempt(n => n + 1)
            }}
          >
            Try again
          </button>
        </span>
      ) : (
        <span className={styles.note}>Reading the page&apos;s order…</span>
      )
    ) : sort === null ? (
      <span className={own.unplaced}>
        Not placed yet: it would show at the top of the page
      </span>
    ) : (
      <span className={own.where}>
        <strong className={own.rank}>
          #{slot + 1} of {list.length + 1}
        </strong>
        <span className={own.between}>
          {above ? (
            <>
              after <b>{above.name}</b>
            </>
          ) : (
            'at the top'
          )}
        </span>
      </span>
    )

  return (
    <section
      className={`${own.position} ${
        unseen && canEdit && order !== undefined ? own.unseen : ''
      }`}
      ref={panelRef}
    >
      <span className={styles.label}>Position on the page</span>
      <div className={own.line}>
        {summary}
        {order !== undefined && edited && (
          <em className={styles.edited}>edited</em>
        )}
        {order !== undefined && canEdit && (
          <span className={own.controls}>
            <button
              type="button"
              className={own.move}
              onClick={() => (open ? close() : show())}
            >
              <Icon src="/images/icons/list-numbered.svg" size={16} />
              {sort === null ? 'Place it' : 'Move'} <kbd>P</kbd>
            </button>
          </span>
        )}
      </div>
      {moves.length > 0 && (
        <p className={styles.note}>
          {verb} moves <b>{moves[0].name}</b>
          {moves.length > 1 ? ` and ${moves.length - 1} more` : ''} down one to
          make room.
        </p>
      )}

      {open && (
        <div className={`${own.panel} ${motion.pop}`}>
          <input
            ref={inputRef}
            className={styles.input}
            placeholder="Find a listing to put it after…"
            value={query}
            onChange={e => {
              setQuery(e.target.value)
              setAt(null)
            }}
            onKeyDown={e => {
              if (e.key === 'ArrowDown') {
                e.preventDefault()
                moveTo(step(cursor, 1))
              } else if (e.key === 'ArrowUp') {
                e.preventDefault()
                moveTo(step(cursor, -1))
              } else if (e.key === 'Enter') {
                e.preventDefault()
                const row = rows[cursor]
                if (row) pick(row)
              } else if (e.key === 'Escape') {
                e.preventDefault()
                e.stopPropagation()
                close()
              }
            }}
          />
          <ol className={`${own.list} ${pictured ? own.pictured : ''}`}>
            {rows.map((row, i) => {
              if (row.kind === 'new') {
                return (
                  <li
                    key="new"
                    ref={el => {
                      rowRefs.current[i] = el
                    }}
                    className={`${own.row} ${own.rowNew}`}
                  >
                    <span className={own.tag}>{tag}</span>
                    {pictured && <RowLogo logo={ownLogo} />}
                    <span className={own.rowName}>{ownName}</span>
                    {category && (
                      <span className={own.category}>{category}</span>
                    )}
                  </li>
                )
              }
              return (
                <li
                  key={row.kind === 'top' ? 'top' : row.p.id}
                  ref={el => {
                    rowRefs.current[i] = el
                  }}
                  className={`${own.row} ${own.pickable} ${i === cursor ? own.rowAt : ''}`}
                  onMouseEnter={() => moveTo(i)}
                  onClick={() => pick(row)}
                >
                  {row.kind === 'top' ? (
                    <span className={own.rowName}>Top of the page</span>
                  ) : (
                    <>
                      <span className={own.rowIndex}>{row.index + 1}</span>
                      {pictured && <RowLogo logo={row.p.logo} />}
                      <span className={own.rowName}>
                        {row.p.name}
                        {row.p.featured && (
                          <span className={own.featured}>Featured</span>
                        )}
                      </span>
                      {row.p.category && (
                        <span className={own.category}>{row.p.category}</span>
                      )}
                    </>
                  )}
                  <span className={own.after}>
                    {row.kind === 'top' ? 'put it first' : 'put it after'}
                  </span>
                </li>
              )
            })}
            {rows.length === 0 && (
              <li className={`${own.row} ${styles.note}`}>
                <span className={own.rowNone}>
                  No listing on the page matches.
                </span>
              </li>
            )}
          </ol>
        </div>
      )}
    </section>
  )
}
