import { getAdvisors } from './advisors'
import { getCommunities } from './communities'
import { getCourses } from './self-study'
import { getEvents } from './events'
import { getFounderResources } from './founders'
import { getFunders } from './funding'
import { getJobs, type Job } from './jobs'
import { getMapData } from './map'
import { getMediaChannels } from './media-channels'
import {
  formerNamesFor,
  getFormerNames,
  type FormerNames,
} from './former-names'
import {
  applicationFilterValue,
  EVENTS_DEFAULT_STATUS,
} from '@/lib/application-filter'
import { homeTab } from '@/lib/community-tabs'
import { roughDatesLine } from '@/lib/event-dates'
import { applicationLabel } from '@/lib/funding-meta'
import { focusLabel } from '@/lib/advisor-meta'
import {
  getTrainingPrograms,
  getRecurringPrograms,
  type ProgramBase,
} from './training'

export type SearchType =
  | 'advisor'
  | 'community'
  | 'course'
  | 'event'
  | 'founder'
  | 'funder'
  | 'job'
  | 'map'
  | 'media'
  | 'training'
  | 'page'

export interface SearchEntry {
  type: SearchType
  /** The listing's Airtable record id, which the corrections form sends
   *  with a listing picked by name. Pages and jobs have none. */
  id?: string
  title: string
  subtitle: string
  description: string
  category: string
  url: string
  logo: string | null
  /** More card text that search matches but the result row doesn't show
   *  (stipend, experience level, cost, …), matched like category. */
  keywords?: string
  /** Shown only for a search for its name (see search() in lib/search). */
  nameOnly?: boolean
  /** A training program from the recurring list (/training?view=recurring)
   *  rather than an upcoming cohort, which the corrections form tells
   *  apart. */
  recurring?: boolean
  /** The tab of its page the listing is under, as ?view= names it, when it isn't
   *  the one the page opens on. With `filteredOut`, it lets the suggestion form
   *  link to a listing's card. */
  view?: 'online' | 'local'
  /** Its page doesn't show it until a filter is changed: an event whose
   *  sign-ups have closed, an organization on the Field map that's inactive. */
  filteredOut?: true
  /** Names the listing had before a rebrand, for a year after it (the
   *  Former names table). Search matches them like the title. */
  formerNames?: string[]
}

function page(
  title: string,
  url: string,
  icon: string | null,
  description = '',
  nameOnly = false
): SearchEntry {
  return {
    type: 'page',
    title,
    subtitle: '',
    description,
    category: '',
    url,
    logo: icon,
    ...(nameOnly && { nameOnly }),
  }
}

const STATIC_PAGES: SearchEntry[] = [
  page('Home', '/', null, 'AISafety.com — the hub for AI existential safety.'),
  page(
    'Training programs',
    '/training',
    '/images/icons/grad-cap.svg',
    'Fellowships, bootcamps, and courses in AI safety.'
  ),
  page(
    'Events',
    '/events',
    '/images/icons/calendar.svg',
    'Conferences, competitions, meetups, talks, and workshops in AI safety.'
  ),
  page(
    'Field map',
    '/map',
    '/images/icons/map.svg',
    'A visual overview of the key organizations, programs, and other resources in AI safety.'
  ),
  page(
    'Communities',
    '/communities',
    '/images/icons/globe.svg',
    'Discussion groups and communities, online and in person.'
  ),
  page(
    'Self-study',
    '/self-study',
    '/images/icons/book.svg',
    'Curated courses and study guides.'
  ),
  page(
    'Jobs',
    '/jobs',
    '/images/icons/briefcase.svg',
    'Open roles across AI safety.'
  ),
  page(
    'Funding',
    '/funding',
    '/images/icons/coins.svg',
    'Grants and funders supporting AI safety work.'
  ),
  page(
    'Media channels',
    '/media-channels',
    '/images/icons/megaphone.svg',
    'Podcasts, newsletters, and feeds.'
  ),
  page(
    'Advisors',
    '/advisors',
    '/images/icons/person.svg',
    'Talk to a 1-1 advisor.'
  ),
  page(
    'Hackathon 2026',
    '/hackathon',
    '/images/icons/calendar.svg',
    'The annual AISafety.com hackathon – 17–20 September 2026 at CEEALAR, Blackpool, UK.'
  ),
  page(
    'Founder toolkit',
    '/founders',
    '/images/icons/rocket.svg',
    'Resources for founders building AI safety orgs.'
  ),
  page(
    'Donation guide',
    '/donation-guide',
    '/images/icons/heart.svg',
    'How to donate effectively at any budget, including via regrantors or a donor lottery.'
  ),
  page(
    'About',
    '/about',
    '/images/icons/people.svg',
    'Mission, team, and how to contribute.'
  ),
  // The three footer pages that aren't in the nav.
  page(
    'Press and media',
    '/media',
    '/images/icons/paper.svg',
    'Press kit for journalists, with boilerplate, logo files, and team bios.'
  ),
  page(
    'Data API',
    '/developers',
    '/images/icons/computer.svg',
    'Read-only JSON API for developers.'
  ),
  page(
    'Privacy',
    '/privacy',
    '/images/icons/shield.svg',
    'What the site collects, why, and your choices. No cookies, no ads.'
  ),
  // Name-only: "policy" alone is a common search for governance orgs.
  page(
    'Listing policy',
    '/listing-policy',
    '/images/icons/document.svg',
    'What AISafety.com lists on each resource page, and how suggestions are decided.',
    true
  ),
]

