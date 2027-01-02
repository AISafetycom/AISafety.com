/** The fields a listing cannot go out without, page by page: the ones the
 *  site's card draws or its filters run on. The Queue names any of these
 *  that is still empty in an amber strip at the top of the record instead
 *  of folding it into the quiet "Not set" line (Bryce, 17 Sept 2026: IASEAI
 *  and PauseAI South Korea went out with no Cost, "I had missed that"), and
 *  an addition cannot be published until none is (29 Oct 2026).
 *
 *  Housekeeping (Publish?, Hide?, Featured, Sort, Newsletter, Newsletter
 *  hold, Internal notes) is never needed. Nor is an event's Cost (since 24
 *  Dec 2026): an event can be announced before its price is settled, and its
 *  card then leaves the Cost row out. A field the site draws only in some
 *  cases is needed only in those: Location once the Mode is in person, a deadline's
 *  type once there is a deadline, a Location once a community meets in person
 *  and coordinates once it meets in person or has a Location (either puts
 *  it on the map), a
 *  Featured tagline once the record is Featured. An event whose sign-up is
 *  not open yet, or that has only rough dates, has a deadline type and no
 *  deadline, and needs none. While sign-up is not open yet, an event or a
 *  program needs no Location either, and a program no entry bar, time
 *  commitment or stipend (onceOpen, below). An event needs a start and an
 *  end date, unless Dates (approximate) holds
 *  rough ones (24 Dec 2026), which must name a year for the site to know when
 *  they are over. A dated training program needs a start date, exact or approximate; a recurring one has no dates
 *  and needs its typical length instead. Field names are Airtable's own,
 *  matched without regard to case. */

import { roughPeriod } from '../event-dates'
import { listed } from './queue-fable'
import { isPinField } from './queue-pin'

type Fields = Record<string, unknown>

type Need =
  /** Always. */
  | string
  /** At least one of these; the first names the gap. */
  | { any: string[] }
  /** Only when the record says so. */
  | { field: string; when: (f: Fields) => boolean }
  /** Never when empty, only when what it holds is no use. */
  | { field: string; unusable: (value: string) => boolean }

/** Nothing there: no value, blank text, an empty list or an unticked box.
 *  A number is a value, zero included (the map's x and y). */
export function isEmptyValue(v: unknown): boolean {
  if (v === null || v === undefined || v === false) return true
  if (typeof v === 'string') return v.trim() === ''
  if (Array.isArray(v)) return v.length === 0
  return false
}

/** The record's value for a field, by name, case and spacing aside. */
function valueOf(f: Fields, name: string): unknown {
  const key = name.trim().toLowerCase()
  for (const [k, v] of Object.entries(f)) {
    if (k.trim().toLowerCase() === key) return v
  }
  return undefined
}

const filled = (name: string) => (f: Fields) => !isEmptyValue(valueOf(f, name))

/** A Mode that puts people in a room: In person or Hybrid. */
function inPerson(f: Fields): boolean {
  const mode = String(valueOf(f, 'Mode') ?? '').toLowerCase()
  return mode.includes('person') || mode.includes('hybrid')
}

/** A community that meets in person: In person among its platforms
 *  ("Local" until December 2026). */
function meetsInPerson(f: Fields): boolean {
  const v = valueOf(f, 'Platform')
  const list = Array.isArray(v) ? v : typeof v === 'string' ? v.split(',') : []
  return list.some(p =>
    ['in person', 'local'].includes(String(p).trim().toLowerCase())
  )
}

/** A community tied to a place, in person or online: on the map. */
export const onMap = (f: Fields) => meetsInPerson(f) || filled('Location')(f)

/** Sign-up that has not opened: the "not yet open" box is ticked, under
 *  either name the column has (Events' and Training's differ). */
const NOT_YET_OPEN = [
  'Applications/registrations not yet open?',
  'Applications not yet open?',
]
function notYetOpen(f: Fields): boolean {
  return NOT_YET_OPEN.some(n => {
    const v = valueOf(f, n)
    return v === true || String(v).trim().toLowerCase() === 'true'
  })
}

/** An event's rough dates, in the organizer's words ("May 2027"). */
const ROUGH_DATES = 'Dates (approximate)'
const noRoughDates = (f: Fields) => !filled(ROUGH_DATES)(f)
const onlyRoughDates = (f: Fields) =>
  filled(ROUGH_DATES)(f) && !filled('Start date')(f)

/** Needed once sign-up has opened. Before that the organizer may not have
 *  said it yet (Bryce, 24 Dec 2026, on save-the-dates), and the card leaves
 *  its row out. */
const onceOpen = (
  field: string,
  when: (f: Fields) => boolean = () => true
) => ({
  field,
  when: (f: Fields) => when(f) && !notYetOpen(f),
})

const FEATURED_TAGLINE: Need = {
  field: 'Featured tagline',
  when: filled('Featured'),
}

