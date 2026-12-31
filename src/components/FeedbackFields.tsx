'use client'

import { useId, type ChangeEvent } from 'react'
import Button from '@/components/Button'
import TextField from '@/components/TextField'
import { emailError } from '@/lib/form-errors'
import { LIMITS, type FeedbackKind } from '@/lib/site-feedback'

/* What every correction, feedback and contact form has: the message, the
   email, Send, and the lines for when sending fails. The pop-up
   (FeedbackPopover) and the /feedback page put them in a <form> of their own,
   which sends with sendFeedback(). */

export interface FeedbackDraft {
  text: string
  email: string
  /** Honeypot: hidden from people, filled in by naive bots. */
  website: string
}

export type FeedbackStatus =
  | 'editing'
  | 'sending'
  | 'sent'
  | 'error'
  | 'limited'

const TEXT: Record<FeedbackKind, { label: string; missing: string }> = {
  correction: { label: "What's wrong?", missing: "Say what's wrong." },
  feedback: { label: 'Your feedback', missing: 'Feedback is required.' },
  contact: { label: 'Your message', missing: 'Message is required.' },
}

export default function FeedbackFields({
  kind,
  variant,
  draft,
  set,
  tried,
  status,
  autoFocus,
  fallbackHref,
}: {
  kind: FeedbackKind
  /** The text boxes' look: 'teal-alt' in a popover. */
  variant?: 'teal' | 'teal-alt'
  draft: FeedbackDraft
  set: (
    field: keyof FeedbackDraft
  ) => (
    e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>
  ) => void
  /** Send was pressed before the form was ready: each box that needs
   *  something says so, until it has it. */
  tried: boolean
  status: FeedbackStatus
  /** The popover puts the cursor in the message box when it opens. */
  autoFocus?: boolean
  /** The Airtable form to offer when sending fails. */
  fallbackHref?: string
}) {
  const websiteId = useId()

  const orAirtable = fallbackHref && (
    <>
      , or use{' '}
      <a
        href={fallbackHref}
        target="_blank"
        rel="noopener noreferrer"
        className="link"
      >
        the form on Airtable
      </a>
    </>
  )

  return (
    <>
      <TextField
        as="textarea"
        variant={variant}
        label={TEXT[kind].label}
        value={draft.text}
        onChange={set('text')}
        error={tried && !draft.text.trim() ? TEXT[kind].missing : undefined}
        maxLength={LIMITS.text}
        required
        data-autofocus={autoFocus || undefined}
      />

      <TextField
        variant={variant}
        type="email"
        label="Your email"
        // Optional on every form, but a message to the team wants a reply, so
        // its box doesn't say so.
        optional={kind === 'contact' ? undefined : '(optional, for a reply)'}
        autoComplete="email"
        placeholder="you@example.com"
        value={draft.email}
        onChange={set('email')}
        error={(tried && emailError(draft.email)) || undefined}
        maxLength={LIMITS.email}
      />

      <div className="visually-hidden" aria-hidden="true">
        <label htmlFor={websiteId}>Website</label>
        <input
          id={websiteId}
          type="text"
          tabIndex={-1}
          autoComplete="off"
          value={draft.website}
          onChange={set('website')}
        />
      </div>

      <div className="flex flex-col gap-8px">
        <div>
          <Button type="submit" loading={status === 'sending'}>
            Send
          </Button>
        </div>
        {status === 'error' && (
          <p className="paragraph-xs color-red-300" role="alert">
            Something went wrong and it wasn&apos;t sent. Please try again
            {orAirtable}.
          </p>
        )}
        {status === 'limited' && (
          <p className="paragraph-xs color-red-300" role="alert">
            Too many messages from your connection. Please try again in an hour
            {orAirtable}.
          </p>
        )}
      </div>
    </>
  )
}
