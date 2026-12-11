'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Button from '@/components/Button'
import Popover, { type PageBox } from '@/components/Popover'
import TextField from '@/components/TextField'
import {
  CHANGE_LIMITS,
  safeQuery,
  type ChangeListingInfo,
} from '@/lib/admin/change-request'
import { CHANGE_TOOL_COOKIE, CHANGE_TOOL_ON_KEY } from '@/lib/admin/change-tool'
import styles from './ChangeListing.module.css'

// "Change a listing" on the listing pages, for people with Queue edit access
// (src/lib/admin/change-request.ts has the picture). Fetched only by a
// browser the Queue page has marked (ChangeListingLoader), so none of this
// reaches a visitor. The mark grants nothing: the pill shows only once the
// route says this browser's sign-in may use the tool, and every request
// is checked again there.
//
// A pill at the bottom of the page turns it on. While it is on, a
// right-click on a listing's card opens the form in place of the browser's
// menu (Shift + right-click still gives the browser's), and on a touch
// screen a tap on a card does. The form takes what should change and up to
// four screenshots, and posts them to /api/admin/queue/change-request.
// Nothing is written to the listing: the request becomes a Queue item.

const API = '/api/admin/queue/change-request'
const RECORD_ID_RE = /^rec[A-Za-z0-9]{14}$/

/** What a screenshot is shrunk to before it is sent: four of them fit in
 *  the 3 MB one request may carry. */
const PICTURE_TARGET_BYTES = 700_000
const SEEN_AS_IS = ['image/png', 'image/jpeg', 'image/webp', 'image/gif']
/** Long side in pixels and JPEG quality, tried in turn until one fits. */
const SHRINK_STEPS: [number, number][] = [
  [1600, 0.85],
  [1280, 0.8],
  [1024, 0.7],
  [800, 0.6],
]

interface Picture {
  id: number
  blob: Blob
  /** A link this page made for the thumbnail. */
  url: string
}

interface Draft {
  text: string
  pictures: Picture[]
}

interface Target {
  record: string
  /** The card's title, shown until the server says the listing's name. */
  name: string
  /** The card's words, sent along. */
  card: string
  anchor: PageBox
  /** Counts openings, so each one reads the listing afresh. */
  n: number
}

/** The listing card a press landed on, with its record id: a list card
 *  carries the id as its element id (ListingCard), a featured card as
 *  data-listing-id (FeaturedCard). */
function cardOf(
  target: EventTarget | null
): { el: HTMLElement; record: string } | null {
  const el =
    target instanceof Element
      ? target.closest<HTMLElement>('li.card[id], li[data-listing-id]')
      : null
  const record = el?.dataset.listingId || el?.id || ''
  return el && RECORD_ID_RE.test(record) ? { el, record } : null
}

/** An element's words as a person reads them: without the notes kept for
 *  screen readers ("opens in new tab", a meta row's "Location:"). */
function shownText(el: Element | null): string {
  if (!el) return ''
  const copy = el.cloneNode(true) as Element
  for (const hidden of copy.querySelectorAll('.visually-hidden')) {
    hidden.remove()
  }
  // Block elements run together in textContent: a space between each.
  for (const block of copy.querySelectorAll('p, h3, li, div')) {
    block.append(' ')
  }
  return (copy.textContent ?? '').replace(/\s+/g, ' ').trim()
}

/** A picture as the form sends it: as it came when Fable can see it and it
 *  is small, else drawn again as a JPEG that fits. */
async function shrink(file: Blob): Promise<Blob> {
  if (SEEN_AS_IS.includes(file.type) && file.size <= PICTURE_TARGET_BYTES) {
    return file
  }
  const bitmap = await createImageBitmap(file)
  try {
    for (const [side, quality] of SHRINK_STEPS) {
      const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(bitmap.width * scale))
      canvas.height = Math.max(1, Math.round(bitmap.height * scale))
      const ctx = canvas.getContext('2d')
      if (!ctx) break
      // A JPEG has no see-through parts: they would come out black.
      ctx.fillStyle = 'white'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      const blob = await new Promise<Blob | null>(done =>
        canvas.toBlob(done, 'image/jpeg', quality)
      )
      if (blob && blob.size <= PICTURE_TARGET_BYTES) return blob
    }
  } finally {
    bitmap.close()
  }
  throw new Error('That picture could not be made small enough to send.')
}

function base64Of(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '')
    reader.onerror = () => reject(new Error('A screenshot could not be read.'))
    reader.readAsDataURL(blob)
  })
}

function forget(pictures: Picture[]) {
  for (const p of pictures) URL.revokeObjectURL(p.url)
}

