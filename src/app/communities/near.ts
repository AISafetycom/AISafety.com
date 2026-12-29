// Which communities are near a city, for the Local tab's "Find communities
// near you" box. Pure, so it can be tested without a browser.

import type { Community } from '@/lib/data/communities'
import { haversineKm } from '@/lib/assistant/geocode'
import { coveredCountries } from './location'

export interface City {
  /** As it reads in the box: "Tel Aviv, Israel". */
  value: string
  /** The city alone: "Tel Aviv". */
  name: string
  /** Named the way communities' Locations name it: "UK", "USA". */
  country: string
  lat: number
  lng: number
}

/** How far away a community still counts as near. */
export const NEAR_KM = 50

type Placed = Pick<Community, 'id' | 'location' | 'latitude' | 'longitude'>

/** A community for the city's whole country, or a region it's in. Its map pin
 *  is only somewhere in that country, so distance says nothing about it. In a
 *  city-state (Singapore) the country is the city: that one goes by distance. */
function coversCountry(community: Placed, city: City): boolean {
  if (!community.location || city.name === city.country) return false
  const wholePlaces = community.location
    .split(' & ')
    .filter(part => !part.includes(','))
  return coveredCountries(wholePlaces.join(' & ')).includes(city.country)
}

export function communitiesNear<T extends Placed>(
  communities: readonly T[],
  city: City
): { near: T[]; countrywide: T[] } {
  const near: T[] = []
  const countrywide: T[] = []
  for (const c of communities) {
    if (coversCountry(c, city)) countrywide.push(c)
    else if (
      c.location &&
      c.latitude !== null &&
      c.longitude !== null &&
      haversineKm(city, { lat: c.latitude, lng: c.longitude }) <= NEAR_KM
    )
      near.push(c)
  }
  return { near, countrywide }
}

/** What the box says once a city is picked. */
export function nearSummary(
  near: number,
  countrywide: number,
  city: Pick<City, 'name'>
): string {
  // "The whole country", not its name, which would need "the" for some.
  const covers = `${countrywide === 1 ? 'covers' : 'cover'} the whole country`
  if (near === 0) {
    return countrywide === 0
      ? `No communities near ${city.name} yet.`
      : `No communities near ${city.name} yet, but ${countrywide} ${covers}.`
  }
  const nearby = `${near} ${near === 1 ? 'community' : 'communities'} near ${city.name}`
  return countrywide === 0
    ? `${nearby}.`
    : `${nearby}, and ${countrywide} that ${covers}.`
}
