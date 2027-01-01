// The site's own correction, feedback and contact form (FeedbackPopover):
// what a visitor may send, and what it becomes. /api/site-feedback checks a
// submission with parseSubmission, saves airtableFields() as a row in the
// same Airtable table the old Airtable forms filled (Site corrections, Site
// feedback or Contact), and emails the team ownerMail(), because Airtable only
// sends its "someone responded" email for its own forms. The admin mail
// script's "team" kind decides who that is: the team's work addresses, with
// the owner's Gmail on Bcc so the Mac's tools still find it there.
//
// Pure: no fetch, no env. The browser imports the types and RESOURCE_CHOICES
// from here too.

import { SITE_PAGES } from './site-pages'

export type FeedbackKind = 'correction' | 'feedback' | 'contact'

/** The Airtable tables and fields (by permanent id, so a rename in Airtable
 *  can't break the form). */
export const SITE_CORRECTIONS = {
  table: 'tblKm44KngUDniaDR',
  correction: 'fld7aBFN6bZntVnJu', // Correction
  resource: 'fldE915IDhW7dl6l7', // Resource
  listingName: 'fldD9QzddUt7ykaP6', // Listing name
  email: 'fldKzmpX8bHqQOgYD', // Submitter's email
  page: 'fldjbYKywTkcmgRVn', // Page (added 22 November 2026, for this form)
} as const

export const SITE_FEEDBACK = {
  table: 'tblzTFjkQ4v7G6saq',
  feedback: 'fldWHcUnzZARMJFg3', // Feedback
  email: 'fldz6XExBZiU9Cyvc', // Submitter's email
  page: 'fldJQYQx6QRAOZX5t', // Page
} as const

/** "Contact us": a message to the team. The email is optional, as on the
 *  other two forms. The table has no Page field; the team's email gives the
 *  page. */
export const SITE_CONTACT = {
  table: 'tblHxEuvRUlQ5e3KQ',
  message: 'fldEYHgz1BTx1jUwy', // Message
  email: 'fld9ovfRDfOD4WOEi', // Submitter's email
} as const

/** The corrections table's "Resource" choices a visitor can pick, in the
 *  order the nav lists the pages. "Volunteer projects" is left out: that page
 *  was retired in October 2026. */
export const RESOURCE_CHOICES = [
  'Events',
  'Training programs',
  'Recurring training programs',
  'Field map',
  'Communities',
  'Self-study',
  'Funding',
  'Media channels',
  'Advisors',
  'Founder toolkit',
] as const

/** The site's address in links put into Airtable and emails. Built on the
 *  server from the page's path, never taken from the visitor. */
export const SITE_ORIGIN = 'https://aisafety.com'

export const LIMITS = {
  text: 5000,
  quote: 600,
  listingName: 200,
  email: 320,
  path: 200,
} as const

export interface Submission {
  kind: FeedbackKind
  /** What the visitor wrote: what's wrong, their feedback, or their
   *  message. */
  text: string
  /** The text they had selected on the page, when they came from the
   *  selection menu. */
  quote?: string
  /** The page's path, e.g. '/events'. */
  path: string
  /** The page's ?view=, when it has one (Training's recurring programs). */
  view?: string
  /** The card's listing, when the text was on one. */
  listingName?: string
  listingId?: string
  /** Corrections: the corrections table's Resource choice. */
  resource?: string
  email?: string
}

export type ParseResult =
  | { ok: true; submission: Submission }
  | { ok: false; error: string }

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
// A site path: letters, digits, dashes, underscores and slashes only. Keeps
// anything odd (a private stats token has its own route and is never sent)
// out of Airtable and the owner's email.
const PATH_RE = /^\/[A-Za-z0-9/_-]*$/
const VIEW_RE = /^[a-z-]{1,40}$/
const RECORD_ID_RE = /^rec[A-Za-z0-9]{14}$/

