'use client'

/*
  A logo, large (Rob, 16 December 2026: "Sometimes it is hard to see the
  logos when reviewing an item"). A click on any logo in an item's fields
  opens it with the others it is weighed against: the one on the listing,
  the suggested one, and a recolored one's original colors.

  Two ways to look, since one picture at a time hides what differs:
  "Side by side" shows them all; "One at a time" puts them in exactly the
  same place and flips between them (the arrow keys, the names above, or a
  click on the picture), so anything that differs moves. The choice holds
  for the next logo opened.

  While it is open the page's own shortcuts do nothing, so a stray A or X
  never decides the item behind it.
*/

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import Icon from '@/components/Icon'
import { useClosing } from '../motion'
import motion from '../motion.module.css'
import queue from './queue.module.css'
import own from './LogoViewer.module.css'

interface Shot {
  src: string
  label: string
  name: string | null
  /** Pixels, when the browser knows them. */
  size: string | null
  onWhite: boolean
}

interface Opened {
  field: string
  shots: Shot[]
  /** The one clicked. */
  first: number
  /** The Queue's own element, which carries its colors: drawn in there. */
  page: Element
}

const OpenContext = createContext<(clicked: HTMLElement) => void>(() => {})

/** Read off the page at the click, so the viewer shows exactly the pictures
 *  that loaded there: a link that ran out has already given way to the
 *  record's own picture, or to an empty box with nothing to open. */
function readShots(clicked: HTMLElement): Opened | null {
  const set = clicked.closest<HTMLElement>('[data-logo-set]')
  const buttons = set
    ? [...set.querySelectorAll<HTMLElement>('[data-logo]')]
    : [clicked]
  const found = buttons.flatMap(button => {
    const img = button.querySelector('img')
    if (!img) return []
    const shot: Shot = {
      src: img.currentSrc || img.src,
      label: button.dataset.logo ?? '',
      name: button.dataset.logoName ?? null,
      size: img.naturalWidth
        ? `${img.naturalWidth} × ${img.naturalHeight}`
        : null,
      onWhite: button.dataset.logoWhite !== undefined,
    }
    return [{ button, shot }]
  })
  const first = found.findIndex(f => f.button === clicked)
  const page = clicked.closest(`.${queue.queue}`)
  if (first < 0 || !page) return null
  return {
    field: set?.dataset.logoSet || 'Logo',
    shots: found.map(f => f.shot),
    first,
    page,
  }
}

/** A logo that opens large on a click. The logos to compare it with are the
 *  others inside the same `data-logo-set`, whose value names the field. */
export function OpensLarge({
  label,
  name,
  onWhite = false,
  children,
}: {
  /** Which one it is: "Current", "Suggested"… */
  label: string
  name?: string | null
  onWhite?: boolean
  /** The `<img>`. */
  children: ReactNode
}) {
  const open = useContext(OpenContext)
  return (
    <button
      type="button"
      className={own.opens}
      data-logo={label}
      data-logo-name={name ?? undefined}
      data-logo-white={onWhite ? '' : undefined}
      title="View larger"
      aria-label={`View larger: ${label}`}
      onClick={e => open(e.currentTarget)}
    >
      {children}
    </button>
  )
}

/** Wraps the page: holds the one viewer that every OpensLarge opens. */
export default function LogoViewer({ children }: { children: ReactNode }) {
  const [opened, setOpened] = useState<Opened | null>(null)
  const [together, setTogether] = useState(true)
  const [shown, closing] = useClosing(opened)
  const open = useCallback((clicked: HTMLElement) => {
    setOpened(readShots(clicked))
  }, [])
  const close = useCallback(() => setOpened(null), [])
  return (
    <OpenContext.Provider value={open}>
      {children}
      {shown &&
        createPortal(
          <Viewer
            opened={shown}
            closing={closing}
            together={together}
            onTogether={setTogether}
            onClose={close}
          />,
          shown.page
        )}
    </OpenContext.Provider>
  )
}