// The data layer normalizes a missing URL to '#'; treat that as no URL.
function realUrl(url: string): string {
  return url === '#' ? '' : url
}

function faviconFor(url: string): string | null {
  if (!url) return null
  return `https://www.google.com/s2/favicons?domain=${new URL(url).hostname}&sz=64`
}

function parseISO(iso: string): Date {
  const d = new Date(iso + 'T00:00:00Z')
  if (Number.isNaN(d.getTime())) {
    throw new Error(`Unexpected date format in search index: "${iso}"`)
  }
  return d
}

function shortMonth(d: Date): string {
  // en-US, not en-GB: en-GB abbreviates September as "Sept".
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    timeZone: 'UTC',
  }).format(d)
}

// "2026-09-28" -> "28 Sep 2026", matching the /events and /training cards.
function shortDate(iso: string): string {
  const d = parseISO(iso)
  return `${d.getUTCDate()} ${shortMonth(d)} ${d.getUTCFullYear()}`
}

// Same collapsing rules as the /events cards: "27 – 30 Jul 2026",
// "27 Jul – 2 Aug 2026", "27 Dec 2026 – 2 Jan 2027".
function dateRange(start: string | null, end: string | null): string {
  if (!start) return ''
  if (!end || end === start) return shortDate(start)
  const s = parseISO(start)
  const e = parseISO(end)
  const sameYear = s.getUTCFullYear() === e.getUTCFullYear()
  const sameMonth = sameYear && s.getUTCMonth() === e.getUTCMonth()
  if (sameMonth) {
    return `${s.getUTCDate()} – ${e.getUTCDate()} ${shortMonth(e)} ${e.getUTCFullYear()}`
  }
  if (sameYear) {
    return `${s.getUTCDate()} ${shortMonth(s)} – ${e.getUTCDate()} ${shortMonth(e)} ${e.getUTCFullYear()}`
  }
  return `${shortDate(start)} – ${shortDate(end)}`
}

// A subtitle only when it has a word the title lacks: the map pin's "EA
// Forum" says something under "Effective Altruism Forum", "LASR Labs" under
// "London AI Safety Research (LASR) Labs" doesn't, and nor does a course
// "By ARENA" called ARENA.
function addedName(name: string | null, title: string): string {
  if (!name) return ''
  // Lowercased words, singular, so "Researchers" adds nothing to "Researcher".
  const words = (s: string) =>
    (s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).map(w =>
      w.length > 3 ? w.replace(/s$/, '') : w
    )
  const titleWords = new Set(words(title))
  return words(name).every(w => titleWords.has(w)) ? '' : name.trim()
}

async function getEventEntries(former: FormerNames): Promise<SearchEntry[]> {
  const events = await getEvents()
  return events.map(e => {
    const url = realUrl(e.url)
    const deadline =
      e.applicationStatus === 'Open' && e.deadlineType && e.applicationsClose
        ? `${e.deadlineType} by ${shortDate(e.applicationsClose)}`
        : ''
    // Same place line as the card: "Online", "Online & Oxford, UK" for a
    // Hybrid event, else the city.
    const where =
      e.mode === 'Online'
        ? 'Online'
        : e.location
          ? e.mode === 'Hybrid'
            ? `Online & ${e.location}`
            : e.location
          : e.mode
    return {
      type: 'event' as const,
      id: e.id,
      title: e.name,
      formerNames: formerNamesFor(former, e.id, e.name),
      subtitle: e.host,
      description: e.description,
      category: [
        roughDatesLine(e) ?? dateRange(e.startDate, e.endDate),
        e.type.join(', '),
        where,
        deadline,
      ]
        .filter(Boolean)
        .join(' · '),
      keywords: e.cost.join(', '),
      url: url || '/events',
      logo: e.logo ?? faviconFor(url),
      ...(e.mode === 'Online' && { view: 'online' as const }),
      ...(!EVENTS_DEFAULT_STATUS.includes(applicationFilterValue(e)) && {
        filteredOut: true as const,
      }),
    }
  })
}

