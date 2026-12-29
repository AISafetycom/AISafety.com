import type { CardProps, ListingCardMeta } from '@/components/ListingCard'
import type { EventListing } from '@/lib/data/events'
import { roughDatesLine } from '@/lib/event-dates'
import { eventTypeColor } from '@/lib/event-types'

// Builds the card content for one event. Plain TS (no JSX) so the page's
// client component and the admin Queue's "how it will look on the site"
// preview build the same card. The date helpers live here because the card
// is what needs them; EventsClient imports them back for its month headings
// and featured row.

export function parseISO(date: string): Date {
  return new Date(date + 'T00:00:00Z')
}
function shortMonth(d: Date): string {
  // en-US, not en-GB: en-GB abbreviates September as "Sept".
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    timeZone: 'UTC',
  }).format(d)
}

function formatEventDate(
  startDate: string | null,
  endDate: string | null
): string | null {
  if (!startDate) return null
  const s = parseISO(startDate)
  const day = (d: Date) => d.getUTCDate()
  if (!endDate || endDate === startDate) {
    return `${day(s)} ${shortMonth(s)} ${s.getUTCFullYear()}`
  }
  const e = parseISO(endDate)
  const sameYear = s.getUTCFullYear() === e.getUTCFullYear()
  const sameMonth = sameYear && s.getUTCMonth() === e.getUTCMonth()
  if (sameMonth) {
    return `${day(s)} – ${day(e)} ${shortMonth(e)} ${e.getUTCFullYear()}`
  }
  if (sameYear) {
    return `${day(s)} ${shortMonth(s)} – ${day(e)} ${shortMonth(e)} ${e.getUTCFullYear()}`
  }
  return `${day(s)} ${shortMonth(s)} ${s.getUTCFullYear()} – ${day(e)} ${shortMonth(e)} ${e.getUTCFullYear()}`
}

function formatEventTime(
  startTime: string | null,
  endTime: string | null
): string | null {
  if (!startTime) return null
  return endTime ? `${startTime} – ${endTime}` : startTime
}

function formatDeadline(event: EventListing): string | null {
  if (!event.deadlineType || !event.applicationsClose) return null
  const d = parseISO(event.applicationsClose)
  return `${event.deadlineType} by ${d.getUTCDate()} ${shortMonth(d)} ${d.getUTCFullYear()}`
}

export function titleMetaFor(event: EventListing) {
  // Rough dates ("May 2027") read as the organizer wrote them.
  const date =
    roughDatesLine(event) ?? formatEventDate(event.startDate, event.endDate)
  const time = formatEventTime(event.startTime, event.endTime)
  const rows: ListingCardMeta[] = []
  // Online events say so via Mode rather than the Location text (mirroring
  // /training), so Location in Airtable can stay empty for them. Hybrid
  // events can be attended either way, so the card spells out both facets
  // ("Online & Oxford, UK") the way /training listings do. The raw location
  // stays city-only in Airtable so the city filter isn't polluted.
  if (event.mode === 'Online') {
    rows.push({
      icon: '/images/icons/computer.svg',
      label: 'Location',
      value: 'Online',
    })
  } else if (event.location) {
    rows.push({
      icon: '/images/icons/pin.svg',
      label: 'Location',
      value:
        event.mode === 'Hybrid' ? `Online & ${event.location}` : event.location,
    })
  }
  if (date)
    rows.push({
      icon: '/images/icons/calendar.svg',
      label: 'Date',
      value: date,
    })
  if (time)
    rows.push({ icon: '/images/icons/timer.svg', label: 'Time', value: time })
  return rows
}

export function bottomMetaFor(event: EventListing) {
  const deadline = formatDeadline(event)
  const rows: ListingCardMeta[] = []
  if (event.host)
    rows.push({
      icon: '/images/icons/person.svg',
      label: null,
      value: `By ${event.host}`,
    })
  if (event.cost.length > 0)
    rows.push({
      // Money, as for stipends on /training (crossed out when it's free);
      // the tag means the event's type on this page.
      icon: event.cost.every(c => c.startsWith('Free'))
        ? '/images/icons/money-off.svg'
        : '/images/icons/money.svg',
      label: 'Cost',
      value: event.cost.join(', '),
    })
  // As a program does on /training, an event shows its deadline only while
  // it's open: before sign-up opens, or once the deadline has passed (the
  // event itself can still be weeks away), it says so instead.
  const signUp =
    event.deadlineType === 'Register' ? 'Registration' : 'Applications'
  if (event.notYetOpen)
    rows.push({
      icon: '/images/icons/paper-closed.svg',
      label: null,
      value: `${signUp} not yet open`,
    })
  else if (deadline) {
    const open = event.applicationStatus === 'Open'
    rows.push({
      icon: open ? '/images/icons/paper.svg' : '/images/icons/paper-closed.svg',
      label: null,
      value: open ? deadline : `${signUp} closed`,
    })
  }
  return rows
}

// The ListingCard props for one event, exactly as the /events month grid
// renders it — the same in the In person and Online views (only the click's
// trackingSource differs). The featured row at the top of the page is a
// FeaturedCard instead: same title/bottom meta, plus a "Featured <type>"
// tagline and accent color, and no link when the URL is '#'. That variant
// isn't reproduced here.
export function eventCardProps(event: EventListing): CardProps {
  return {
    href: event.url,
    name: event.name,
    description: event.description,
    logo: event.logo,
    tags: event.type.map(t => ({
      label: t,
      color: eventTypeColor(t),
    })),
    titleMeta: titleMetaFor(event),
    meta: bottomMetaFor(event),
  }
}
