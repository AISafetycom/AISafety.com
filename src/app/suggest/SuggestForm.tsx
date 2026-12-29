'use client'

import Link from 'next/link'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import Button from '@/components/Button'
import FeedbackFormLink from '@/components/FeedbackFormLink'
import ImageUpload from '@/components/ImageUpload'
import Select from '@/components/Select'
import TextField from '@/components/TextField'
import { trackSuggestForm } from '@/lib/analytics'
import type { SearchEntry } from '@/lib/data/search-index'
import { emailError, focusFirstError } from '@/lib/form-errors'
import { loadListingIndex } from '@/lib/listing-index'
import {
  alreadyListed,
  comparableListings,
  type ListedAlready,
} from '@/lib/listing-match'
import { parseLink } from '@/lib/parse-link'
import { RESOURCE_CHOICES } from '@/lib/site-feedback'
import {
  SUGGEST_LIMITS,
  SUGGEST_PAGES,
  type LogoOutcome,
  type SuggestPage,
} from '@/lib/suggest-listing'
import styles from './SuggestForm.module.css'

const CONTACT_FORM =
  'https://airtable.com/appF8XfZUGXtfi40E/pagUmmzVb8OnVvTZS/form'

// Where the link to give isn't obvious.
const LINK_HELP: Partial<Record<SuggestPage, string>> = {
  Communities: "Its website, or a Slack or Discord invite that doesn't expire",
  Advisors: 'The page where people can book a call',
}

const EMPTY = {
  page: '' as SuggestPage | '',
  name: '',
  link: '',
  note: '',
  email: '',
  /** Honeypot: hidden from people, filled in by naive bots. */
  website: '',
}

type Status = 'editing' | 'sending' | 'sent' | 'error' | 'limited'

/** How long after a box is left the lines under it change. Without it, a click
 *  on a button below would miss: the button would move as the box lost its
 *  focus, before the click was done. */
const SETTLE_MS = 200

