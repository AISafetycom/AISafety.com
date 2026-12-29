// Builds src/lib/places/places.tsv.gz, the list behind the city box on
// /communities, from GeoNames' cities500.txt (every place with more than 500
// people; https://download.geonames.org/export/dump/, CC BY 4.0).
//
//   node scripts/build-places.mjs <path to cities500.txt>
//
// One place per line, biggest first: value, name, country, latitude,
// longitude, the value folded for searching when that isn't just its lower
// case, and other spellings of a bigger place's name ("Petah Tikva"), with a
// bar between them.

import { readFileSync, writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { foldForSearch } from '../src/lib/search.ts'

const source = process.argv[2]
if (!source) throw new Error('Usage: build-places.mjs <cities500.txt>')

// The directory's own names for countries, where they aren't the usual ones.
const COUNTRY = {
  US: 'USA',
  GB: 'UK',
  TR: 'Turkey',
  HK: 'Hong Kong',
  MO: 'Macao',
  CD: 'DR Congo',
  CG: 'Republic of the Congo',
  BA: 'Bosnia and Herzegovina',
  CI: 'Ivory Coast',
  MM: 'Myanmar',
  PS: 'Palestine',
  TT: 'Trinidad and Tobago',
}
const names = new Intl.DisplayNames(['en'], { type: 'region' })
const countryName = code => COUNTRY[code] ?? names.of(code)

// Three big countries reuse city names from one state to the next.
const REGION = {
  US: Object.fromEntries(
    'AL Alabama|AK Alaska|AZ Arizona|AR Arkansas|CA California|CO Colorado|CT Connecticut|DE Delaware|DC District of Columbia|FL Florida|GA Georgia|HI Hawaii|ID Idaho|IL Illinois|IN Indiana|IA Iowa|KS Kansas|KY Kentucky|LA Louisiana|ME Maine|MD Maryland|MA Massachusetts|MI Michigan|MN Minnesota|MS Mississippi|MO Missouri|MT Montana|NE Nebraska|NV Nevada|NH New Hampshire|NJ New Jersey|NM New Mexico|NY New York|NC North Carolina|ND North Dakota|OH Ohio|OK Oklahoma|OR Oregon|PA Pennsylvania|RI Rhode Island|SC South Carolina|SD South Dakota|TN Tennessee|TX Texas|UT Utah|VT Vermont|VA Virginia|WA Washington|WV West Virginia|WI Wisconsin|WY Wyoming'
      .split('|')
      .map(s => [s.slice(0, 2), s.slice(3)])
  ),
  CA: {
    '01': 'Alberta',
    '02': 'British Columbia',
    '03': 'Manitoba',
    '04': 'New Brunswick',
    '05': 'Newfoundland and Labrador',
    '07': 'Nova Scotia',
    '08': 'Ontario',
    '09': 'Prince Edward Island',
    10: 'Quebec',
    11: 'Saskatchewan',
    12: 'Yukon',
    13: 'Northwest Territories',
    14: 'Nunavut',
  },
  AU: {
    '01': 'Australian Capital Territory',
    '02': 'New South Wales',
    '03': 'Northern Territory',
    '04': 'Queensland',
    '05': 'South Australia',
    '06': 'Tasmania',
    '07': 'Victoria',
    '08': 'Western Australia',
  },
}

// Names people type that GeoNames files under another one. Each becomes a
// line of its own for the same place; the search shows a place only once.
const ALSO = {
  'DE Köln': ['Cologne'],
  'DE Hannover': ['Hanover'],
  'DE Frankfurt am Main': ['Frankfurt'],
  'CH Luzern': ['Lucerne'],
  'IN Bengaluru': ['Bangalore'],
  'IN Mumbai': ['Bombay'],
  'IN Kolkata': ['Calcutta'],
  'IN Chennai': ['Madras'],
  'IN Mysuru': ['Mysore'],
  'IN Gurugram': ['Gurgaon'],
  'IN Prayagraj': ['Allahabad'],
  'IN Thiruvananthapuram': ['Trivandrum'],
  'IN Kochi': ['Cochin'],
  'IN Vadodara': ['Baroda'],
  'VN Ho Chi Minh City': ['Saigon'],
  'UA Kyiv': ['Kiev'],
  'BE Gent': ['Ghent'],
  'BE Brugge': ['Bruges'],
  'PL Kraków': ['Cracow'],
  'ES Sevilla': ['Seville'],
  'MA Marrakesh': ['Marrakech'],
  'US New York City': ['New York', 'NYC'],
  'US Washington': ['Washington DC'],
  'CA Québec': ['Quebec City'],
  'CN Beijing': ['Peking'],
  'CN Guangzhou': ['Canton'],
  'MM Yangon': ['Rangoon'],
  'PH Cebu City': ['Cebu'],
  'SA Makkah': ['Mecca'],
  'DK Århus': ['Aarhus'],
  'PT Porto': ['Oporto'],
  'GB Kingston upon Hull': ['Hull'],
}

// Places that no longer exist.
const GONE = new Set(['PPLH', 'PPLQ', 'PPLW', 'PPLCH'])

const km = (a, b) => {
  const r = Math.PI / 180
  const x =
    Math.sin(((b.lat - a.lat) * r) / 2) ** 2 +
    Math.sin(((b.lng - a.lng) * r) / 2) ** 2 *
      Math.cos(a.lat * r) *
      Math.cos(b.lat * r)
  return 12742 * Math.asin(Math.sqrt(x))
}

const places = readFileSync(source, 'utf8')
  .split('\n')
  .filter(Boolean)
  .map(line => {
    const f = line.split('\t')
    if (f.length !== 19) throw new Error(`Unexpected line: ${line}`)
    return {
      name: f[1].trim(),
      others: f[3].split(','),
      lat: Number(f[4]),
      lng: Number(f[5]),
      kind: f[7],
      code: f[8],
      region: REGION[f[8]]?.[f[10]],
      people: Number(f[14]),
    }
  })
  .filter(p => !GONE.has(p.kind) && p.name && p.code)
  .sort((a, b) => b.people - a.people)

const big = Map.groupBy(
  places.filter(p => p.people >= 50000 && p.kind !== 'PPLX'),
  p => p.code
)
const nearestBig = p => {
  let best = null
  let least = Infinity
  for (const b of big.get(p.code) ?? []) {
    const d = km(p, b)
    if (b.name !== p.name && d < least) [best, least] = [b, d]
  }
  return best?.name
}

// Other spellings, in our alphabet, that typing the name wouldn't find. Codes
// ("TLV") are left out.
const bare = s => foldForSearch(s).replace(/[^\p{L}\p{N}]/gu, '')
function otherSpellings(p) {
  if (p.people < 15000) return []
  const name = bare(p.name)
  const kept = new Map()
  for (const other of p.others) {
    const s = other.trim()
    if (!/^[\p{Script=Latin}\p{M}\s'’.()-]{3,40}$/u.test(s)) continue
    if (s === s.toUpperCase()) continue
    const b = bare(s)
    if (!name.startsWith(b) && !kept.has(b)) kept.set(b, s)
  }
  return [...kept.values()]
}

const taken = new Set()
const lines = []
const unused = new Set(Object.keys(ALSO))
let dropped = 0
function add(p, name, others = []) {
  const country = countryName(p.code)
  const where =
    name === country ? [] : p.region ? [p.region, country] : [country]
  let value = [name, ...where].join(', ')
  if (taken.has(value)) {
    // A second place of that name: told apart by the nearest city.
    const near = nearestBig(p)
    value = [`${name} (near ${near})`, ...where].join(', ')
    if (!near || taken.has(value)) return void dropped++
  }
  taken.add(value)
  const folded = foldForSearch(value)
  lines.push(
    [
      value,
      name,
      country,
      p.lat.toFixed(2),
      p.lng.toFixed(2),
      folded === value.toLowerCase() ? '' : folded,
      others.join('|'),
    ].join('\t')
  )
}
for (const p of places) {
  add(p, p.name, otherSpellings(p))
  const key = `${p.code} ${p.name}`
  const also = unused.delete(key) ? [...ALSO[key]] : []
  if (/^St\. /.test(p.name))
    also.push(p.name.replace('St. ', 'St '), p.name.replace('St. ', 'Saint '))
  if (/^Saint /.test(p.name))
    also.push(p.name.replace('Saint ', 'St '), p.name.replace('Saint ', 'St. '))
  for (const name of also) add(p, name)
}
if (unused.size)
  console.warn('Not found, so not added:', [...unused].join(', '))

const out = new URL('../src/lib/places/places.tsv.gz', import.meta.url)
const zipped = gzipSync(lines.join('\n') + '\n', { level: 9 })
writeFileSync(out, zipped)
console.log(
  `${lines.length} lines from ${places.length} places, ${dropped} same-name places left out, ${(zipped.length / 1e6).toFixed(1)} MB`
)
