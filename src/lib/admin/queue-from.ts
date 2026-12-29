import {
  OWNER_MAIL_SUBJECTS,
  SITE_CONTACT,
  SITE_CORRECTIONS,
  SITE_FEEDBACK,
} from '../site-feedback'

// The Queue item a message from the site became, for the "Open in Queue"
// link in the team's email about it (/admin/queue/from/<table>/<record>).
// The email goes out the moment the form is sent, before any item exists, so
// the link names the message's own Airtable row and the item is looked up
// when it is opened.
//
// Every correction becomes an item within minutes. A "Contact us" message or
// feedback only does when it asks for something the Queue handles (a new
// listing, a change to one), so there may be none.
//
// Pure: queue.ts reads the rows.

/** A Queue row as Airtable holds it, only what the lookup needs. */
export interface FromRow {
  id: string
  createdTime: string
  dedupKey: unknown
  targetRecord: unknown
  proposal: unknown
}

/** The form a message came through: where its table keeps the sender's
 *  address, and how the subject of the team's email about it starts. */
export const FORM_TABLES: Record<string, { email: string; subject: string }> = {
  [SITE_CORRECTIONS.table]: {
    email: SITE_CORRECTIONS.email,
    subject: OWNER_MAIL_SUBJECTS.correction,
  },
  [SITE_FEEDBACK.table]: {
    email: SITE_FEEDBACK.email,
    subject: OWNER_MAIL_SUBJECTS.feedback,
  },
  [SITE_CONTACT.table]: {
    email: SITE_CONTACT.email,
    subject: OWNER_MAIL_SUBJECTS.contact,
  },
}

/** How long after a message an item can still be about it. The bot that
 *  makes them runs on a laptop, so a day or more late is normal. */
const DAY_MS = 24 * 60 * 60 * 1000
const MAX_WAIT_MS = 14 * DAY_MS

/** Sent within the last day, so its item may still be on the way: the page
 *  says "yet". */
export function isFresh(sentAt: string, now: number = Date.now()): boolean {
  return now - Date.parse(sentAt) < DAY_MS
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function proposalOf(row: FromRow): Record<string, unknown> {
  if (typeof row.proposal !== 'string') return {}
  try {
    const parsed: unknown = JSON.parse(row.proposal)
    return isObject(parsed) ? parsed : {}
  } catch {
    // The Queue page itself shows a row whose proposal can't be read; here
    // it only means this row can't be matched by what is in it.
    console.warn(`[queue-from] unreadable proposal on ${row.id}`)
    return {}
  }
}

function earliest(rows: FromRow[]): string | null {
  const [first] = [...rows].sort((a, b) =>
    a.createdTime.localeCompare(b.createdTime)
  )
  return first?.id ?? null
}

/** The item that names the row itself: a correction's (its dedup key), or
 *  the one about a listing suggested through a form (its target). The
 *  earliest, since later items about the same listing came from elsewhere. */
export function itemNaming(rows: FromRow[], record: string): string | null {
  return earliest(
    rows.filter(row => {
      const submission = proposalOf(row).submission
      return (
        row.dedupKey === `correction:${record}` ||
        row.targetRecord === record ||
        (isObject(submission) && submission.record === record)
      )
    })
  )
}

/** The item that answers the sender's message. An item made from a "Contact
 *  us" or feedback email knows that email, not the Airtable row, so it is
 *  found by who its reply goes to and the subject it answers. */
export function itemAnswering(
  rows: FromRow[],
  message: { email: string; subject: string; sentAt: string }
): string | null {
  const email = message.email.trim().toLowerCase()
  const sent = Date.parse(message.sentAt)
  if (!email || Number.isNaN(sent)) return null
  return earliest(
    rows.filter(row => {
      const wait = Date.parse(row.createdTime) - sent
      if (!(wait >= 0 && wait <= MAX_WAIT_MS)) return false
      const { reply, also_reply: also } = proposalOf(row)
      return [reply, ...(Array.isArray(also) ? also : [also])].some(
        r =>
          isObject(r) &&
          typeof r.to === 'string' &&
          r.to.trim().toLowerCase() === email &&
          typeof r.subject === 'string' &&
          r.subject.includes(message.subject)
      )
    })
  )
}
