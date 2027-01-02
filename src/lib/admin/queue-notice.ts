/*
  A week's notice before a policy org goes on the map (Bryce, 10 Dec 2026:
  "before adding policy orgs (i.e. those with their first category
  Governance) we email them saying we're going to add them in 1 week. If
  they don't object after a week, we add them" → "Yes, build it").

  Publish on a /map addition whose FIRST Category is Governance does not
  tick Publish?. It writes the page's edits to the record, marks the row
  Accepted and puts a `notice` block on its proposal: {at, by}. The Mac
  worker's `notice` duty (~/Queue notice.py) does the rest:
  - finds the org's public email (Fable) and saves the notice as a Gmail
    draft from his template ("Just letting you know that I've queued up X
    to be added to AISafety.com/map next week …") → `to`, `draft`,
    `drafted_at`;
  - once someone sends it: `sent_at`, and `publish_on` a week later;
  - a week on with no answer from them, ticks Publish? → row Applied;
  - an answer (or a bounce) puts the row back to Pending with their words
    in Error (`replied`): Publish then puts it live at once;
  - no public email → back to Pending with the contact form in Error
    (`none`): whoever decides sends the notice there and presses Publish
    again, which starts the week from that press (`manual_at`,
    `publish_on`);
  - the person who asked for the listing is part of the org, so they know
    (`skipped`): it goes live at once;
  - the draft deleted without being sent → back to Pending, and the block
    `withdrawn`, so the next Publish starts afresh.
  Undo of a hold whose notice is not out yet marks the block `withdrawn`
  (the Mac deletes the unsent draft). One already out keeps its week:
  Publish again holds it to the same day.

  Dependency-free, so the page and the server share it.
*/

import { draftBoxOf, otherSender, type DraftBox } from './queue-drafts'

export const NOTICE_KEY = 'notice'
export const NOTICE_DAYS = 7
const DAY_MS = 24 * 60 * 60 * 1000

export interface Notice {
  /** When Publish started the hold. */
  at: string | null
  /** The address the notice goes to, once the Mac found it. */
  to: string | null
  /** The draft is in Gmail, not sent yet. */
  draftedAt: string | null
  /** Whose Gmail that draft is in (queue-drafts.ts). */
  box: DraftBox
  sentAt: string | null
  /** When the Mac publishes it, unless they answer first. */
  publishOn: string | null
  /** No public email: sent another way (a contact form) by hand. */
  none: boolean
  contactForm: string | null
  manualAt: string | null
  /** Their answer (or a bounce), which brought the row back. */
  replied: {
    at: string | null
    from: string | null
    text: string | null
  } | null
  /** No notice was needed (the person asking is part of the org). */
  skipped: string | null
}

function str(v: unknown): string | null {
  return typeof v === 'string' && v.trim() ? v.trim() : null
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v)
}

/** Pure: the proposal's `notice` block, or null when there is none or it
 *  was withdrawn. */
export function noticeOf(v: unknown): Notice | null {
  if (!isRecord(v) || str(v.withdrawn)) return null
  const r = isRecord(v.replied) ? v.replied : null
  return {
    at: str(v.at),
    to: str(v.to),
    draftedAt: str(v.drafted_at),
    box: draftBoxOf(v),
    sentAt: str(v.sent_at),
    publishOn: str(v.publish_on),
    none: Boolean(str(v.none)),
    contactForm: str(v.contact_form),
    manualAt: str(v.manual_at),
    replied: r ? { at: str(r.at), from: str(r.from), text: str(r.text) } : null,
    skipped: str(v.skipped),
  }
}

/** Pure: nothing is left to wait for, so a Publish now puts the listing
 *  live: they answered (whoever decides has read it), no notice was
 *  needed, or the week is over. */
export function noticeGiven(n: Notice | null, now: string): boolean {
  if (!n) return false
  if (n.replied || n.skipped) return true
  return Boolean(n.publishOn && Date.parse(n.publishOn) <= Date.parse(now))
}

/** Pure: the first Category, as Airtable holds the multi-select. */
export function firstCategory(categories: unknown): string | null {
  if (Array.isArray(categories)) return str(categories[0])
  return str(categories)
}

/** Pure: whether a Publish on this item holds it for the week's notice
 *  instead of putting it live. */
export function needsNotice(
  item: { type: string; page: string | null; notice?: Notice | null },
  categories: unknown,
  now: string
): boolean {
  return (
    item.type === 'Add' &&
    item.page === '/map' &&
    firstCategory(categories) === 'Governance' &&
    !noticeGiven(item.notice ?? null, now)
  )
}

/** Pure: the `notice` block a Publish writes, from the one on the row
 *  (raw). A block the Mac left with no address (`none`) means the notice
 *  went another way by hand: the week starts now. One under way (a draft
 *  waiting in Gmail, or the notice out) keeps what the Mac wrote, its day
 *  included. A withdrawn one starts afresh, passing its unsent draft on
 *  for the Mac to delete. */