// The card's stipend, time commitment and focus rows, minus the values most
// programs share ("No stipend", "Full-time": those words, and "full-time"
// searches for jobs, would pull in dozens of programs) and the row labels
// ("Entry bar:", "Focus:"), which would match every program.
function trainingKeywords(p: ProgramBase): string {
  return [
    p.stipend !== 'No stipend' ? p.stipend : null,
    p.timeCommitment === 'Part-time' ? p.timeCommitment : null,
    p.focus.join(', '),
  ]
    .filter(Boolean)
    .join(' · ')
}

async function getTrainingEntries(former: FormerNames): Promise<SearchEntry[]> {
  const [upcoming, recurring] = await Promise.all([
    getTrainingPrograms(),
    getRecurringPrograms(),
  ])
  const entries: SearchEntry[] = []

  for (const p of upcoming) {
    const url = realUrl(p.url)
    const applications = p.notYetOpen
      ? 'Applications not yet open'
      : p.applicationStatus === 'Open' && p.applicationsClose
        ? `Apply by ${shortDate(p.applicationsClose)}`
        : ''
    entries.push({
      type: 'training',
      id: p.id,
      title: p.name,
      formerNames: formerNamesFor(former, p.id, p.name),
      // Host isn't shown on /training and isn't maintained, so don't
      // display or match on it.
      subtitle: '',
      description: p.description,
      category: [
        p.startDateApprox || dateRange(p.startDate, p.endDate),
        p.type.join(', '),
        p.location || p.mode,
        applications,
      ]
        .filter(Boolean)
        .join(' · '),
      keywords: trainingKeywords(p),
      url: url || '/training',
      logo: p.logo ?? faviconFor(url),
    })
  }

  for (const p of recurring) {
    const url = realUrl(p.url)
    entries.push({
      type: 'training',
      id: p.id,
      recurring: true,
      title: p.name,
      formerNames: formerNamesFor(former, p.id, p.name),
      subtitle: '',
      description: p.description,
      category: ['Recurring', p.type.join(', '), p.location || p.mode]
        .filter(Boolean)
        .join(' · '),
      keywords: trainingKeywords(p),
      url: url || '/training',
      logo: p.logo ?? faviconFor(url),
    })
  }

  return entries
}

async function getAdvisorEntries(former: FormerNames): Promise<SearchEntry[]> {
  const advisors = await getAdvisors()
  return advisors.map(a => ({
    type: 'advisor' as const,
    id: a.id,
    title: a.name,
    formerNames: formerNamesFor(former, a.id, a.name),
    subtitle: '',
    description: a.description,
    // The card's lines: Focus as the row shows it, who it's for and
    // applications as words search matches.
    category: focusLabel(a.focusAreas) ?? '',
    keywords: [a.whoItsFor.join(', '), a.applications]
      .filter(Boolean)
      .join(' · '),
    url: a.url || '/advisors',
    logo: a.logo,
  }))
}

async function getCommunityEntries(
  former: FormerNames
): Promise<SearchEntry[]> {
  const communities = await getCommunities()
  return communities.map(c => ({
    type: 'community' as const,
    id: c.id,
    title: c.name,
    formerNames: formerNamesFor(former, c.id, c.name),
    subtitle: '',
    description: c.description,
    category: [c.platformText, c.focus, c.location ?? '']
      .filter(Boolean)
      .join(' · '),
    keywords: c.activityLevel,
    url: c.joinLink !== '#' ? c.joinLink : '/communities',
    logo: c.logo,
    ...(homeTab(c) === 'local' && { view: 'local' as const }),
  }))
}

async function getCourseEntries(former: FormerNames): Promise<SearchEntry[]> {
  const courses = await getCourses()
  return courses.map(c => ({
    type: 'course' as const,
    id: c.id,
    title: c.name,
    formerNames: formerNamesFor(former, c.id, c.name),
    // The card's "By <organizer>" line.
    subtitle: addedName(c.organizer, c.name),
    description: c.description,
    category: [c.category, c.courseType].filter(Boolean).join(' · '),
    url: c.url || '/self-study',
    logo: c.image,
  }))
}

async function getFounderEntries(former: FormerNames): Promise<SearchEntry[]> {
  const founders = await getFounderResources()
  return founders.map(f => ({
    type: 'founder' as const,
    id: f.id,
    title: f.name,
    formerNames: formerNamesFor(former, f.id, f.name),
    subtitle: '',
    description: f.description,
    category: f.type,
    url: f.website || '/founders',
    logo: f.image,
  }))
}