// What was typed for a listing, by record id, kept while the page is open
// so a click outside the form loses nothing.
const drafts = new Map<string, Draft>()

export default function ChangeListing() {
  // A mouse right-clicks; a touch screen taps.
  const [mouse] = useState(() => window.matchMedia('(hover: hover)').matches)
  // With a mouse the switch is remembered; on a touch screen it starts off
  // each time, since while it is on a tap no longer opens a card's link.
  const [on, setOn] = useState(() => {
    if (!mouse) return false
    try {
      return window.localStorage.getItem(CHANGE_TOOL_ON_KEY) === '1'
    } catch {
      return false
    }
  })
  const [target, setTarget] = useState<Target | null>(null)
  const [open, setOpen] = useState(false)
  const [gone, setGone] = useState(false)
  // The mark only says this browser once opened the Queue: the pill waits
  // until the server says the sign-in may still use the tool.
  const [allowed, setAllowed] = useState(false)
  const cardRef = useRef<HTMLElement | null>(null)

  const toggle = () => {
    const next = !on
    setOn(next)
    if (!next) setOpen(false)
    if (!mouse) return
    try {
      if (next) window.localStorage.setItem(CHANGE_TOOL_ON_KEY, '1')
      else window.localStorage.removeItem(CHANGE_TOOL_ON_KEY)
    } catch {
      // Private browsing: the switch just isn't remembered.
    }
  }

  useEffect(() => {
    if (!on || !allowed) return
    const openFor = (
      { el: card, record }: { el: HTMLElement; record: string },
      x: number,
      y: number
    ) => {
      cardRef.current = card
      setTarget(prev => ({
        record,
        name: shownText(card.querySelector('h3')),
        card: shownText(card).slice(0, CHANGE_LIMITS.card),
        // The form hangs from where the press was, not from the whole card.
        anchor: { left: x, right: x, top: y, bottom: y },
        n: (prev?.n ?? 0) + 1,
      }))
      setOpen(true)
    }
    const onContextMenu = (e: MouseEvent) => {
      // Shift + right-click is the browser's own menu.
      if (e.shiftKey) return
      const card = cardOf(e.target)
      if (!card) return
      e.preventDefault()
      openFor(card, e.pageX, e.pageY)
    }
    const onClick = (e: MouseEvent) => {
      if (mouse || e.button !== 0) return
      const card = cardOf(e.target)
      if (!card) return
      // Before the card's own click handling (CardClicks), which would open
      // its link.
      e.preventDefault()
      e.stopImmediatePropagation()
      openFor(card, e.pageX, e.pageY)
    }
    window.addEventListener('contextmenu', onContextMenu, true)
    window.addEventListener('click', onClick, true)
    return () => {
      window.removeEventListener('contextmenu', onContextMenu, true)
      window.removeEventListener('click', onClick, true)
    }
  }, [on, mouse, allowed])

  // Drafts and their thumbnails' links are let go when the tool leaves the
  // page.
  useEffect(
    () => () => {
      for (const d of drafts.values()) forget(d.pictures)
      drafts.clear()
    },
    []
  )

  const close = useCallback(() => setOpen(false), [])

  // Signed out, or no longer someone with Queue edit access: the mark comes
  // off this browser and the tool goes.
  const signedOut = useCallback(() => {
    document.cookie = `${CHANGE_TOOL_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`
    setOpen(false)
    setGone(true)
  }, [])

  useEffect(() => {
    const stop = new AbortController()
    fetch(`${API}?check=1`, { signal: stop.signal, cache: 'no-store' })
      .then(res => {
        if (res.status === 401 || res.status === 403) signedOut()
        else if (res.ok) setAllowed(true)
      })
      .catch(() => {
        // Offline or the check failed: the pill stays hidden this time.
      })
    return () => stop.abort()
  }, [signedOut])

  if (gone || !allowed) return null

  return (
    <>
      <button
        type="button"
        className={`paragraph-xs ${styles.pill}`}
        aria-pressed={on}
        onClick={toggle}
      >
        <span
          aria-hidden="true"
          className={styles.dot}
          data-on={on || undefined}
        />
        {on
          ? mouse
            ? 'Right-click a card to change it'
            : 'Tap a card to change it'
          : 'Change a listing'}
        {on && <span className="color-teal-grey-300">· Turn off</span>}
      </button>
      {target && (
        <Popover
          open={open}
          onClose={close}
          triggerRef={cardRef}
          anchor={target.anchor}
          label="Change a listing"
        >
          <div className="padding-top-24px padding-bottom-24px padding-left-24px padding-right-24px">
            <ChangeForm
              key={`${target.record}/${target.n}`}
              target={target}
              draft={drafts.get(target.record)}
              onDraft={draft => {
                if (draft) drafts.set(target.record, draft)
                else drafts.delete(target.record)
              }}
              onClose={close}
              onSignedOut={signedOut}
            />
          </div>
        </Popover>
      )}
    </>
  )
}

