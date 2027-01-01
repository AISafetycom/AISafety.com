'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import Button from '@/components/Button'
import FeedbackForm, {
  FORM_TITLES,
  whatNext,
  type FeedbackDraft,
} from '@/components/FeedbackForm'
import FormPage, { FormPageThanks } from '@/components/FormPage'
import { trackFeedbackForm } from '@/lib/analytics'
import { FORM_PAGES } from '@/lib/feedback-form'
import type { FeedbackKind } from '@/lib/site-feedback'
import { useLinkedPage } from '@/lib/useLinkedPage'

const TEXT: Record<FeedbackKind, { intro?: string; sent: string }> = {
  correction: {
    intro: "Tell us about anything that's wrong or out of date in a listing.",
    sent: 'Your correction has been sent.',
  },
  feedback: {
    intro:
      "Tell us what you think of the site or our newsletters. It's anonymous unless you add your email.",
    sent: 'Your feedback has been sent.',
  },
  contact: {
    sent: 'Your message has been sent.',
  },
}

/** /correction, /feedback and /contact: the site's own forms, each on a page
 *  to link to from a newsletter, Discord, an email or a printed QR code. On
 *  the site itself the same form opens as a pop-up where the visitor is
 *  (FeedbackPopover). Like /suggest, they have only the menu's logo
 *  (LayoutShell). */
export default function FeedbackFormPage({ kind }: { kind: FeedbackKind }) {
  const linkedResource = useLinkedPage()
  const [sent, setSent] = useState<FeedbackDraft | null>(null)

  const opened = useRef(false)
  useEffect(() => {
    if (opened.current) return
    opened.current = true
    trackFeedbackForm('open', kind, 'link')
  }, [kind])

  if (sent) {
    return (
      <FormPage>
        <FormPageThanks />
        <p className="color-teal-grey-300">
          {TEXT[kind].sent} {whatNext(kind, sent)}
        </p>
        <div className="flex padding-top-40px">
          <Button as={Link} href="/" variant="clear-border">
            Go to the homepage
          </Button>
        </div>
      </FormPage>
    )
  }

  const { intro } = TEXT[kind]

  return (
    <FormPage>
      <h1 className={intro ? 'padding-bottom-16px' : 'padding-bottom-40px'}>
        {FORM_TITLES[kind]}
      </h1>
      {intro && (
        <p className="color-teal-grey-300 padding-bottom-40px">{intro}</p>
      )}
      <FeedbackForm
        kind={kind}
        entry="link"
        path={FORM_PAGES[kind]}
        className="gap-32px"
        linkedResource={kind === 'correction' ? linkedResource : undefined}
        onSent={setSent}
      />
    </FormPage>
  )
}
