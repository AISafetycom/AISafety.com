'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'
import Button from '@/components/Button'
import FeedbackForm, {
  EMPTY_DRAFT,
  FORM_TITLES,
  whatNext,
  type FeedbackDraft,
} from '@/components/FeedbackForm'
import Popover, { pageBox } from '@/components/Popover'
import { trackFeedbackForm, trackedPath } from '@/lib/analytics'
import { FEEDBACK_FORM_EVENT, type FeedbackRequest } from '@/lib/feedback-form'
import { quoteForForm, resourceForPath } from '@/lib/selection-feedback'
import styles from './FeedbackPopover.module.css'

// The site's correction, feedback and contact form, in a <Popover> right
// where the visitor is (the design follows Vercel's docs feedback box: a text
// box and one Send button).
// Mounted once in the root layout; the selection menu, the footer's links,
// the pages' "Suggest a correction" buttons, the Field map's "Suggest
// correction" item, the pages' links to contact the team and the chatbot open
// it with openFeedbackForm(). Each form also has a page of its own
// (FeedbackFormPage).

// Same shape the server accepts for ?view= (src/lib/site-feedback.ts).
const VIEW_RE = /^[a-z-]{1,40}$/

interface Opened extends FeedbackRequest {
  /** The page it was opened on, as analytics records it. */
  path: string
  view?: string
  /** What was typed into this form before, if it was closed unsent. */
  draft: FeedbackDraft
  /** Counts openings, so each one starts a fresh form. */
  n: number
}

// The name the selected text is marked under while the form is open.
const HIGHLIGHT = 'feedback-quote'

/** What was typed is kept for the same form on the same text, so closing it
 *  by accident (a click on the page) loses nothing. */
function draftKey(o: Pick<Opened, 'kind' | 'path' | 'listing' | 'quote'>) {
  return [o.kind, o.path, o.listing?.name ?? '', o.quote ?? ''].join('\n')
}

export default function FeedbackPopover() {
  const pathname = usePathname()
  const [opened, setOpened] = useState<Opened | null>(null)
  const [open, setOpen] = useState(false)
  // Moving to another page closes it (and coming back doesn't reopen it).
  const [shownOn, setShownOn] = useState(pathname)
  if (pathname !== shownOn) {
    setShownOn(pathname)
    setOpen(false)
  }
  const triggerRef = useRef<HTMLElement | SVGElement | null>(null)
  const drafts = useRef(new Map<string, FeedbackDraft>())

  useEffect(() => {
    function onRequest(e: Event) {
      const request = (e as CustomEvent<FeedbackRequest>).detail
      const path = trackedPath(window.location.pathname)
      const view =
        new URLSearchParams(window.location.search).get('view') ?? undefined
      triggerRef.current = request.trigger
      const quote = request.quote ? quoteForForm(request.quote) : undefined
      const draft =
        drafts.current.get(draftKey({ ...request, path, quote })) ?? EMPTY_DRAFT
      setOpened(prev => ({
        ...request,
        anchor: request.anchor ?? pageBox(request.trigger),
        quote,
        resource:
          request.kind === 'correction'
            ? (request.resource ?? resourceForPath(path, view))
            : undefined,
        path,
        view: view && VIEW_RE.test(view) ? view : undefined,
        draft,
        n: (prev?.n ?? 0) + 1,
      }))
      setOpen(true)
      trackFeedbackForm(
        'open',
        request.kind,
        request.entry,
        request.listing?.id
      )
    }
    window.addEventListener(FEEDBACK_FORM_EVENT, onRequest)
    return () => window.removeEventListener(FEEDBACK_FORM_EVENT, onRequest)
  }, [])

  // The selected text stays marked while the form is open, as if still
  // selected (the ::highlight(feedback-quote) rule in globals.css). Browsers
  // without the CSS Highlight API just don't mark it.
  const range = open ? opened?.range : undefined
  useEffect(() => {
    if (!range || !('highlights' in CSS)) return
    CSS.highlights.set(HIGHLIGHT, new Highlight(range))
    return () => {
      CSS.highlights.delete(HIGHLIGHT)
    }
  }, [range])

  const close = useCallback(() => setOpen(false), [])
  const saveDraft = useCallback((key: string, draft: FeedbackDraft | null) => {
    if (draft) drafts.current.set(key, draft)
    else drafts.current.delete(key)
  }, [])

  if (!opened) return null

  const key = draftKey(opened)

  return (
    <Popover
      open={open}
      onClose={close}
      triggerRef={triggerRef}
      anchor={opened.anchor}
      anchorLines={opened.anchorLines}
      label={FORM_TITLES[opened.kind]}
    >
      <div className="padding-top-24px padding-bottom-24px padding-left-24px padding-right-24px">
        <PopoverForm
          key={opened.n}
          opened={opened}
          onDraft={draft => saveDraft(key, draft)}
          onSent={() => saveDraft(key, null)}
          onClose={() => {
            close()
            triggerRef.current?.focus()
          }}
        />
      </div>
    </Popover>
  )
}

function PopoverForm({
  opened,
  onDraft,
  onSent,
  onClose,
}: {
  opened: Opened
  onDraft: (draft: FeedbackDraft) => void
  onSent: () => void
  onClose: () => void
}) {
  const [sent, setSent] = useState<FeedbackDraft | null>(null)

  const header = (
    <div className="flex items-center justify-between gap-16px">
      <h2 className="paragraph-small-bold">{FORM_TITLES[opened.kind]}</h2>
      {/* An X plainly means close, so no tooltip (Melissa, 23 November
          2026). */}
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

  if (sent) {
    return (
      <div className={`flex flex-col gap-8px ${styles.body}`} role="status">
        {header}
        <p className="paragraph-small">Thanks, it&apos;s been sent.</p>
        <p className="paragraph-small color-teal-grey-300">
          {whatNext(opened.kind, sent)}
        </p>
      </div>
    )
  }

  return (
    <div className={styles.body}>
      <FeedbackForm
        kind={opened.kind}
        entry={opened.entry}
        path={opened.path}
        view={opened.view}
        quote={opened.quote}
        listing={opened.listing}
        resource={opened.resource}
        variant="teal-alt"
        className="gap-16px"
        initialDraft={opened.draft}
        onDraft={onDraft}
        onSent={draft => {
          onSent()
          setSent(draft)
        }}
      >
        {header}

        {opened.quote && (
          <figure className={`padding-left-12px ${styles.quote}`}>
            <blockquote>
              <p className="paragraph-xs color-teal-grey-300">
                &ldquo;{opened.quote}&rdquo;
              </p>
            </blockquote>
            {opened.listing && (
              <figcaption className="paragraph-xs">
                {opened.listing.name}
              </figcaption>
            )}
          </figure>
        )}
      </FeedbackForm>
    </div>
  )
}
