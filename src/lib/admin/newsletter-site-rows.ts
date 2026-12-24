/*
  "Use this … on the site too" for every line of a newsletter card that the
  site's listing shows, not only its title and description (Rob, 9 December
  2026: "the 'Use this description on the site too' should be on all fields
  that appear on the site"). Pure: which listing field(s) a card line comes
  from, and the Airtable values that make the site's card say what the
  editor typed. newsletter-listing.ts does the write.

  A card line is the site's own wording of one or more fields (events/card.ts,
  training/card.ts, funding/card.ts with funding-meta.ts), so the text is read
  back the way those builders write it: "Grant size: $5k – $35k" is the Grant
  size (display) field, "Applications close 31 Dec 2026" is Application status
  + Deadline, "4 – 6 Dec 2026" is Start date + End date, "May 2027" is Dates
  (approximate), an option field takes only an option it already has. Text the site couldn't have written
  is refused with a line saying what it can say, never guessed at. Two lines
  have no way back: an event's time (no Airtable field) and a training
  program's "9 days · Starts 12 Oct 2026" (the length is worked out from two
  dates).

  Field ids are the ones src/lib/data/events.ts, training.ts and funding.ts
  read.
*/

import { roughPeriod } from '../event-dates'

export type ListingTable = 'events' | 'training' | 'funding'

/** Which kind of card a line is on (newsletter.ts `cardKind`). */
export type CardKind = ListingTable

/** A card line the site's listing shows. */
export type SiteRow =
  | 'title'
  | 'desc'
  | 'link'
  | 'status'
  | 'who'
  | 'grant'
  | 'place'
  | 'dates'
  | 'host'
  | 'cost'
  | 'apply'
  | 'stipend'
  | 'hours'
  | 'entry'
  | 'focus'

/** The tables whose listings show each line. */
export const SITE_ROW_TABLES: Record<SiteRow, readonly ListingTable[]> = {
  title: ['events', 'training', 'funding'],
  desc: ['events', 'training', 'funding'],
  link: ['events', 'training', 'funding'],
  status: ['funding'],
  who: ['funding'],
  grant: ['funding'],
  place: ['events', 'training'],
  dates: ['events'],
  host: ['events'],
  cost: ['events'],
  apply: ['events', 'training'],
  stipend: ['training'],
  hours: ['training'],
  entry: ['training'],
  focus: ['training'],
}

export function isSiteRow(x: unknown): x is SiteRow {
  return (
    typeof x === 'string' &&
    Object.prototype.hasOwnProperty.call(SITE_ROW_TABLES, x)
  )
}

/** What the record comment and the page call each line. */
export const SITE_ROW_NAMES: Record<SiteRow, string> = {
  title: 'Name',
  desc: 'Description',
  link: 'Link',
  status: 'Application status',
  who: 'Who can apply',
  grant: 'Grant size',
  place: 'Location',
  dates: 'Dates',
  host: 'Host',
  cost: 'Cost',
  apply: 'Deadline',
  stipend: 'Stipend',
  hours: 'Time commitment',
  entry: 'Entry bar',
  focus: 'Focus',
}

