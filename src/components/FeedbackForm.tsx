'use client'

import {
  useEffect,
  useId,
  useMemo,
  useState,
  type ChangeEvent,
  type FormEvent,
  type ReactNode,
} from 'react'
import { flushSync } from 'react-dom'
import Button from '@/components/Button'
import Select from '@/components/Select'
import TextField from '@/components/TextField'
import { trackFeedbackForm } from '@/lib/analytics'
import type { SearchEntry } from '@/lib/data/search-index'
import type { FeedbackEntry } from '@/lib/feedback-form'
import { emailError, focusFirstError } from '@/lib/form-errors'
import { loadListingIndex } from '@/lib/listing-index'
import { findListing, pickableListings } from '@/lib/listing-pick'
import {
  LIMITS,
  RESOURCE_CHOICES,
  type FeedbackKind,
} from '@/lib/site-feedback'
import { sendFeedback } from '@/lib/send-feedback'
import { suggestHref } from '@/lib/suggest-listing'
import { matchSuggestions } from '@/lib/suggestions'

/* The site's correction, feedback and contact form: its boxes, Send, and the
   lines for when something is missing or sending fails. It's in a pop-up
   (FeedbackPopover) and on a page of its own (FeedbackFormPage), which give it
   its heading and, once it's sent, take its place with a thank-you. It posts
   to /api/site-feedback, which saves a row in Airtable. */

export const FORM_TITLES: Record<FeedbackKind, string> = {
  correction: 'Suggest a correction',
  feedback: 'Give feedback',
  contact: 'Contact us',
}

const TEXT: Record<FeedbackKind, { label: string; missing: string }> = {
  correction: { label: "What's wrong?", missing: "Say what's wrong." },
  feedback: { label: 'Your feedback', missing: 'Feedback is required.' },
  contact: { label: 'Your message', missing: 'Message is required.' },
}

export interface FeedbackDraft {
  /** Corrections: the page chosen in the form. */
  resource: string
  /** Corrections: the listing named in the form. */
  listingName: string
  text: string
  email: string
  /** Honeypot: hidden from people, filled in by naive bots. */
  website: string
}

export const EMPTY_DRAFT: FeedbackDraft = {
  resource: '',
  listingName: '',
  text: '',
  email: '',
  website: '',
}

/** The thank-you's last line: what happens to it now. */
export function whatNext(kind: FeedbackKind, draft: FeedbackDraft): string {
  return kind === 'contact' && draft.email.trim()
    ? 'The team will reply by email.'
    : 'The team reads every message.'
}

