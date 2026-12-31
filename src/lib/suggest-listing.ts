// The listing suggestion form (/suggest): which page a listing is for, what a
// visitor may send, and what it becomes. /api/suggest checks a submission
// with parseSuggestion, saves suggestionFields() as a row in that page's own
// Airtable table, the one its Airtable form filled, and emails the team
// suggestionMail().
//
// The row is unpublished and holds only what was sent, exactly as the Airtable
// forms left it: Comb and the Queue take a new row with an email, or with no
// comments, for a visitor's suggestion. So nothing here adds a comment.
//
// Pure: no fetch, no env. The browser imports suggestHref(), correctionHref()
// and the page choices from here too.

import { FORM_PAGES } from '@/lib/feedback-form'
import { parseLink } from '@/lib/parse-link'
import {
  EMAIL_RE,
  escapeHtml,
  queueLink,
  RESOURCE_CHOICES,
} from '@/lib/site-feedback'

export type SuggestPage = (typeof RESOURCE_CHOICES)[number]

interface PageForm {
  /** The page's name in the form's address (?page=events). */
  slug: string
  /** The page, and what the "Go to" button calls it. */
  path: string
  name: string
  /** The Airtable table and its fields, by permanent id, so a rename in
   *  Airtable can't break the form. */
  table: string
  fields: {
    name: string
    link: string
    logo: string
    /** Internal notes, where "Anything else?" went on the Airtable forms. */
    note: string
    email: string
  }
  /** Its Internal notes field holds a single line. */
  oneLineNote?: true
}

export const SUGGEST_PAGES: Record<SuggestPage, PageForm> = {
  Events: {
    slug: 'events',
    path: '/events',
    name: 'Events',
    table: 'tblXbN9swwldwq8f7',
    fields: {
      name: 'fldHDwWtiBFYN9fgf',
      link: 'fldvCJ4pBXAxxSWRo',
      logo: 'fldYAG5RVeT6FbSHa',
      note: 'fldrBhGkVBcNZ0f8j',
      email: 'fldpIG5HddCGMuLVE',
    },
  },
  'Training programs': {
    slug: 'training',
    path: '/training',
    name: 'Training programs',
    table: 'tbli1YSCpIuNY2DvL',
    fields: {
      name: 'fldNq08J2QqQ8SreD',
      link: 'fld1dv9ed8uwiaHh4',
      logo: 'fldlVUH5xZ7sNGv0j',
      note: 'fldm1RcCjucIeWwdP',
      email: 'fldoVL9odRZy8GKlh',
    },
  },
  'Recurring training programs': {
    slug: 'recurring-training',
    path: '/training?view=recurring',
    name: 'Training programs',
    table: 'tblEEIbj6dW5oS4cX',
    fields: {
      name: 'fld2ujguXgAB0VIuH',
      link: 'flda40IiCohiSbKoq',
      logo: 'fld4prSjzf1grRz8g',
      note: 'fldJ2UwW7BSBo89t3',
      email: 'fldeYEApfYo5lGRUj',
    },
  },
  'Field map': {
    slug: 'map',
    path: '/map',
    name: 'Field map',
    table: 'tblvzbGL9q9dOO9Nc',
    fields: {
      name: 'fldqYJa5li27kVOUW', // Long name
      link: 'fldOilqj9tDwl70Rp',
      logo: 'fldIuProl6IeG0wH2', // Logo (for cards)
      note: 'fldAKoSHxmkyCmYoC',
      email: 'fld7XhWUbrxEKRuC2',
    },
  },
  Communities: {
    slug: 'communities',
    path: '/communities',
    name: 'Communities',
    table: 'tbluI5Dll697WiSm8',
    fields: {
      name: 'fld6w8ff8niuQCtF8',
      link: 'flddg6m5nLsQS48Kw',
      logo: 'fldAOv9unizM1MOoh',
      note: 'fldZITAbcI0SqKOqo',
      email: 'fldlq6dWTu3zWI838',
    },
  },
  'Self-study': {
    slug: 'self-study',
    path: '/self-study',
    name: 'Self-study',
    table: 'tblRNYJ0m1cmJXKKk',
    fields: {
      name: 'fldQQt1WHmasrayDD',
      link: 'fldkkeUHGbVSFit1g',
      logo: 'fldtcSqZB0sKbzVCK',
      note: 'fldSeZyTnPy3oO6CV',
      email: 'fldlJlVc27m5KvMEk',
    },
    oneLineNote: true,
  },
  Funding: {
    slug: 'funding',
    path: '/funding',
    name: 'Funding',
    table: 'tblzMTLDZWZKqTxrq',
    fields: {
      name: 'fldsFpgVduYnNuYkN',
      link: 'fldpc3AO5j2k3PU3b', // Website
      logo: 'fldVVx7c5jJRvKxDB',
      note: 'fldo82HP626SJfuNm',
      email: 'fldbyQXzxRvntxBHZ',
    },
  },
  'Media channels': {
    slug: 'media-channels',
    path: '/media-channels',
    name: 'Media channels',
    table: 'tblCTOMzyH3vILL5I',
    fields: {
      name: 'fldsju0ew5KYrY3Qa',
      link: 'fldvCayjHmj5GuBoE',
      logo: 'fldhHGt6N9SSWjUXG', // Image
      note: 'fldhQmeBoWi9ATldj',
      email: 'fldOcZo3VkgLiRKgb',
    },
  },
  Advisors: {
    slug: 'advisors',
    path: '/advisors',
    name: 'Advisors',
    table: 'tblf3KKYnmgcjVGhD',
    fields: {
      name: 'fldDCHQmcF8HLOz5S',
      link: 'fldAOckkk19f4aNTm',
      logo: 'fldlN4rEUvhZBt8Bk',
      note: 'fld7zpjZtDiexMNzE',
      email: 'fldD6BHgk5f0n3q7u',
    },
  },
  'Founder toolkit': {
    slug: 'founders',
    path: '/founders',
    name: 'Founder toolkit',
    table: 'tbl59Ye8oxvPjoVJv',
    fields: {
      name: 'fldylwo2fwYtfMqM8',
      link: 'fldWDaTU33sdnQC5A',
      logo: 'fld2MY1ilx2i6Gqll', // Image
      note: 'fldsbnFHmPir9KwVd',
      email: 'fldjD2LeHW9Yt8FdU',
    },
  },
}