/** The fields each table's listing is drawn from. */
export const LISTING_FIELDS = {
  events: {
    name: 'fldHDwWtiBFYN9fgf', // Name
    description: 'fldAdLfIFJlJYD3Fm', // Description
    url: 'fldvCJ4pBXAxxSWRo', // URL
    mode: 'fldDGWhpZDJQEGf8Q', // Mode
    location: 'fldqvyFLWjImT4n1y', // Location
    startDate: 'fldsDuvoXahPLGYEN', // Start date
    endDate: 'fldAAtwTu3POfROpi', // End date
    datesApprox: 'fldf4V4N6LJDLPxcb', // Dates (approximate)
    deadline: 'fldRhQqHVTVvGFM3k', // Deadline
    deadlineType: 'fldkz9cW2FkG8xHac', // Deadline type
    notYetOpen: 'fldF96eidqxAMF08c', // Applications/registrations not yet open?
    host: 'fldNKTGHFtf4EptQ7', // Host name
    cost: 'fldcgDGeUkOAFdnWg', // Cost
  },
  training: {
    name: 'fldNq08J2QqQ8SreD', // Name
    description: 'fldIRngvk0vjSwjh8', // Description
    url: 'fld1dv9ed8uwiaHh4', // URL
    mode: 'fldh2n93X7R478mDW', // Mode
    location: 'fldbXDQcn21eXLIsj', // Location
    deadline: 'fldoBOQpi5ZC6TnwU', // Deadline
    notYetOpen: 'fldEJLrVPCpawJ6vU', // Applications not yet open?
    stipend: 'fldttliZeFMxWW9Hb', // Stipend
    timeCommitment: 'fld55R10v0Pz6Gaxp', // Time commitment
    entryBar: 'fldNGM0Z7xQciYeDW', // Entry bar
    focus: 'fldvXetgmH68KXi64', // Focus
  },
  funding: {
    name: 'fldsFpgVduYnNuYkN', // Name
    description: 'fldBm7ZehvD2anFg8', // Description
    url: 'fldpc3AO5j2k3PU3b', // Website
    applicationStatus: 'fldD8GVcdVy4Vonaa', // Application status
    deadline: 'fldv6IKA9WMDJNTbT', // Deadline
    whoCanApply: 'fldubjbVV9Df9MXbk', // Who can apply
    grantSize: 'flddVCzyFr56x9NLs', // Grant size (display)
  },
} as const

/** The options of the option fields a card line can set, as Airtable
 *  names them (a write must use an existing option: the API can't add one
 *  with the right color). */
const OPTIONS = {
  whoCanApply: ['Individuals', 'Nonprofits', 'For-profits', 'Universities'],
  cost: [
    'Free',
    'Free (assistance available)',
    'Free (cash prize available)',
    'Pay to attend',
    'Pay to attend (assistance available)',
  ],
  stipend: ['No stipend', 'Expenses covered', 'Stipend included'],
  timeCommitment: ['Full-time', 'Part-time'],
  entryBar: ['Low', 'Mid', 'High'],
  focus: ['General', 'Technical', 'Governance'],
  fundingStatus: [
    'Applications open',
    'Not currently accepting applications',
    'Invite only, no applications',
  ],
} as const

/** Pure: the listing line a card field is, or null when the site's listing
 *  has no such line (an event's time, a training program's dates, a line
 *  Pen wrote). `label` is the editor's name for it (newsletter.ts
 *  `fieldLabel`). */
export function siteRowOf(
  kind: CardKind,
  field: { name: string; label: string; value: string }
): SiteRow | null {
  if (field.name === 'title') return 'title'
  if (field.name === 'desc') return 'desc'
  const byLabel: Record<CardKind, Record<string, SiteRow>> = {
    funding: {
      'Accepting applications': 'status',
      'Who can apply': 'who',
      'Grant size': 'grant',
    },
    events: {
      Location: 'place',
      Dates: 'dates',
      Host: 'host',
      Cost: 'cost',
      Applications: 'apply',
    },
    training: {
      Location: 'place',
      Stipend: 'stipend',
      'Time commitment': 'hours',
      'Entry bar': 'entry',
      Focus: 'focus',
      Applications: 'apply',
    },
  }
  const row = byLabel[kind][field.label]
  if (row) return row
  // A training card's Focus row has the target icon, which the editor calls
  // "Detail" unless it was added here.
  if (kind === 'training' && /^focus:/i.test(field.value.trim())) return 'focus'
  return null
}

export type ListingValues =
  | {
      /** Field id → value, ready for an Airtable PATCH. */
      fields: Record<string, string | string[] | boolean | null>
      /** Something the editor should know the write left alone. */
      note?: string
    }
  | { error: string }

const clean = (s: string) => s.replace(/\s+/g, ' ').trim()

const MONTHS: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
}

function isoDate(day: number, month: number, year: number): string | null {
  const d = new Date(Date.UTC(year, month - 1, day))
  if (
    d.getUTCFullYear() !== year ||
    d.getUTCMonth() !== month - 1 ||
    d.getUTCDate() !== day
  )
    return null
  return d.toISOString().slice(0, 10)
}