export default function SuggestForm({
  initialPage = '',
}: {
  initialPage?: SuggestPage | ''
}) {
  const [draft, setDraft] = useState({ ...EMPTY, page: initialPage })
  const [logo, setLogo] = useState<File | null>(null)
  const [logoError, setLogoError] = useState('')
  const [status, setStatus] = useState<Status>('editing')
  const [logoLost, setLogoLost] = useState(false)
  // Send was pressed before the form was ready: each box that needs something
  // says so, until it has it.
  const [tried, setTried] = useState(false)
  // What the name and the link were when their boxes were last left. They're
  // looked at then, not while they're typed.
  const [left, setLeft] = useState({ name: '', link: '' })
  const [index, setIndex] = useState<SearchEntry[] | null>(null)
  const nameRef = useRef<HTMLInputElement>(null)
  const linkRef = useRef<HTMLInputElement>(null)
  const thanksRef = useRef<HTMLHeadingElement>(null)
  // A logo that was chosen and isn't ready yet.
  const preparing = useRef<Promise<File | null> | null>(null)
  const { page } = draft

  const opened = useRef(false)
  useEffect(() => {
    void loadListingIndex().then(setIndex)
    if (opened.current) return
    opened.current = true
    trackSuggestForm('open', initialPage)
  }, [initialPage])

  const listings = useMemo(
    () => (index && page ? comparableListings(index, page) : []),
    [index, page]
  )
  const settledName = left.name === draft.name ? left.name : ''
  const settledLink = left.link === draft.link ? left.link : ''
  const found = useMemo(
    () => alreadyListed(listings, { name: settledName, link: settledLink }),
    [listings, settledName, settledLink]
  )

  // Each listing it names is recorded once.
  const named = useRef(new Set<string>())
  useEffect(() => {
    for (const listing of [found.name, found.link]) {
      if (!listing || named.current.has(listing.id)) continue
      named.current.add(listing.id)
      trackSuggestForm('notice', page, listing.id)
    }
  }, [found, page])

  function set(field: keyof typeof EMPTY) {
    return (e: {
      target: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
    }) => setDraft({ ...draft, [field]: e.target.value })
  }

  function leave(field: keyof typeof left) {
    return (e: React.FocusEvent<HTMLInputElement>) => {
      const { value } = e.target
      window.setTimeout(
        () => setLeft(before => ({ ...before, [field]: value })),
        SETTLE_MS
      )
    }
  }

  async function send(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (status === 'sending') return
    const now = { name: draft.name, link: draft.link }
    if (
      !page ||
      !now.name.trim() ||
      !parseLink(now.link) ||
      emailError(draft.email)
    ) {
      // The lines under the boxes are there before the first one is read out.
      flushSync(() => {
        setTried(true)
        setLeft(now)
      })
      focusFirstError(e.currentTarget)
      return
    }
    // Someone can go straight from the link to Send, so both are looked at once
    // more. A listing they haven't been shown yet holds it, this once.
    const shown = [found.name?.id, found.link?.id]
    const match = alreadyListed(listings, now)
    const unseen = (l: ListedAlready | null) => !!l && !shown.includes(l.id)
    const box = unseen(match.name)
      ? nameRef
      : unseen(match.link)
        ? linkRef
        : null
    if (box) {
      flushSync(() => setLeft(now))
      box.current?.focus()
      return
    }

    setStatus('sending')
    let file = logo
    while (preparing.current) {
      file = await preparing.current
      if (!file && !preparing.current) {
        // It won't do, and the line under it says so.
        setStatus('editing')
        return
      }
    }
    const body = new FormData()
    for (const [field, value] of Object.entries(draft)) {
      body.append(field, value)
    }
    if (file) body.append('logo', file)
    try {
      const res = await fetch('/api/suggest', { method: 'POST', body })
      if (res.ok) {
        const saved = (await res.json()) as { logo: LogoOutcome }
        flushSync(() => {
          setLogoLost(saved.logo === 'failed')
          setStatus('sent')
        })
        thanksRef.current?.focus()
        trackSuggestForm('sent', page)
        return
      }
      if (res.status === 422) {
        setLogoError("We couldn't open that image. Try another one.")
        setStatus('editing')
      } else {
        setStatus(res.status === 429 ? 'limited' : 'error')
      }
    } catch {
      setStatus('error')
    }
    trackSuggestForm('error', page)
  }

  function startAgain() {
    // The same page and email will often do for the next one.
    setDraft({ ...EMPTY, page, email: draft.email })
    setLogo(null)
    setLogoError('')
    setTried(false)
    flushSync(() => setStatus('editing'))
    nameRef.current?.focus()
  }

  const notice = (listing: ListedAlready | null): ReactNode =>
    listing && (
      <>
        <a
          href={listing.href}
          target="_blank"
          rel="noopener noreferrer"
          className="link"
          onClick={() => trackSuggestForm('notice_click', page, listing.id)}
        >
          {listing.title}
        </a>{' '}
        is already listed. You can still send yours if it&apos;s different.
      </>
    )

  if (status === 'sent' && page) {
    const { path, name } = SUGGEST_PAGES[page]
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
          Your suggestion has been sent.{' '}
          {draft.email.trim()
            ? "We'll email you once we've reviewed it."
            : 'The team reviews every suggestion.'}
          {logoLost &&
            " The logo didn't come through, so we'll look for it ourselves."}
        </p>
        <div className="flex flex-wrap gap-16px padding-top-40px">
          <Button onClick={startAgain}>Suggest another</Button>
          <Button as={Link} href={path} variant="clear-border">
            Go to {name}
          </Button>
        </div>
      </Column>
    )
  }

  const contactLink = (
    <FeedbackFormLink kind="contact" href={CONTACT_FORM} className="link">
      contact us
    </FeedbackFormLink>
  )

  return (
    <Column>
      <h1 className="padding-bottom-16px">Suggest a listing</h1>
      <p className="color-teal-grey-300 padding-bottom-40px">
        See our{' '}
        <a
          href="/listing-policy"
          target="_blank"
          rel="noopener noreferrer"
          className="link"
        >
          listing policy
        </a>{' '}
        for an idea of what we do and don&apos;t accept.
      </p>

      <form className="flex flex-col gap-32px" onSubmit={send} noValidate>
        <Select
          label="Which page is it for?"
          options={RESOURCE_CHOICES}
          placeholder="Choose a page"
          value={page}
          onChange={set('page')}
          error={tried && !page ? 'Page is required.' : undefined}
          required
        />

        <TextField
          label="Name"
          inputRef={nameRef}
          value={draft.name}
          onChange={set('name')}
          onBlur={leave('name')}
          error={
            tried && !draft.name.trim()
              ? 'Listing name is required.'
              : undefined
          }
          notice={notice(found.name)}
          maxLength={SUGGEST_LIMITS.name}
          autoComplete="off"
          required
        />

        <TextField
          label="Link"
          inputMode="url"
          placeholder="https://example.com"
          inputRef={linkRef}
          value={draft.link}
          onChange={set('link')}
          onBlur={leave('link')}
          helper={page ? LINK_HELP[page] : undefined}
          error={
            !draft.link.trim()
              ? tried
                ? 'Link is required.'
                : undefined
              : settledLink && !parseLink(settledLink)
                ? "That doesn't look like a web address."
                : undefined
          }
          notice={notice(found.link)}
          maxLength={SUGGEST_LIMITS.link}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          required
        />

        <ImageUpload
          label="Logo"
          optional
          value={logo}
          onChange={file => {
            setLogo(file)
            setLogoError('')
          }}
          onPreparing={file => {
            preparing.current = file
            void file.finally(() => {
              if (preparing.current === file) preparing.current = null
            })
          }}
          error={logoError || undefined}
        />

        <TextField
          as="textarea"
          label="Anything else we should know?"
          optional
          value={draft.note}
          onChange={set('note')}
          maxLength={SUGGEST_LIMITS.note}
        />

        <TextField
          type="email"
          label="Your email"
          optional
          helper="Only for questions about your suggestion, and to tell you if it's listed"
          autoComplete="email"
          placeholder="you@example.com"
          value={draft.email}
          onChange={set('email')}
          error={(tried && emailError(draft.email)) || undefined}
          maxLength={SUGGEST_LIMITS.email}
        />

        <div className="visually-hidden" aria-hidden="true">
          <label htmlFor="suggest-website">Website</label>
          <input
            id="suggest-website"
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
              {found.name || found.link ? 'Send anyway' : 'Send'}
            </Button>
          </div>
          {status === 'error' && (
            <p className="paragraph-xs color-red-300" role="alert">
              Something went wrong and it wasn&apos;t sent. Please try again, or{' '}
              {contactLink}.
            </p>
          )}
          {status === 'limited' && (
            <p className="paragraph-xs color-red-300" role="alert">
              Too many suggestions from your connection. Please try again in an
              hour, or {contactLink}.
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
