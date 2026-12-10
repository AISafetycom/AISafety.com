import type { Catalog, Listing } from './types'

/**
 * Communities the site lists in places the visitor names in their message.
 *
 * The bot only finds a local group if it thinks to run a community search,
 * and on a page about something else (training, events) it often doesn't:
 * visitors who said which country they live or work in were answered with
 * programs alone, or with an "Are there communities in …?" chip instead of
 * the group itself (December 2026: shown in 4 of 15 replayed replies). So
 * the route matches the visitor's own words against the places the
 * community listings name and tells the bot which groups exist there, in
 * the context line.
 *
 * Only the visitor's typed words count – never their approximate location
 * (that is a guess, with its own rules) and never attached documents (a CV
 * names every city someone has worked in).
 */

export interface PlaceCommunities {
  /** The place as the listings spell it ("Ghana", "Berlin", "UK"). */
  place: string
  /** Active groups first, then semi-active. */
  names: string[]
}

const ACTIVE_LEVELS = ['Active', 'Semi-active']

/** Location parts that are regions, not places someone lives in or works on. */
const NOT_A_PLACE = new Set(
  [
    'Europe',
    'Online',
    'Global',
    'Worldwide',
    'Remote',
    'International',
    'Virtual',
    'Multiple',
    'Various',
    'Anywhere',
  ].map(s => s.toLowerCase())
)

/** Other ways visitors write a place the listings name. */
const ALIASES: Record<string, string[]> = {
  USA: ['US', 'U.S.', 'U.S.A.', 'United States'],
  UK: ['U.K.', 'United Kingdom', 'England', 'Britain', 'Scotland', 'Wales'],
  'Washington D.C.': [
    'Washington DC',
    'Washington, DC',
    'Washington, D.C.',
    'D.C.',
  ],
  'New York': ['NYC'],
  Bengaluru: ['Bangalore'],
  'United Arab Emirates': ['UAE'],
  Turkey: ['Turkiye'],
  Vietnam: ['Viet Nam'],
}

/** Matched only with their capital letter: also everyday words. */
const CAPITALIZED_ONLY = new Set(['Turkey', 'Chile', 'China', 'Providence'])

/** Also first names: matched only after "in", "from", "near" and the like. */
const AFTER_PREPOSITION_ONLY = new Set([
  'Troy',
  'Madison',
  'Austin',
  'Victoria',
])

/** Two-letter abbreviations are matched exactly as written ("us" is a word);
 *  longer ones also in lower case ("usa", "nyc"). */
const isShortAbbreviation = (s: string) =>
  /^[A-Z.]+$/.test(s) && s.replace(/\./g, '').length <= 2

/** Lower-case-free comparison: Montréal = Montreal, Zürich = Zurich. */
export function foldAccents(s: string): string {
  return s.normalize('NFD').replace(/\p{M}/gu, '')
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

function patternFor(place: string, written: string): RegExp {
  const word = escape(foldAccents(written))
  const before = AFTER_PREPOSITION_ONLY.has(place)
    ? '(?<=(?<![\\p{L}\\p{N}])(?:[Ii]n|[Ff]rom|[Nn]ear|[Aa]round|[Aa]t|[Tt]o)\\s+)'
    : '(?<![\\p{L}\\p{N}])'
  const exact =
    isShortAbbreviation(written) ||
    CAPITALIZED_ONLY.has(place) ||
    AFTER_PREPOSITION_ONLY.has(place)
  return new RegExp(`${before}${word}(?![\\p{L}\\p{N}])`, exact ? 'u' : 'iu')
}

interface PlaceIndex {
  places: Array<{ place: string; patterns: RegExp[]; listings: Listing[] }>
}

const indexCache = new WeakMap<Catalog, PlaceIndex>()

function buildIndex(catalog: Catalog): PlaceIndex {
  const byPlace = new Map<string, Listing[]>()
  for (const l of catalog.listings) {
    if (l.type !== 'community') continue
    if (!ACTIVE_LEVELS.includes(l.meta.activityLevel ?? '')) continue
    for (const raw of (l.meta.location ?? '').split(/[,&/;]/)) {
      const place = raw.trim()
      if (place.length < 2 || NOT_A_PLACE.has(place.toLowerCase())) continue
      const list = byPlace.get(place) ?? []
      if (!list.includes(l)) list.push(l)
      byPlace.set(place, list)
    }
  }
  const places = [...byPlace.entries()].map(([place, listings]) => ({
    place,
    patterns: [place, ...(ALIASES[place] ?? [])].map(w => patternFor(place, w)),
    listings: [...listings].sort(
      (a, b) =>
        ACTIVE_LEVELS.indexOf(a.meta.activityLevel ?? '') -
        ACTIVE_LEVELS.indexOf(b.meta.activityLevel ?? '')
    ),
  }))
  return { places }
}

/** Places named in `text` that have active or semi-active community
 *  listings. When the visitor names a city and its country ("Berlin,
 *  Germany"), only the city is kept. At most three places. */
export function placesWithCommunities(
  catalog: Catalog,
  text: string
): PlaceCommunities[] {
  if (!text.trim()) return []
  let index = indexCache.get(catalog)
  if (!index) {
    index = buildIndex(catalog)
    indexCache.set(catalog, index)
  }
  const folded = foldAccents(text)
  const hits = index.places.filter(p => p.patterns.some(re => re.test(folded)))
  // Drop a place whose groups include all of another named place's groups:
  // "Berlin, Germany" is about Berlin, not all fifteen German groups.
  const kept = hits.filter(
    p =>
      !hits.some(
        q =>
          q !== p &&
          q.listings.length < p.listings.length &&
          q.listings.every(l => p.listings.includes(l))
      )
  )
  return kept
    .sort((a, b) => a.listings.length - b.listings.length)
    .slice(0, 3)
    .map(p => ({ place: p.place, names: p.listings.map(l => l.name) }))
}

/** Past this many groups a place is too big for a list to help ("USA"):
 *  the bot should search near the visitor's city instead. */
const SHOW_NAMES = 4

/** The line the context block carries, or null when nothing matched. */
export function namedPlacesLine(found: PlaceCommunities[]): string | null {
  if (found.length === 0) return null
  const parts = found.map(({ place, names }) =>
    names.length > SHOW_NAMES
      ? `${place} (${names.length} listed across it – search \`near\` the visitor's city, or ask which city)`
      : `${place} (${names.join('; ')}) – search_listings({ type: 'community', filters: { location: '${place}' } })`
  )
  return `Communities listed in places the visitor named in this message (their own words, not the approximate location): ${parts.join(' | ')}`
}