/** Pure: "31 Dec 2026" (or "31 December 2026") as 2026-12-31; null when it
 *  isn't a real date in that form. */
export function parseCardDate(text: string): string | null {
  const m = /^(\d{1,2})\s+([A-Za-z]+)\.?,?\s+(\d{4})$/.exec(clean(text))
  const month = m ? MONTHS[m[2].toLowerCase()] : undefined
  if (!m || !month) return null
  return isoDate(Number(m[1]), month, Number(m[3]))
}

/** Pure: an event's date line as the site writes it ("4 Dec 2026",
 *  "4 – 6 Dec 2026", "28 Nov – 2 Dec 2026", "30 Dec 2026 – 2 Jan 2027") as
 *  its start and end dates (end null for one day). */
export function parseEventDates(
  text: string
): { start: string; end: string | null } | null {
  const parts = clean(text)
    .split(/[–—-]/)
    .map(s => s.trim())
    .filter(Boolean)
  if (parts.length === 1) {
    const start = parseCardDate(parts[0])
    return start ? { start, end: null } : null
  }
  if (parts.length !== 2) return null
  const end = parseCardDate(parts[1])
  if (!end) return null
  const [ey, em] = [Number(end.slice(0, 4)), Number(end.slice(5, 7))]
  const left = parts[0]
  let start: string | null = null
  if (/^\d{1,2}$/.test(left)) start = isoDate(Number(left), em, ey)
  else if (/^\d{1,2}\s+[A-Za-z]+\.?$/.test(left))
    start = parseCardDate(`${left} ${ey}`)
  else start = parseCardDate(left)
  if (!start || start > end) return null
  return { start, end: start === end ? null : end }
}

/** The option a typed word names, matched without case, spaces or hyphens
 *  ("for profits" is For-profits, "medium" is Mid). */
function option(
  text: string,
  options: readonly string[],
  aliases: Record<string, string> = {}
): string | null {
  const key = (s: string) => s.toLowerCase().replace(/[^a-z()]/g, '')
  const k = key(text)
  if (aliases[k]) return aliases[k]
  return options.find(o => key(o) === k) ?? null
}

function optionList(options: readonly string[]): string {
  return options.map(o => `“${o}”`).join(', ')
}

/** Pure: a link as typed (scheme optional), checked and without tracking
 *  tags: stored links stay clean (withUtm adds the site's, the newsletter
 *  build its own). Null when it isn't a web address. */
export function cleanLink(text: string): string | null {
  const t = text.trim()
  if (!t || /\s/.test(t)) return null
  let url: URL
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(t) ? t : `https://${t}`)
  } catch {
    return null
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
  if (!url.hostname.includes('.')) return null
  for (const k of [...url.searchParams.keys()])
    if (k.toLowerCase().startsWith('utm_')) url.searchParams.delete(k)
  return url.href
}

/** Pure: the Airtable values that make the site's listing in `table` show
 *  `text` on line `row`. `current` is the record's fields now (by id, only
 *  the filled ones), for a line drawn from two fields at once. */