function Viewer({
  opened: { field, shots, first },
  closing,
  together,
  onTogether,
  onClose,
}: {
  opened: Opened
  closing: boolean
  together: boolean
  onTogether: (together: boolean) => void
  onClose: () => void
}) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [at, setAt] = useState(first)
  const several = shots.length > 1
  const sideBySide = several && together

  // The browser's own modal: over everything, the page behind it out of
  // reach, and focus back on the logo once it closes.
  useLayoutEffect(() => {
    const dialog = dialogRef.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])

  // Every key stops here (on the way down, before the page's own handler on
  // the window). Tab, Enter and Space still work the buttons: those are the
  // browser's doing, not the page's.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      e.stopPropagation()
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
      } else if (
        several &&
        !sideBySide &&
        (e.key === 'ArrowRight' || e.key === 'ArrowLeft')
      ) {
        e.preventDefault()
        const step = e.key === 'ArrowRight' ? 1 : shots.length - 1
        setAt(now => (now + step) % shots.length)
      }
    }
    window.addEventListener('keydown', onKey, true)
    // Back on a phone leaves the item, so the viewer goes with it.
    window.addEventListener('popstate', onClose)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('popstate', onClose)
    }
  }, [several, sideBySide, shots.length, onClose])

  const showOne = (i: number) => {
    setAt(i)
    onTogether(false)
  }

  return (
    <dialog
      ref={dialogRef}
      className={`${own.viewer} ${closing ? motion.fadeOut : motion.fade}`}
      aria-label={`${field}, larger`}
      onCancel={e => {
        e.preventDefault()
        onClose()
      }}
      // A click beside the card, on the dimmed page.
      onClick={e => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className={own.card}>
        <div className={own.head}>
          <span className={own.field}>{field}</span>
          {several && (
            <span className={`${queue.segmented} ${own.segments}`}>
              <button
                type="button"
                className={sideBySide ? queue.segOn : undefined}
                aria-pressed={sideBySide}
                onClick={() => onTogether(true)}
              >
                Side by side
              </button>
              <button
                type="button"
                className={sideBySide ? undefined : queue.segOn}
                aria-pressed={!sideBySide}
                onClick={() => onTogether(false)}
              >
                One at a time
              </button>
            </span>
          )}
          <button
            type="button"
            className={own.close}
            title="Close"
            aria-label="Close"
            onClick={onClose}
          >
            <Icon src="/images/icons/x.svg" size={16} />
          </button>
        </div>

        {several && !sideBySide && (
          <div className={own.names}>
            <span className={`${queue.segmented} ${own.segments}`}>
              {shots.map((s, i) => (
                <button
                  key={i}
                  type="button"
                  className={i === at ? queue.segOn : undefined}
                  aria-pressed={i === at}
                  onClick={() => setAt(i)}
                >
                  {s.label}
                </button>
              ))}
            </span>
            <span>
              <kbd>←</kbd>
              <kbd>→</kbd>
            </span>
          </div>
        )}

        {/* One at a time, they all stay drawn in the same spot and only the
            one picked is visible, so a flip is instant. */}
        <div className={sideBySide ? own.together : own.stacked}>
          {shots.map((s, i) => (
            <figure
              key={i}
              className={`${own.shot} ${!sideBySide && i !== at ? own.hidden : ''}`}
            >
              <button
                type="button"
                className={`${own.stage} ${s.onWhite ? own.onWhite : ''}`}
                disabled={!several}
                title={
                  !several
                    ? undefined
                    : sideBySide
                      ? 'Show one at a time'
                      : 'Show the next one'
                }
                onClick={() =>
                  sideBySide ? showOne(i) : setAt((i + 1) % shots.length)
                }
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={s.src} alt={s.label} />
              </button>
              <figcaption className={own.caption}>
                {(sideBySide || !several) && (
                  <span className={own.label}>{s.label}</span>
                )}
                <span>{[s.name, s.size].filter(Boolean).join(' · ')}</span>
              </figcaption>
            </figure>
          ))}
        </div>
      </div>
    </dialog>
  )
}