async function getFunderEntries(former: FormerNames): Promise<SearchEntry[]> {
  const funders = await getFunders()
  return funders.map(f => ({
    type: 'funder' as const,
    id: f.id,
    title: f.name,
    formerNames: formerNamesFor(former, f.id, f.name),
    subtitle: '',
    description: f.description,
    // The card's lines: the status as the row shows it, who can apply,
    // focus and grant size as words search matches.
    category: applicationLabel(f.applicationStatus, f.deadline) ?? '',
    keywords: [f.whoCanApply.join(', '), f.focus.join(', '), f.grantSize]
      .filter(Boolean)
      .join(' · '),
    url: f.url || '/funding',
    logo: f.logo,
  }))
}

// The card's experience, degree and salary rows. Experience drops the
// "(1–4 years experience)" glosses and the catch-all "Multiple experience
// levels"; the degree row skips the baseline the card hides too. A job the
// /jobs Remote filter lists but whose location labels don't say so gets
// "Remote".
function jobKeywords(j: Job): string {
  const levels = j.minimumExperience
    .split(',')
    .map(level => level.replace(/\(.*?\)/g, '').trim())
    .filter(level => level && level !== 'Multiple experience levels')
    .join(', ')
  const remote =
    j.workLocation
      .split(',')
      .map(w => w.trim())
      .includes('Remote') && !j.locations.some(l => l.startsWith('Remote'))
  return [
    levels,
    j.requiredDegree !== 'Undergraduate degree or less' ? j.requiredDegree : '',
    remote ? 'Remote' : '',
    j.salary,
  ]
    .filter(Boolean)
    .join(' · ')
}

async function getJobEntries(former: FormerNames): Promise<SearchEntry[]> {
  const jobs = await getJobs()
  return jobs.map(j => ({
    type: 'job' as const,
    title: j.name,
    formerNames: formerNamesFor(former, j.id, j.name),
    subtitle: j.organization,
    description: j.description,
    category: [j.location, j.roleType, j.skillSet].filter(Boolean).join(' · '),
    keywords: jobKeywords(j),
    url: j.url || '/jobs',
    logo: j.logo,
  }))
}

async function getMapEntries(former: FormerNames): Promise<SearchEntry[]> {
  const mapData = await getMapData()
  const entries: SearchEntry[] = []
  for (const o of mapData.records) {
    if (o.isMagic) continue
    // Already covered by STATIC_PAGES.
    if (/^https?:\/\/(www\.)?aisafety\.com/i.test(o.link)) continue
    entries.push({
      type: 'map',
      id: o.id,
      title: o.title,
      formerNames: formerNamesFor(
        former,
        o.id,
        o.title,
        o.tooltipTitle,
        o.shortName
      ),
      // The short name on the map pin.
      subtitle: addedName(o.shortName, o.title),
      description: o.description,
      category: [o.category, o.status].filter(Boolean).join(' · '),
      url: o.link || '/map',
      logo: o.logo,
      ...(o.status === 'Inactive' && { filteredOut: true as const }),
    })
  }
  return entries
}

async function getMediaEntries(former: FormerNames): Promise<SearchEntry[]> {
  const media = await getMediaChannels()
  return media.map(m => ({
    type: 'media' as const,
    id: m.id,
    title: m.name,
    formerNames: formerNamesFor(former, m.id, m.name),
    subtitle: '',
    description: m.description,
    category: m.type,
    url: m.url || '/media-channels',
    logo: m.logo,
  }))
}

/** Every search type with listings behind it — all but the static pages. */
export type ListingSearchType = Exclude<SearchType, 'page'>

// One builder per resource page, in the order the index lists them.
const ENTRY_BUILDERS: Record<
  ListingSearchType,
  (former: FormerNames) => Promise<SearchEntry[]>
> = {
  advisor: getAdvisorEntries,
  community: getCommunityEntries,
  course: getCourseEntries,
  event: getEventEntries,
  training: getTrainingEntries,
  founder: getFounderEntries,
  funder: getFunderEntries,
  job: getJobEntries,
  map: getMapEntries,
  media: getMediaEntries,
}

export function isListingSearchType(type: string): type is ListingSearchType {
  return (Object.keys(ENTRY_BUILDERS) as string[]).includes(type)
}

/** The index entries for one resource page's listings, built from whatever
 *  the data layer returns for this request: live Airtable in preview mode
 *  (src/lib/preview.ts), the hourly cache otherwise. Preview mode's search
 *  uses this to re-read just the page being looked at
 *  (/api/admin/preview/search-entries). */
export async function buildSearchEntries(
  type: ListingSearchType
): Promise<SearchEntry[]> {
  return ENTRY_BUILDERS[type](await getFormerNames())
}

export async function buildSearchIndex(): Promise<SearchEntry[]> {
  const former = await getFormerNames()
  const sections = await Promise.all(
    (Object.keys(ENTRY_BUILDERS) as ListingSearchType[]).map(type =>
      ENTRY_BUILDERS[type](former)
    )
  )
  return [...sections.flat(), ...STATIC_PAGES]
}
