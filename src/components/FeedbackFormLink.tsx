'use client'

import Link from 'next/link'
import type { ReactNode } from 'react'
import {
  FORM_PAGES,
  isPlainClick,
  openFeedbackForm,
  type FeedbackEntry,
} from '@/lib/feedback-form'
import type { FeedbackKind } from '@/lib/site-feedback'

/** A link to the site's correction, feedback or contact form. A plain click
 *  opens it in a pop-up beside the link (FeedbackPopover); a Cmd-click or
 *  middle click opens the form's own page in a new tab. In text:
 *  <FeedbackFormLink kind="contact" className="link">; as a button:
 *  <Button as={FeedbackFormLink} kind="correction">. */
export default function FeedbackFormLink({
  kind,
  entry = 'page',
  onClick,
  className,
  children,
}: {
  /** Which of the site's forms it opens. */
  kind: FeedbackKind
  /** Where on the site it is, for analytics. */
  entry?: FeedbackEntry
  /** Runs on every click, however the form opens (to count it). */
  onClick?: () => void
  className?: string
  children: ReactNode
}) {
  return (
    <Link
      href={FORM_PAGES[kind]}
      // A plain click never goes there, so don't load it ahead of time.
      prefetch={false}
      aria-haspopup="dialog"
      className={className}
      onClick={e => {
        onClick?.()
        if (!isPlainClick(e)) return
        e.preventDefault()
        openFeedbackForm({ kind, entry, trigger: e.currentTarget })
      }}
    >
      {children}
    </Link>
  )
}