function str(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

/** Check a submission from the browser. Every field is length-capped and
 *  shape-checked; anything wrong is refused rather than trimmed, so what
 *  reaches Airtable is exactly what the visitor saw. */
export function parseSubmission(body: unknown): ParseResult {
  if (!body || typeof body !== 'object') {
    return { ok: false, error: 'not an object' }
  }
  const b = body as Record<string, unknown>
  const kind = b.kind
  if (kind !== 'correction' && kind !== 'feedback' && kind !== 'contact') {
    return { ok: false, error: 'unknown kind' }
  }
  // A message to the team stands alone: no quote, listing or page choice.
  const contact = kind === 'contact'

  const text = str(b.text)
  if (!text) return { ok: false, error: 'missing text' }
  if (text.length > LIMITS.text) return { ok: false, error: 'text too long' }

  const path = str(b.path)
  if (!PATH_RE.test(path) || path.length > LIMITS.path) {
    return { ok: false, error: 'bad path' }
  }

  const quote = str(b.quote).replace(/\s+/g, ' ')
  if (quote.length > LIMITS.quote) return { ok: false, error: 'quote too long' }

  const view = str(b.view)
  if (view && !VIEW_RE.test(view)) return { ok: false, error: 'bad view' }

  const listingName = str(b.listingName).replace(/\s+/g, ' ')
  if (listingName.length > LIMITS.listingName) {
    return { ok: false, error: 'listing name too long' }
  }

  const listingId = str(b.listingId)
  if (listingId && !RECORD_ID_RE.test(listingId)) {
    return { ok: false, error: 'bad listing id' }
  }

  const resource = str(b.resource)
  if (resource && !(RESOURCE_CHOICES as readonly string[]).includes(resource)) {
    return { ok: false, error: 'unknown resource' }
  }

  const email = str(b.email)
  if (email && (email.length > LIMITS.email || !EMAIL_RE.test(email))) {
    return { ok: false, error: 'bad email' }
  }

  return {
    ok: true,
    submission: {
      kind,
      text,
      path,
      ...(!contact && quote && { quote }),
      ...(view && { view }),
      ...(!contact && listingName && { listingName }),
      ...(!contact && listingId && { listingId }),
      ...(kind === 'correction' && resource && { resource }),
      ...(email && { email }),
    },
  }
}

/** A link back to where the visitor was: the page, its view, and the card
 *  when the text was on one. */
export function pageLink(s: Submission): string {
  return (
    SITE_ORIGIN +
    s.path +
    (s.view ? `?view=${encodeURIComponent(s.view)}` : '') +
    (s.listingId ? `#${s.listingId}` : '')
  )
}

/** The text that goes into the Correction, Feedback or Message field. From the
 *  selection menu it starts with the quote and the link back, as the
 *  prefilled Airtable form did, so the Queue reads it the same way. */
export function messageText(s: Submission): string {
  if (!s.quote) return s.text
  return `"${s.quote}"\n${pageLink(s)}\n\n${s.text}`
}

/** The page as the Page field records it ('events', 'home'), the
 *  same as the footer's feedback link always did. */
export function pageValue(path: string): string {
  return path.replace(/^\//, '') || 'home'
}

/** The Airtable table and the row's fields, by field id. */
export function airtableFields(s: Submission): {
  table: string
  fields: Record<string, string>
} {
  if (s.kind === 'correction') {
    const f = SITE_CORRECTIONS
    return {
      table: f.table,
      fields: {
        [f.correction]: messageText(s),
        [f.page]: pageValue(s.path),
        ...(s.resource && { [f.resource]: s.resource }),
        ...(s.listingName && { [f.listingName]: s.listingName }),
        ...(s.email && { [f.email]: s.email }),
      },
    }
  }
  if (s.kind === 'contact') {
    const f = SITE_CONTACT
    return {
      table: f.table,
      fields: {
        [f.message]: messageText(s),
        ...(s.email && { [f.email]: s.email }),
      },
    }
  }
  const f = SITE_FEEDBACK
  return {
    table: f.table,
    fields: {
      [f.feedback]: messageText(s),
      [f.page]: pageValue(s.path),
      ...(s.email && { [f.email]: s.email }),
    },
  }
}

/** The start of the team's email subject. The team replies to the visitor
 *  in that thread, so the subject reads well to them: "AISafety.com
 *  feedback: Donation guide" (Bryce, 9 December 2026: "(site form)" was
 *  redundant and the slug read badly). The Queue and the admin's Gmail
 *  search find these emails by these words, and by "(site form)" for the
 *  ones sent before. */
export const OWNER_MAIL_SUBJECTS = {
  correction: 'AISafety.com correction',
  feedback: 'AISafety.com feedback',
  contact: 'AISafety.com message',
} as const

/** Pages outside SITE_PAGES whose name isn't just their path in words. */
const OTHER_PAGE_NAMES: Record<string, string> = {
  '/': 'Home page',
  '/developers': 'Data API',
  // The forms' own pages: not about any one page.
  '/contact': 'General',
  '/feedback': 'General',
  '/media': 'Press and media',
  '/newsletter': 'Newsletters',
}

/** The page's name as a visitor knows it: 'Donation guide' for
 *  /donation-guide, the nav's name for every resource page, and the path in
 *  words ('Listing policy') for the rest. */
export function pageName(s: Pick<Submission, 'path' | 'view'>): string {
  const path = s.path.replace(/\/+$/, '') || '/'
  if (path === '/training' && s.view === 'recurring') {
    return 'Recurring training programs'
  }
  const page = Object.values(SITE_PAGES).find(p => p.path === path)
  if (page) return page.title
  if (OTHER_PAGE_NAMES[path]) return OTHER_PAGE_NAMES[path]
  const words = (path.split('/').filter(Boolean)[0] ?? '')
    .replace(/[-_]+/g, ' ')
    .trim()
  if (!words) return 'Home page'
  return words.charAt(0).toUpperCase() + words.slice(1)
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/** The Queue's link for a row a form saved, from the row's Airtable link:
 *  /admin/queue/from/… opens the item the row became (queue-from.ts). */
export function queueLink(recordUrl: string): string {
  const [table, record] = new URL(recordUrl).pathname.split('/').slice(-2)
  return `${SITE_ORIGIN}/admin/queue/from/${table}/${record}`
}

/** The email to the owner about a new submission: what was sent, from where,
 *  and the link to it in the Queue. The plain-text part, which Gmail doesn't
 *  show, has the Airtable link instead: the owner's mail tools find the row
 *  by it. It comes from "AISafety.com Forms" <forms@aisafety.com>,
 *  so the quote in a reply to the visitor shows the team's address. */
export function ownerMail(
  s: Submission,
  recordUrl: string
): {
  subject: string
  text: string
  html: string
  fromName: 'AISafety.com Forms'
  replyTo?: string
} {
  const correction = s.kind === 'correction'
  const about = correction
    ? s.listingName || s.resource || pageName(s)
    : pageName(s)
  const subject = `${OWNER_MAIL_SUBJECTS[s.kind]}: ${about}`.slice(0, 200)
  const rows: [string, string][] = [
    // First, so a screenshot shared with the team can start below it and leave
    // the visitor's address out.
    ['Email', s.email || 'none given'],
    ['Page', pageLink(s)],
    ...(correction && s.resource
      ? ([['Resource', s.resource]] as [string, string][])
      : []),
    ...(s.listingName
      ? ([['Listing', s.listingName]] as [string, string][])
      : []),
  ]
  const heading = correction
    ? 'Someone suggested a correction on the site.'
    : s.kind === 'contact'
      ? 'Someone sent a message through the site.'
      : 'Someone sent feedback on the site.'
  const label =
    s.kind === 'correction'
      ? "What's wrong"
      : s.kind === 'contact'
        ? 'Message'
        : 'Feedback'
  const text = [
    heading,
    '',
    ...rows.map(([k, v]) => `${k}: ${v}`),
    '',
    ...(s.quote ? [`Selected text: "${s.quote}"`, ''] : []),
    `${label}:`,
    s.text,
    '',
    `Airtable: ${recordUrl}`,
  ].join('\n')
  const html = [
    `<p>${escapeHtml(heading)}</p>`,
    `<p>${rows.map(([k, v]) => `<b>${k}</b>: ${escapeHtml(v)}`).join('<br>')}</p>`,
    ...(s.quote
      ? [`<p><b>Selected text</b>: &ldquo;${escapeHtml(s.quote)}&rdquo;</p>`]
      : []),
    `<p><b>${escapeHtml(label)}</b>:<br>${escapeHtml(s.text).replace(/\n/g, '<br>')}</p>`,
    `<p><a href="${escapeHtml(queueLink(recordUrl))}">Open in Queue</a></p>`,
  ].join('\n')
  return {
    subject,
    text,
    html,
    fromName: 'AISafety.com Forms',
    // "Reply all" goes to the visitor, with the other teammate on Cc.
    ...(s.email && { replyTo: s.email }),
  }
}
