'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import Button from '@/components/Button'
import FeedbackFields, {
  type FeedbackDraft,
  type FeedbackStatus,
} from '@/components/FeedbackFields'
import FormPage, { FormPageThanks } from '@/components/FormPage'
import { trackFeedbackForm } from '@/lib/analytics'
import { emailError, focusFirstError } from '@/lib/form-errors'
import { sendFeedback } from '@/lib/send-feedback'

const EMPTY: FeedbackDraft = { text: '', email: '', website: '' }

export default function FeedbackForm() {
  const [draft, setDraft] = useState(EMPTY)
  const [status, setStatus] = useState<FeedbackStatus>('editing')
  const [tried, setTried] = useState(false)

  const opened = useRef(false)
  useEffect(() => {
    if (opened.current) return
    opened.current = true
    trackFeedbackForm('open', 'feedback', 'link')
  }, [])

  async function send(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (status === 'sending') return
    if (!draft.text.trim() || emailError(draft.email)) {
      // The lines under the boxes are there before the first one is read out.
      flushSync(() => setTried(true))
      focusFirstError(e.currentTarget)
      return
    }
    setStatus('sending')
    const result = await sendFeedback({
      ...draft,
      kind: 'feedback',
      path: '/feedback',
    })
    setStatus(result)
    trackFeedbackForm(result === 'sent' ? 'sent' : 'error', 'feedback', 'link')
  }

  if (status === 'sent') {
    return (
      <FormPage>
        <FormPageThanks />
        <p className="color-teal-grey-300">
          Your feedback has been sent. The team reads every message.
        </p>
        <div className="flex padding-top-40px">
          <Button as={Link} href="/" variant="clear-border">
            Go to the homepage
          </Button>
        </div>
      </FormPage>
    )
  }

  return (
    <FormPage>
      <h1 className="padding-bottom-16px">Give feedback</h1>
      <p className="color-teal-grey-300 padding-bottom-40px">
        Tell us what you think of the site or our newsletters. It&apos;s
        anonymous unless you add your email.
      </p>

      <form className="flex flex-col gap-32px" onSubmit={send} noValidate>
        <FeedbackFields
          kind="feedback"
          draft={draft}
          set={field => e => setDraft({ ...draft, [field]: e.target.value })}
          tried={tried}
          status={status}
        />
      </form>
    </FormPage>
  )
}