export function noticeHold(
  prev: unknown,
  at: string,
  by: string | null
): Record<string, unknown> {
  const who = by ? { by } : {}
  if (isRecord(prev) && !str(prev.withdrawn)) {
    if (str(prev.none) && !str(prev.manual_at)) {
      return {
        ...prev,
        at,
        ...who,
        manual_at: at,
        publish_on: new Date(
          Date.parse(at) + NOTICE_DAYS * DAY_MS
        ).toISOString(),
      }
    }
    return { ...prev, at, ...who }
  }
  const stale = isRecord(prev) ? staleDrafts(prev) : []
  return { at, ...who, ...(stale.length ? { old_drafts: stale } : {}) }
}

/** A notice draft for the Mac to delete, and the mailbox it is in. */
export interface OldDraft {
  id: string
  mailbox: string
}

/** Drafts of a withdrawn notice nobody sent and the Mac has not deleted
 *  yet (`cleaned`), for it to delete. */
function staleDrafts(prev: Record<string, unknown>): OldDraft[] {
  const old = Array.isArray(prev.old_drafts)
    ? prev.old_drafts.filter(
        (d): d is OldDraft =>
          isRecord(d) &&
          typeof d.id === 'string' &&
          typeof d.mailbox === 'string'
      )
    : []
  const draft = str(prev.draft)
  if (!draft || str(prev.sent_at) || str(prev.cleaned)) return old
  return [{ id: draft, mailbox: str(prev.mailbox) ?? 'bryce' }, ...old]
}

/** Pure: the block after an Undo of the hold. One whose notice is out (by
 *  email or by hand) stays as it is: they have been told, and a later
 *  Publish keeps the day they were given. Null when it is unchanged. */
export function noticeWithdrawn(
  prev: unknown,
  at: string
): Record<string, unknown> | null {
  if (!isRecord(prev) || str(prev.withdrawn)) return null
  if (str(prev.sent_at) || str(prev.manual_at)) return null
  return { ...prev, withdrawn: at }
}

/** Pure: "17 December" (UTC, the site's day). */
function dayOf(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  })
}

/** Pure: the notice is still to go out, so the week has not started and the
 *  listing stays off the site until someone sends it. */
export function noticeUnsent(n: Notice): boolean {
  return !n.publishOn
}

/** Pure: what a held addition waits for, for its row under "Not live yet". */
export function noticeStep(n: Notice, me: string | null = null): string {
  if (n.publishOn) return `Goes live ${dayOf(n.publishOn)} unless they object`
  if (!n.draftedAt) return 'Email being drafted'
  const other = otherSender(n.box, me)
  return other ? `${other} hasn’t sent the email` : 'Email unsent in your Gmail'
}

/** Pure: the same anywhere else, where nothing around it says so. */
export function noticeLabel(n: Notice, me: string | null = null): string {
  const step = noticeStep(n, me)
  if (!noticeUnsent(n)) return step
  return `Not live: ${step.replace(/^Email/, 'email')}`
}

/** Pure: the box on a held addition's card (Bryce, 2 Jan 2027, on Amodo
 *  Design, published three minutes before and not on the map: "Let's make
 *  this somehow obvious in Queue"). */
export function noticeBox(
  n: Notice,
  me: string | null = null
): { head: string; text: string } {
  if (n.publishOn) {
    return {
      head: `Goes live ${dayOf(n.publishOn)}`,
      text: 'They’ve been emailed. It goes live by itself unless they object.',
    }
  }
  const other = otherSender(n.box, me)
  const to = n.to ?? 'them'
  return {
    head: 'Not live yet',
    text: !n.draftedAt
      ? 'The email telling them is being drafted. It goes live a week after that’s sent.'
      : other
        ? `${other} needs to send the email to ${to}. It goes live a week later.`
        : `Send the email to ${to}, in your Gmail drafts. It goes live a week later.`,
  }
}

/** Pure: the same box before Publish is pressed, and the button's words, on
 *  an item Publish would hold (needsNotice). */
export function noticeAhead(n: Notice | null): {
  head: string
  text: string
  button: string
} {
  if (n?.publishOn) {
    const day = dayOf(n.publishOn)
    return {
      head: `Goes live ${day}`,
      text: 'They’ve been emailed.',
      button: `Publish ${day}`,
    }
  }
  return {
    head: 'One week’s notice',
    // No public email was found: the contact form is in the item's error.
    text: n?.none
      ? 'Send them the notice first, then press Publish to start the week.'
      : 'They get an email first. It goes live a week after that’s sent, unless they object.',
    button: 'Publish in a week',
  }
}