/** The form with its page already chosen, for a page's own button. */
export function suggestHref(page?: SuggestPage): string {
  return page ? `/suggest?page=${SUGGEST_PAGES[page].slug}` : '/suggest'
}

/** The correction form's own page, with the listing's page already chosen. */
export function correctionHref(page: SuggestPage): string {
  return `${FORM_PAGES.correction}?page=${SUGGEST_PAGES[page].slug}`
}

/** The page a ?page= names, when it names one. */
export function pageFromSlug(slug: unknown): SuggestPage | undefined {
  return RESOURCE_CHOICES.find(page => SUGGEST_PAGES[page].slug === slug)
}

export const SUGGEST_LIMITS = {
  name: 200,
  link: 2000,
  note: 5000,
  email: 320,
} as const

export interface Suggestion {
  page: SuggestPage
  name: string
  /** With https:// in front, if it was left out. */
  link: string
  note?: string
  email?: string
}

export type ParsedSuggestion =
  | { ok: true; suggestion: Suggestion }
  | { ok: false; error: string }

/** Check a suggestion from the browser. Every field is length-capped and
 *  shape-checked; anything wrong is refused rather than trimmed. */
export function parseSuggestion(form: {
  get(name: string): unknown
}): ParsedSuggestion {
  const str = (name: string) => {
    const value = form.get(name)
    return typeof value === 'string' ? value.trim() : ''
  }
  const page = RESOURCE_CHOICES.find(p => p === str('page'))
  if (!page) return { ok: false, error: 'unknown page' }

  const name = str('name').replace(/\s+/g, ' ')
  if (!name) return { ok: false, error: 'missing name' }
  if (name.length > SUGGEST_LIMITS.name) {
    return { ok: false, error: 'name too long' }
  }

  const typed = str('link')
  const parsed = parseLink(typed)
  if (typed.length > SUGGEST_LIMITS.link || !parsed) {
    return { ok: false, error: 'bad link' }
  }
  // As typed, apart from a missing https:// or the slashes left out of one.
  const link = /^https?:\/\//i.test(typed)
    ? typed
    : /^https?:/i.test(typed)
      ? parsed.href
      : `https://${typed}`

  // A form sends each line's end as \r\n.
  const note = str('note').replace(/\r\n/g, '\n')
  if (note.length > SUGGEST_LIMITS.note) {
    return { ok: false, error: 'note too long' }
  }

  const email = str('email')
  if (email && (email.length > SUGGEST_LIMITS.email || !EMAIL_RE.test(email))) {
    return { ok: false, error: 'bad email' }
  }

  return {
    ok: true,
    suggestion: {
      page,
      name,
      link,
      ...(note && { note }),
      ...(email && { email }),
    },
  }
}

