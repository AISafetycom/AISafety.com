// Finds places by name for the city box on /communities (/api/places). The
// list is GeoNames' (see README.md). It's read on the server and stays there:
// a visitor gets only the few that match what they typed.

import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { promisify } from 'node:util'
import { gunzip } from 'node:zlib'
import { foldForSearch } from '../search'

export interface Place {
  /** As it reads in the box: "Wellsford, New Zealand". */
  value: string
  /** The place alone: "Wellsford". */
  name: string
  /** Named the way communities' Locations name it: "UK", "USA". */
  country: string
  lat: number
  lng: number
}

export interface IndexedPlace extends Place {
  /** The value as searched: lower case, no accents or commas. */
  folded: string
  /** Where the name ends in it. A word after that isn't the place's own:
   *  "oman" isn't every town in Oman. */
  nameEnd: number
  /** Other spellings of the name, as written and as searched. */
  others: { name: string; folded: string }[]
}

const MOST_SHOWN = 8

/** Reads the list's lines, biggest place first (scripts/build-places.mjs). */
export function parsePlaces(tsv: string): IndexedPlace[] {
  return tsv
    .split('\n')
    .filter(Boolean)
    .map(line => {
      const [value, name, country, lat, lng, folded, others] = line.split('\t')
      const place = { value, name, country, lat: Number(lat), lng: Number(lng) }
      if (!country || Number.isNaN(place.lat) || Number.isNaN(place.lng))
        throw new Error(`Unreadable line in places.tsv.gz: ${line}`)
      const whole = folded || value.toLowerCase()
      const end = whole.search(/ \(near |,/)
      return {
        ...place,
        folded: whole.replaceAll(',', ''),
        nameEnd: end < 0 ? whole.length : end,
        others: others
          ? others.split('|').map(o => ({ name: o, folded: foldForSearch(o) }))
          : [],
      }
    })
}

/** The places whose name is, starts with, or has a word starting with what's
 *  typed, in that order and biggest first. A place filed under two names
 *  (Bengaluru, Bangalore) shows once, under the one that matched. */
export function searchPlaces(
  places: readonly IndexedPlace[],
  typed: string
): Place[] {
  // Without commas, so "london uk" finds "London, UK".
  const q = foldForSearch(typed).replaceAll(',', '').trim()
  if (!q) return []
  const exact: IndexedPlace[] = []
  const starts: IndexedPlace[] = []
  const words: IndexedPlace[] = []
  for (const p of places) {
    const at = p.folded.indexOf(q)
    if (at < 0) continue
    if (at === 0) {
      if (q.length === p.nameEnd || q.length === p.folded.length) exact.push(p)
      else if (starts.length < MOST_SHOWN * 2) starts.push(p)
    } else if (
      words.length < MOST_SHOWN * 2 &&
      at < p.nameEnd &&
      /[\s(/-]/.test(p.folded[at - 1])
    )
      words.push(p)
  }
  const seen = new Set<string>()
  const found: Place[] = []
  for (const p of [...exact, ...starts, ...words]) {
    const spot = `${p.lat},${p.lng}`
    if (seen.has(spot)) continue
    seen.add(spot)
    const { value, name, country, lat, lng } = p
    found.push({ value, name, country, lat, lng })
    if (found.length === MOST_SHOWN) return found
  }
  if (exact.length > 0 || starts.length > 0) return found

  // No name starts with it, so another spelling may: "petah tikva" for
  // Petaẖ Tiqva. It's shown spelled as typed, or the box wouldn't list it.
  for (const p of places) {
    const spot = `${p.lat},${p.lng}`
    const other = p.others.find(o => o.folded.startsWith(q))
    if (!other || seen.has(spot)) continue
    seen.add(spot)
    const { name, country, lat, lng } = p
    const value = other.name + p.value.slice(name.length)
    found.push({ value, name: other.name, country, lat, lng })
    if (found.length === MOST_SHOWN) break
  }
  return found
}

let loading: Promise<IndexedPlace[]> | null = null

/** The whole list, unpacked once per server. */
export function loadPlaces(): Promise<IndexedPlace[]> {
  loading ??= readFile(path.join(process.cwd(), 'src/lib/places/places.tsv.gz'))
    .then(zipped => promisify(gunzip)(zipped))
    .then(tsv => parsePlaces(tsv.toString('utf8')))
    .catch(err => {
      // The next request tries again.
      loading = null
      throw err
    })
  return loading
}