const NEEDED: Record<string, Need[]> = {
  '/events': [
    'Name',
    'URL',
    'Description',
    'Type',
    'Mode',
    { field: 'Start date', when: noRoughDates },
    { field: 'End date', when: noRoughDates },
    { field: ROUGH_DATES, unusable: v => roughPeriod(v) === null },
    'Host name',
    'Logo',
    onceOpen('Location', inPerson),
    // A deadline type with no date is right while sign-up has not opened:
    // there is no closing date yet, and the site's card says so (Bryce, 12
    // Nov 2026, on AI Safety Forum 2027). It is right beside rough dates
    // too: with no Start date to close on, a date made up to get past this
    // would send the event out in the newsletter as if the organizer had
    // set a deadline (24 Dec 2026).
    onceOpen('Deadline', f => filled('Deadline type')(f) && !onlyRoughDates(f)),
    { field: 'Deadline type', when: filled('Deadline') },
  ],
  '/training': [
    'Name',
    'URL',
    'Description',
    'Type',
    'Mode',
    'Focus',
    onceOpen('Entry bar'),
    onceOpen('Time commitment'),
    onceOpen('Stipend'),
    'Logo',
    { any: ['Start date', 'Start date (approximate)'] },
    onceOpen('Location', inPerson),
  ],
  '/communities': [
    'Name',
    'Link',
    'Description',
    'Logo',
    'Platform',
    'Activity level',
    'Focus',
    { field: 'Location', when: meetsInPerson },
    { field: 'Latitude', when: onMap },
    { field: 'Longitude', when: onMap },
    FEATURED_TAGLINE,
  ],
  '/map': [
    'Long name',
    'Short name',
    'Description',
    'Category',
    'Link',
    'Logo (for cards)',
    'Logo (for map)',
    'x',
    'y',
  ],
  '/self-study': [
    'Name',
    'Link',
    'Description',
    'Logo',
    'Focus',
    'Format',
    'Created by',
    FEATURED_TAGLINE,
  ],
  // Grant size (display) and Deadline are left out on purpose: an empty Grant
  // size hides the card's line and an empty Deadline means rolling. Type and
  // Accepting applications? are no longer on the card (27 Oct 2026).
  '/funding': [
    'Name',
    'Website',
    'Description',
    'Logo',
    'Application status',
    'Who can apply',
    FEATURED_TAGLINE,
  ],
  '/media-channels': [
    'Name',
    'Link',
    'Description',
    'Image',
    'Type',
    FEATURED_TAGLINE,
  ],
  // Focus areas replaced the old Focus on the card (27 Oct 2026).
  '/advisors': [
    'Name',
    'Link',
    'Description',
    'Logo',
    "Who it's for",
    'Focus areas',
    'Applications',
    'Status',
    FEATURED_TAGLINE,
  ],
  '/projects': [
    'Project Name',
    'Description (short)',
    'Description (long)',
    'Status',
    'Contact name',
    FEATURED_TAGLINE,
  ],
  '/founders': [
    'Name',
    'Website',
    'Description',
    'Image',
    'Type',
    FEATURED_TAGLINE,
  ],
}
NEEDED['/founder-toolkit'] = NEEDED['/founders']

/** Training (recurring) shares /training with the dated programs but has no
 *  date fields: its card shows Typical length (Bryce, 24 Oct 2026, on LASST
 *  Summer Fellowship asking for a Start date: "Look, there's a date field"). */
const RECURRING_TRAINING_TABLE = 'tblEEIbj6dW5oS4cX'
const NEEDED_RECURRING: Need[] = NEEDED['/training'].map(n =>
  typeof n !== 'string' && 'any' in n ? 'Typical length' : n
)

/** The names of the page's needed fields that the record leaves empty, in
 *  the page's order. Nothing for a page the Queue does not know. `table` is
 *  the record's table, for a page fed by two (/training). */
export function missingFields(
  page: string | null,
  fields: Fields,
  table?: string | null
): string[] {
  const needs =
    table === RECURRING_TRAINING_TABLE
      ? NEEDED_RECURRING
      : (NEEDED[page?.trim().toLowerCase() ?? ''] ?? [])
  const out: string[] = []
  for (const need of needs) {
    if (typeof need === 'string') {
      if (isEmptyValue(valueOf(fields, need))) out.push(need)
    } else if ('any' in need) {
      if (need.any.every(n => isEmptyValue(valueOf(fields, n)))) {
        out.push(need.any[0])
      }
    } else if ('unusable' in need) {
      const value = valueOf(fields, need.field)
      if (!isEmptyValue(value) && need.unusable(String(value))) {
        out.push(need.field)
      }
    } else if (need.when(fields) && isEmptyValue(valueOf(fields, need.field))) {
      out.push(need.field)
    }
  }
  return out
}

/** What an addition still lacks before it can be published: the needed
 *  fields `fields` leaves empty once `edits` are in (an edit of "false" is
 *  an unticked box), leaving out any the table does not have, as it could
 *  not be set (a recurring program was asked for a Start date, 24 Oct
 *  2026). With no `schema` yet, every needed field counts. Accept waits
 *  until this is empty (Bryce, 29 Oct 2026: "accepting something with a
 *  field missing should be blocked from being accepted"). */
export function neededLeft(
  page: string | null,
  table: string | null | undefined,
  fields: Fields,
  edits: Fields,
  schema: readonly { name: string }[]
): string[] {
  const current: Fields = { ...fields }
  for (const [k, v] of Object.entries(edits)) {
    current[k] = v === 'false' ? false : v
  }
  const columns = new Set(schema.map(f => f.name.trim().toLowerCase()))
  return missingFields(page, current, table).filter(
    k => columns.size === 0 || columns.has(k.toLowerCase())
  )
}

/** What Accept says while an addition lacks `missing`. A community's
 *  coordinates are a pin to place, not numbers to fill in. */
export function fillFirst(missing: string[]): string {
  const pinless = missing.some(isPinField)
  const typed = missing.filter(k => !isPinField(k))
  const empty = typed.filter(k => k !== ROUGH_DATES)
  const todo = empty.length > 0 ? [`Fill in ${listed(empty)}`] : []
  if (pinless) todo.push('Put it on the map')
  // All that rough dates can lack is their year.
  if (empty.length < typed.length) todo.push(`Add the year to ${ROUGH_DATES}`)
  return `${todo.join('. ')} first`
}