/** The Airtable table and the row's fields, by field id. */
export function suggestionFields(s: Suggestion): {
  table: string
  fields: Record<string, string>
} {
  const { table, fields: f, oneLineNote } = SUGGEST_PAGES[s.page]
  const note = oneLineNote ? s.note?.replace(/\s+/g, ' ') : s.note
  return {
    table,
    fields: {
      [f.name]: s.name,
      [f.link]: s.link,
      ...(note && { [f.note]: note }),
      ...(s.email && { [f.email]: s.email }),
    },
  }
}

/** The start of the team's email subject. The Queue finds these emails by
 *  these words, as it does the correction form's (OWNER_MAIL_SUBJECTS). */
export const SUGGESTION_MAIL_SUBJECT = 'AISafety.com suggestion'

/** What became of the logo: none was sent, it's on the row, or Airtable didn't
 *  take it. */
export type LogoOutcome = 'none' | 'saved' | 'failed'

const LOGO_WORDS: Record<LogoOutcome, string> = {
  none: 'none given',
  saved: 'on the Airtable row',
  failed: "sent, but it couldn't be saved",
}

/** The email to the team about a new suggestion. As in the other forms' emails
 *  (ownerMail), it links to the suggestion in the Queue, its plain-text part
 *  has the Airtable link the owner's mail tools need, and it comes from
 *  "AISafety.com Forms" <forms@aisafety.com>. */
export function suggestionMail(
  s: Suggestion,
  recordUrl: string,
  logo: LogoOutcome
): {
  subject: string
  text: string
  html: string
  fromName: 'AISafety.com Forms'
  replyTo?: string
} {
  const heading = 'Someone suggested a listing on the site.'
  const rows: [string, string][] = [
    // First, as in ownerMail, so a screenshot can start below it. It also has
    // to stay above anything a visitor can word freely: the owner's mail tools
    // take the first "Email:" they find.
    ['Email', s.email || 'none given'],
    ['Page', s.page],
    ['Name', s.name],
    ['Link', s.link],
    ['Logo', LOGO_WORDS[logo]],
  ]
  const text = [
    heading,
    '',
    ...rows.map(([k, v]) => `${k}: ${v}`),
    '',
    ...(s.note ? ['Note:', s.note, ''] : []),
    `Airtable: ${recordUrl}`,
  ].join('\n')
  const html = [
    `<p>${heading}</p>`,
    `<p>${rows.map(([k, v]) => `<b>${k}</b>: ${escapeHtml(v)}`).join('<br>')}</p>`,
    ...(s.note
      ? [`<p><b>Note</b>:<br>${escapeHtml(s.note).replace(/\n/g, '<br>')}</p>`]
      : []),
    `<p><a href="${escapeHtml(queueLink(recordUrl))}">Open in Queue</a></p>`,
  ].join('\n')
  return {
    subject: `${SUGGESTION_MAIL_SUBJECT}: ${s.name}`.slice(0, 200),
    text,
    html,
    fromName: 'AISafety.com Forms',
    // "Reply all" goes to whoever sent it, with the other teammate on Cc.
    ...(s.email && { replyTo: s.email }),
  }
}
