// The callcongress.ai banner (src/components/CallBanner.tsx): who sees it and
// until when. A trial for visitors in the USA, started December 2026; it
// switches itself off at the end date unless that is moved here.

/** Where the banner's button goes. withUtm() adds the UTM tags. */
export const CALL_BANNER_URL = 'https://callcongress.ai/'

/** The banner shows until midnight at the start of this day, Pacific time
 *  (08:00 UTC), so it covers all of 14 January 2027 in every US time zone. */
export const CALL_BANNER_ENDS = Date.parse('2027-01-15T08:00:00Z')

/** Country codes (ISO 3166-1 alpha-2, as Vercel sends them) that see it. */
export const CALL_BANNER_COUNTRIES: readonly string[] = ['US']

/** How long a looked-up country is trusted before asking again. */
export const COUNTRY_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000

/** Whether the banner shows for this visitor right now. */
export function callBannerShows({
  country,
  closed,
  now,
}: {
  /** The visitor's country code, or null when it isn't known. */
  country: string | null
  /** The visitor closed the banner before, in this browser. */
  closed: boolean
  now: number
}): boolean {
  if (closed) return false
  if (now >= CALL_BANNER_ENDS) return false
  return country != null && CALL_BANNER_COUNTRIES.includes(country)
}

/** A country remembered in localStorage: `{ country, at }`, where `at` is
 *  when it was looked up. Returns the country (null for "looked up, not
 *  known") while it is fresh, or undefined when there is nothing usable and
 *  it should be looked up again. */
export function freshCountry(
  stored: string | null,
  now: number
): string | null | undefined {
  if (!stored) return undefined
  let parsed: unknown
  try {
    parsed = JSON.parse(stored)
  } catch {
    return undefined
  }
  if (!parsed || typeof parsed !== 'object') return undefined
  const { country, at } = parsed as { country?: unknown; at?: unknown }
  if (typeof at !== 'number' || now - at > COUNTRY_MAX_AGE_MS || now < at)
    return undefined
  if (country === null) return null
  return typeof country === 'string' ? country : undefined
}