export function listingValues(
  table: ListingTable,
  row: SiteRow,
  text: string,
  current: Record<string, unknown> = {}
): ListingValues {
  if (!SITE_ROW_TABLES[row].includes(table))
    return {
      error: `a ${table} listing on the site has no ${SITE_ROW_NAMES[row].toLowerCase()} line`,
    }
  const t = clean(text)
  if (!t) return { error: 'there’s no text to use' }
  const f = LISTING_FIELDS[table]
  switch (row) {
    case 'title':
      return { fields: { [f.name]: t } }
    case 'desc':
      return { fields: { [f.description]: t } }
    case 'link': {
      const url = cleanLink(text)
      if (!url) return { error: 'that isn’t a web address' }
      return { fields: { [f.url]: url } }
    }
  }
  if (table === 'funding') {
    const ff = LISTING_FIELDS.funding
    if (row === 'status') {
      const close = /^applications close (.+)$/i.exec(t)
      if (close) {
        const deadline = parseCardDate(close[1])
        if (!deadline)
          return {
            error: `“${close[1]}” isn’t a date the site can show (write it like 31 Dec 2026)`,
          }
        return {
          fields: {
            [ff.applicationStatus]: 'Applications open',
            [ff.deadline]: deadline,
          },
        }
      }
      if (/^applications (on a )?rolling( basis)?$/i.test(t))
        return {
          fields: {
            [ff.applicationStatus]: 'Applications open',
            [ff.deadline]: null,
          },
        }
      const status = option(t, OPTIONS.fundingStatus.slice(1))
      if (status) return { fields: { [ff.applicationStatus]: status } }
      return {
        error:
          'the site’s status line can only say “Applications close 31 Dec 2026”, “Applications on a rolling basis”, “Not currently accepting applications” or “Invite only, no applications”',
      }
    }
    if (row === 'who') {
      const words = t
        .replace(/^who can apply:?\s*/i, '')
        .split(/,|\s(?:and|&)\s/i)
        .map(s => s.trim())
        .filter(Boolean)
      const picked: string[] = []
      for (const w of words) {
        const o = option(w, OPTIONS.whoCanApply, {
          individual: 'Individuals',
          nonprofit: 'Nonprofits',
          forprofit: 'For-profits',
          university: 'Universities',
        })
        if (!o)
          return {
            error: `“${w}” isn’t one of the Who can apply options (${optionList(OPTIONS.whoCanApply)})`,
          }
        if (!picked.includes(o)) picked.push(o)
      }
      if (picked.length === 0) return { error: 'there’s no text to use' }
      // The site lists them in the field's own order (funderFromRecord).
      const order: readonly string[] = OPTIONS.whoCanApply
      picked.sort((a, b) => order.indexOf(a) - order.indexOf(b))
      return { fields: { [ff.whoCanApply]: picked } }
    }
    if (row === 'grant') {
      const display = t.replace(/^grant size:?\s*/i, '')
      if (!display) return { error: 'there’s no grant size to use' }
      return {
        fields: { [ff.grantSize]: display },
        note: 'Grant min and Grant max (USD), which the site’s grant size filter uses, weren’t changed: check them in Airtable.',
      }
    }
  }
  if (table === 'events') {
    const ef = LISTING_FIELDS.events
    switch (row) {
      case 'place': {
        if (/^online$/i.test(t)) return { fields: { [ef.mode]: 'Online' } }
        const hybrid = /^online\s*(?:&|and)(.*)$/i.exec(t)?.[1].trim()
        if (hybrid)
          return { fields: { [ef.mode]: 'Hybrid', [ef.location]: hybrid } }
        return { fields: { [ef.mode]: 'In person', [ef.location]: t } }
      }
      case 'dates': {
        const d = parseEventDates(t)
        if (d) {
          return {
            fields: {
              [ef.startDate]: d.start,
              [ef.endDate]: d.end,
              // Left in place, the rough wording would still be what shows.
              ...(current[ef.datesApprox] ? { [ef.datesApprox]: null } : {}),
            },
          }
        }
        // Rough dates name a month and a year, and no day: a day here is an
        // exact date the site couldn't read.
        if (roughPeriod(t)?.month && !/\b\d{1,2}\b/.test(t)) {
          return {
            fields: {
              [ef.datesApprox]: t,
              ...(current[ef.startDate] ? { [ef.startDate]: null } : {}),
              ...(current[ef.endDate] ? { [ef.endDate]: null } : {}),
            },
          }
        }
        return {
          error:
            'write the dates the way the site shows them, like “4 Dec 2026”, “4 – 6 Dec 2026” or, when only the month is known, “December 2026”',
        }
      }
      case 'host': {
        const host = t.replace(/^by\s+/i, '')
        if (!host) return { error: 'there’s no host name to use' }
        return { fields: { [ef.host]: host } }
      }
      case 'cost': {
        const cost = option(t, OPTIONS.cost)
        if (!cost)
          return {
            error: `the site’s Cost line is one of ${optionList(OPTIONS.cost)}`,
          }
        return { fields: { [ef.cost]: cost } }
      }
      case 'apply': {
        const by = /^(apply|register) by (.+)$/i.exec(t)
        if (by) {
          const deadline = parseCardDate(by[2])
          if (!deadline)
            return {
              error: `“${by[2]}” isn’t a date the site can show (write it like 31 Dec 2026)`,
            }
          return {
            fields: {
              [ef.deadlineType]: /^r/i.test(by[1]) ? 'Register' : 'Apply',
              [ef.deadline]: deadline,
              [ef.notYetOpen]: false,
            },
          }
        }
        const notYet = /^(applications|registration) not yet open$/i.exec(t)
        if (notYet)
          return {
            fields: {
              [ef.deadlineType]: /^r/i.test(notYet[1]) ? 'Register' : 'Apply',
              [ef.notYetOpen]: true,
            },
          }
        return {
          error:
            'the site’s line can say “Apply by 31 Dec 2026”, “Register by 31 Dec 2026”, “Applications not yet open” or “Registration not yet open” (it says “closed” by itself once the deadline passes)',
        }
      }
    }
  }
  if (table === 'training') {
    const tf = LISTING_FIELDS.training
    switch (row) {
      case 'place': {
        if (/^online$/i.test(t)) return { fields: { [tf.mode]: 'Online' } }
        // An online program shows "Online" whatever its Location says; any
        // other mode shows the Location as it is.
        return current[tf.mode] === 'Online'
          ? { fields: { [tf.location]: t, [tf.mode]: 'In person' } }
          : { fields: { [tf.location]: t } }
      }
      case 'apply': {
        const by = /^apply by (.+)$/i.exec(t)
        if (by) {
          const deadline = parseCardDate(by[1])
          if (!deadline)
            return {
              error: `“${by[1]}” isn’t a date the site can show (write it like 31 Dec 2026)`,
            }
          return { fields: { [tf.deadline]: deadline, [tf.notYetOpen]: false } }
        }
        if (/^applications not yet open$/i.test(t))
          return { fields: { [tf.notYetOpen]: true } }
        return {
          error:
            'the site’s line can say “Apply by 31 Dec 2026” or “Applications not yet open” (it says “closed” by itself once the deadline passes)',
        }
      }
      case 'stipend': {
        const s = option(t, OPTIONS.stipend)
        if (!s)
          return {
            error: `the site’s stipend line is one of ${optionList(OPTIONS.stipend)}`,
          }
        return { fields: { [tf.stipend]: s } }
      }
      case 'hours': {
        const h = option(
          t.replace(/^time commitment:?\s*/i, ''),
          OPTIONS.timeCommitment
        )
        if (!h)
          return {
            error: `the site’s time commitment line is one of ${optionList(OPTIONS.timeCommitment)}`,
          }
        return { fields: { [tf.timeCommitment]: h } }
      }
      case 'entry': {
        const e = option(t.replace(/^entry bar:?\s*/i, ''), OPTIONS.entryBar, {
          medium: 'Mid',
        })
        if (!e)
          return {
            error:
              'the site’s entry bar line is “Entry bar: low”, “Entry bar: mid” or “Entry bar: high”',
          }
        return { fields: { [tf.entryBar]: e } }
      }
      case 'focus': {
        const words = t
          .replace(/^focus:?\s*/i, '')
          .split(/,|\s(?:and|&)\s/i)
          .map(s => s.trim())
          .filter(Boolean)
        const picked: string[] = []
        for (const w of words) {
          const o = option(w, OPTIONS.focus)
          if (!o)
            return {
              error: `“${w}” isn’t one of the Focus options (${optionList(OPTIONS.focus)})`,
            }
          if (!picked.includes(o)) picked.push(o)
        }
        if (picked.length === 0) return { error: 'there’s no focus to use' }
        return { fields: { [tf.focus]: picked } }
      }
    }
  }
  return {
    error: `a ${table} listing on the site has no ${SITE_ROW_NAMES[row].toLowerCase()} line`,
  }
}