type Status =
  | { kind: 'editing' }
  | { kind: 'sending' }
  | { kind: 'sent'; saved: boolean }
  | { kind: 'error'; message: string }

let nextPictureId = 1

function ChangeForm({
  target,
  draft,
  onDraft,
  onClose,
  onSignedOut,
}: {
  target: Target
  draft: Draft | undefined
  onDraft: (draft: Draft | null) => void
  onClose: () => void
  onSignedOut: () => void
}) {
  const [text, setText] = useState(draft?.text ?? '')
  const [pictures, setPictures] = useState<Picture[]>(draft?.pictures ?? [])
  const [pictureError, setPictureError] = useState('')
  const [status, setStatus] = useState<Status>({ kind: 'editing' })
  // The listing as the server has it: null while it is being read, a
  // string when the read failed.
  const [info, setInfo] = useState<ChangeListingInfo | string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const stop = new AbortController()
    fetch(`${API}?record=${target.record}`, {
      signal: stop.signal,
      cache: 'no-store',
    })
      .then(async res => {
        if (res.status === 401 || res.status === 403) {
          onSignedOut()
          return
        }
        const body = (await res.json()) as ChangeListingInfo & {
          error?: string
        }
        setInfo(res.ok ? body : (body.error ?? `HTTP ${res.status}`))
      })
      .catch((e: unknown) => {
        if (stop.signal.aborted) return
        console.warn('Change a listing: the listing could not be read', e)
        setInfo('The listing could not be checked.')
      })
    return () => stop.abort()
  }, [target.record, onSignedOut])

  const keep = (next: Draft) => {
    onDraft(next.text || next.pictures.length ? next : null)
  }

  const add = async (files: File[]) => {
    setPictureError('')
    const room = CHANGE_LIMITS.pictures - pictures.length
    if (files.length > room) {
      setPictureError(
        `At most ${CHANGE_LIMITS.pictures} screenshots go with one request.`
      )
    }
    const added: Picture[] = []
    for (const file of files.slice(0, Math.max(0, room))) {
      try {
        const blob = await shrink(file)
        added.push({
          id: nextPictureId++,
          blob,
          url: URL.createObjectURL(blob),
        })
      } catch (e) {
        console.warn('Change a listing: a picture was not added', e)
        setPictureError(
          e instanceof Error && e.message.startsWith('That picture')
            ? e.message
            : `${file.name || 'That file'} is not a picture this can send.`
        )
      }
    }
    if (!added.length) return
    setPictures(prev => {
      const next = [...prev, ...added]
      keep({ text, pictures: next })
      return next
    })
  }

  const remove = (id: number) => {
    setPictureError('')
    setPictures(prev => {
      forget(prev.filter(p => p.id === id))
      const next = prev.filter(p => p.id !== id)
      keep({ text, pictures: next })
      return next
    })
  }

  const send = async (e: React.FormEvent) => {
    e.preventDefault()
    if (status.kind === 'sending') return
    setStatus({ kind: 'sending' })
    try {
      const res = await fetch(API, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          record: target.record,
          text,
          path: window.location.pathname,
          query: safeQuery(window.location.search),
          card: target.card,
          pictures: await Promise.all(
            pictures.map(async p => ({ data: await base64Of(p.blob) }))
          ),
        }),
      })
      if (res.status === 401) {
        onSignedOut()
        return
      }
      const body = (await res.json().catch(() => ({}))) as {
        saved?: boolean
        error?: string
      }
      if (!res.ok || typeof body.saved !== 'boolean') {
        setStatus({
          kind: 'error',
          message: body.error ?? `It was not sent (HTTP ${res.status}).`,
        })
        return
      }
      forget(pictures)
      onDraft(null)
      setStatus({ kind: 'sent', saved: body.saved })
    } catch (err) {
      console.warn('Change a listing: sending failed', err)
      setStatus({
        kind: 'error',
        message: 'It was not sent: the site could not be reached.',
      })
    }
  }

  const listing = info && typeof info === 'object' ? info : null
  const name = listing?.name || target.name || 'This listing'
  const blocked = listing?.blocked ?? null

  const header = (
    <div className="flex items-center justify-between gap-16px">
      <h2 className="paragraph-small-bold">Change a listing</h2>
      <Button
        variant="clear"
        size="xs"
        icon="/images/icons/x.svg"
        iconPosition="only"
        aria-label="Close"
        tooltip={false}
        onClick={onClose}
      />
    </div>
  )

  if (status.kind === 'sent') {
    return (
      <div className={`flex flex-col gap-8px ${styles.body}`} role="status">
        {header}
        {status.saved ? (
          <>
            <p className="paragraph-small">Sent for {name}.</p>
            <p className="paragraph-small color-teal-grey-300">
              It will be in the{' '}
              <a
                href="/admin/queue"
                target="_blank"
                rel="noopener"
                className="link"
              >
                Queue
              </a>{' '}
              within about five minutes. Nothing on the listing has changed.
            </p>
          </>
        ) : (
          <>
            <p className="paragraph-small">Checked, but not saved.</p>
            <p className="paragraph-small color-teal-grey-300">
              This is not the live site, so nothing goes to the Queue from here.
              The request was only written to the server log.
            </p>
          </>
        )}
      </div>
    )
  }

  return (
    <div
      className={styles.body}
      onPaste={e => {
        const files = Array.from(e.clipboardData.files).filter(f =>
          f.type.startsWith('image/')
        )
        if (!files.length) return
        e.preventDefault()
        void add(files)
      }}
      onDragOver={e => e.preventDefault()}
      onDrop={e => {
        e.preventDefault()
        void add(
          Array.from(e.dataTransfer.files).filter(f =>
            f.type.startsWith('image/')
          )
        )
      }}
    >
      <form className="flex flex-col gap-16px" onSubmit={send}>
        {header}

        <div className="flex flex-col gap-4px">
          <p className="paragraph-small">{name}</p>
          {typeof info === 'string' && (
            <p className="paragraph-xs color-teal-grey-300">{info}</p>
          )}
          {blocked && (
            <p className="paragraph-xs color-red-300" role="alert">
              {blocked}
            </p>
          )}
          {listing && listing.open.length > 0 && (
            <div className="paragraph-xs color-teal-grey-300">
              Already in the Queue:
              <ul role="list" className="flex flex-col gap-4px">
                {listing.open.map(item => (
                  <li key={item.id}>
                    <a
                      href={`/admin/queue#${item.id}`}
                      target="_blank"
                      rel="noopener"
                      className="link"
                    >
                      {item.title}
                    </a>{' '}
                    ({item.source})
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <TextField
          as="textarea"
          label="What should change?"
          value={text}
          onChange={e => {
            setText(e.target.value)
            keep({ text: e.target.value, pictures })
          }}
          maxLength={CHANGE_LIMITS.text}
          required
          data-autofocus
        />

        <div className="flex flex-col gap-8px">
          {pictures.length > 0 && (
            <ul role="list" className="flex flex-wrap gap-8px">
              {pictures.map((p, i) => (
                <li key={p.id} className={styles.thumb}>
                  {/* A link this page made for a file the person chose:
                      next/image has nothing to add. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.url} alt={`Screenshot ${i + 1}`} />
                  <span className={styles.remove}>
                    <Button
                      variant="white"
                      size="xs"
                      icon="/images/icons/x-small.svg"
                      iconPosition="only"
                      iconSize={12}
                      aria-label={`Remove screenshot ${i + 1}`}
                      tooltip={false}
                      onClick={() => remove(p.id)}
                    />
                  </span>
                </li>
              ))}
            </ul>
          )}
          <div className="flex items-center gap-12px">
            <Button
              variant="clear-border"
              size="small"
              icon="/images/icons/plus.svg"
              iconPosition="preceding"
              disabled={pictures.length >= CHANGE_LIMITS.pictures}
              onClick={() => fileRef.current?.click()}
            >
              Screenshot
            </Button>
            <p className="paragraph-xs color-teal-grey-300">
              Or paste or drop one here.
            </p>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            multiple
            hidden
            onChange={e => {
              const files = Array.from(e.target.files ?? [])
              e.target.value = ''
              void add(files)
            }}
          />
          {pictureError && (
            <p className="paragraph-xs color-red-300" role="alert">
              {pictureError}
            </p>
          )}
        </div>

        <div className="flex flex-col gap-8px">
          <div>
            <Button
              type="submit"
              loading={status.kind === 'sending'}
              disabled={Boolean(blocked)}
            >
              Send to the Queue
            </Button>
          </div>
          {status.kind === 'error' && (
            <p className="paragraph-xs color-red-300" role="alert">
              {status.message}
            </p>
          )}
          {listing && !listing.saves && (
            <p className="paragraph-xs color-teal-grey-300">
              Not the live site: Send checks the request but saves nothing.
            </p>
          )}
        </div>
      </form>
    </div>
  )
}