export default function FeedbackForm({
  kind,
  entry,
  path,
  view,
  quote,
  listing,
  resource: knownResource,
  linkedResource,
  variant,
  className,
  initialDraft = EMPTY_DRAFT,
  onDraft,
  onSent,
  children,
}: {
  kind: FeedbackKind
  /** Where it was opened from, for analytics. */
  entry: FeedbackEntry
  /** The page the visitor is on, and its ?view=. */
  path: string
  view?: string
  /** The text they had selected. */
  quote?: string
  /** Corrections: the listing and its page, when they're known. The form asks
   *  for what isn't. */
  listing?: { name: string; id?: string }
  resource?: string
  /** Corrections: the page chosen in the form until they choose another. */
  linkedResource?: string
  /** The boxes' look: 'teal-alt' in a popover. */
  variant?: 'teal' | 'teal-alt'
  /** The space between the boxes. */
  className: string
  initialDraft?: FeedbackDraft
  /** Called with each change, to keep what's typed. */
  onDraft?: (draft: FeedbackDraft) => void
  onSent: (draft: FeedbackDraft) => void
  /** Goes above the boxes. */
  children?: ReactNode
}) {
  const [draft, setDraft] = useState(initialDraft)
  const [status, setStatus] = useState<
    'editing' | 'sending' | 'error' | 'limited'
  >('editing')
  // Send was pressed before the form was ready: each box that needs something
  // says so, until it has it.
  const [tried, setTried] = useState(false)
  const websiteId = useId()
  // A correction names its listing. From a card it's known; from a button,
  // the visitor types it, and picks the page too when this one isn't a
  // resource page.
  const askListing = kind === 'correction' && !listing
  const askResource = askListing && !knownResource
  // "Which listing?" suggests the site's listings as the name is typed, on
  // the page chosen when there is one, and Send takes only one of them.
  const [index, setIndex] = useState<SearchEntry[] | null>(null)
  const [listingError, setListingError] = useState<
    'ambiguous' | 'unlisted' | null
  >(null)
  useEffect(() => {
    if (!askListing) return
    let live = true
    void loadListingIndex().then(loaded => {
      if (live) setIndex(loaded)
    })
    return () => {
      live = false
    }
  }, [askListing])
  const chosenResource = draft.resource || linkedResource || ''
  const resource = knownResource ?? (chosenResource || undefined)
  const listings = useMemo(
    () => (index ? pickableListings(index, resource) : []),
    [index, resource]
  )
  // Without a page chosen, each suggestion says which page it's on.
  const suggestions = useMemo(
    () =>
      listings.map(l => ({
        value: l.title,
        detail: resource ? undefined : l.resource,
        logo: l.logo,
      })),
    [listings, resource]
  )

  function change(next: FeedbackDraft) {
    setDraft(next)
    onDraft?.(next)
  }

  function set(field: keyof FeedbackDraft) {
    return (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      change({ ...draft, [field]: e.target.value })
  }

  function setListingName(name: string) {
    const next = { ...draft, listingName: name }
    // A listing picked before its page: the page follows from it.
    const match = askResource && !chosenResource && findListing(listings, name)
    if (match && match !== 'ambiguous') next.resource = match.resource
    change(next)
    setListingError(null)
  }

  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (status === 'sending') return
    if (
      (askResource && !chosenResource) ||
      (askListing && !draft.listingName.trim()) ||
      !draft.text.trim() ||
      emailError(draft.email)
    ) {
      // The lines under the boxes are there before the first one is read out.
      flushSync(() => setTried(true))
      focusFirstError(e.currentTarget)
      return
    }
    const found =
      askListing && index ? findListing(listings, draft.listingName) : undefined
    if (askListing && index && (!found || found === 'ambiguous')) {
      setListingError(found ?? 'unlisted')
      if (!found) trackFeedbackForm('no_match', kind, entry)
      return
    }
    const picked = found && found !== 'ambiguous' ? found : undefined
    setStatus('sending')
    const result = await sendFeedback({
      kind,
      text: draft.text,
      email: draft.email,
      quote,
      path,
      view,
      listingName: listing?.name ?? picked?.title ?? draft.listingName,
      listingId: listing?.id ?? picked?.id,
      resource: knownResource ?? (chosenResource || picked?.resource),
      website: draft.website,
    })
    trackFeedbackForm(
      result === 'sent' ? 'sent' : 'error',
      kind,
      entry,
      listing?.id
    )
    if (result === 'sent') onSent(draft)
    else setStatus(result)
  }

  // In the dropdown as they type, and under the box once Send is pressed.
  const noMatch = (
    <>
      No listing on {resource ?? 'the site'} matches.
      <br />
      <a
        href={suggestHref(RESOURCE_CHOICES.find(page => page === resource))}
        target="_blank"
        rel="noopener noreferrer"
        className="link"
        onClick={() => trackFeedbackForm('suggest', kind, entry)}
      >
        Suggest a listing
      </a>
    </>
  )
  const listingMessage =
    listingError === 'ambiguous'
      ? 'Listings on more than one page have this name. Choose the page above.'
      : listingError &&
        (matchSuggestions(suggestions, draft.listingName).length > 0
          ? 'Choose a listing from the list that shows as you type its name.'
          : noMatch)

  // The popover puts the cursor in the first box as it opens
  // (data-autofocus). On a page the attribute does nothing.
  return (
    <form className={`flex flex-col ${className}`} onSubmit={send} noValidate>
      {children}

      {askResource && (
        <Select
          variant={variant}
          label="Which page is it on?"
          options={RESOURCE_CHOICES}
          placeholder="Choose a page"
          value={chosenResource}
          onChange={resource => change({ ...draft, resource })}
          error={tried && !chosenResource ? 'Page is required.' : undefined}
          required
          data-autofocus
        />
      )}

      {askListing && (
        <TextField
          variant={variant}
          label="Which listing?"
          placeholder="Start typing its name"
          suggestions={suggestions}
          onSuggestion={setListingName}
          noSuggestions={index && noMatch}
          value={draft.listingName}
          onChange={e => setListingName(e.target.value)}
          error={
            tried && !draft.listingName.trim()
              ? 'Listing is required.'
              : listingMessage
          }
          maxLength={LIMITS.listingName}
          required
          data-autofocus
        />
      )}

      <TextField
        as="textarea"
        variant={variant}
        label={TEXT[kind].label}
        value={draft.text}
        onChange={set('text')}
        error={tried && !draft.text.trim() ? TEXT[kind].missing : undefined}
        maxLength={LIMITS.text}
        required
        data-autofocus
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
            Something went wrong and it wasn&apos;t sent. Please try again.
          </p>
        )}
        {status === 'limited' && (
          <p className="paragraph-xs color-red-300" role="alert">
            Too many messages from your connection. Please try again in an hour.
          </p>
        )}
      </div>
    </form>
  )
}
