'use client'

import Link from 'next/link'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import Button from '@/components/Button'
import TextField from '@/components/TextField'
import { trackFeedbackForm } from '@/lib/analytics'
import { emailError, focusFirstError } from '@/lib/form-errors'
import { LIMITS } from '@/lib/site-feedback'
import styles from './FeedbackForm.module.css'

type Status = 'editing' | 'sending' | 'sent' | 'error' | 'limited'

/** Sends to /api/site-feedback, as the pop-up does, so what's written here
 *  lands in the same table and the same team email. */
export default function FeedbackForm() {
  const [text, setText] = useState('')
  const [email, setEmail] = useState('')
  /** Honeypot: hidden from people, filled in by naive bots. */
  const [website, setWebsite] = useState('')
  const [status, setStatus] = useState<Status>('editing')
  // Send was pressed before the form was ready: each box that needs something
  // says so, until it has it.
  const [tried, setTried] = useState(false)
  const thanksRef = useRef<HTMLHeadingElement>(null)

  const opened = useRef(false)
  useEffect(() => {
    if (opened.current) return
    opened.current = true
    trackFeedbackForm('open', 'feedback', 'link')
  }, [])

  async function send(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (status === 'sending') return
    if (!text.trim() || emailError(email)) {
      // The lines under the boxes are there before the first one is read out.
      flushSync(() => setTried(true))
      focusFirstError(e.currentTarget)
      return
    }
    setStatus('sending')
    try {
      const res = await fetch('/api/site-feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: 'feedback',
          text,
          email,
          path: '/feedback',
          website,
        }),
      })
      if (res.ok) {
        flushSync(() => setStatus('sent'))
        thanksRef.current?.focus()
        trackFeedbackForm('sent', 'feedback', 'link')
        return
      }
      setStatus(res.status === 429 ? 'limited' : 'error')
    } catch {
      setStatus('error')
    }
    trackFeedbackForm('error', 'feedback', 'link')
  }

  if (status === 'sent') {
    return (
      <Column>
        <h1
          ref={thanksRef}
          tabIndex={-1}
          className={`padding-bottom-16px ${styles.thanks}`}
        >
          Thanks!
        </h1>
        <p className="color-teal-grey-300">
          Your feedback has been sent. The team reads every message.
        </p>
        <div className="flex padding-top-40px">
          <Button as={Link} href="/" variant="clear-border">
            Go to the homepage
          </Button>
        </div>
      </Column>
    )
  }

  return (
    <Column>
      <h1 className="padding-bottom-16px">Give feedback</h1>
      <p className="color-teal-grey-300 padding-bottom-40px">
        Tell us what you think of the site or our newsletters. It&apos;s
        anonymous unless you add your email.
      </p>

      <form className="flex flex-col gap-32px" onSubmit={send} noValidate>
        <TextField
          as="textarea"
          label="Your feedback"
          value={text}
          onChange={e => setText(e.target.value)}
          error={tried && !text.trim() ? 'Feedback is required.' : undefined}
          maxLength={LIMITS.text}
          required
        />

        <TextField
          type="email"
          label="Your email"
          optional="(optional, for a reply)"
          autoComplete="email"
          placeholder="you@example.com"
          value={email}
          onChange={e => setEmail(e.target.value)}
          error={(tried && emailError(email)) || undefined}
          maxLength={LIMITS.email}
        />

        <div className="visually-hidden" aria-hidden="true">
          <label htmlFor="feedback-page-website">Website</label>
          <input
            id="feedback-page-website"
            type="text"
            tabIndex={-1}
            autoComplete="off"
            value={website}
            onChange={e => setWebsite(e.target.value)}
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
              Something went wrong and it wasn&apos;t sent. Please try again.
            </p>
          )}
          {status === 'limited' && (
            <p className="paragraph-xs color-red-300" role="alert">
              Too many messages from your connection. Please try again in an
              hour.
            </p>
          )}
        </div>
      </form>
    </Column>
  )
}

/** The page itself: one column, under the logo (LayoutShell). */
function Column({ children }: { children: ReactNode }) {
  return (
    <main className="container-default padding-top-56px padding-bottom-104px">
      <div className="flex justify-center">
        <div className="width-6-col">{children}</div>
      </div>
    </main>
  )
}
