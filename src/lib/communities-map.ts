import type { Community } from './data/communities'

// The Mapbox GL build the /communities map loads from Mapbox's CDN. One place
// for the version, so the page's preload and script tags and the sitewide
// background prefetch (MapPreload) always name the same two files: a prefetch
// of any other URL would be wasted, and a version bump here reaches both.
// 3.33.0 since 23 Nov 2026. Builds before 3.11 get an older Mapbox Standard
// basemap that ignores the colors set in the map's Mapbox Studio style (sea,
// greenspace, country borders), so the borders showed Mapbox's default pink.
export const MAPBOX_GL_VERSION = 'v3.33.0'
export const MAPBOX_GL_JS_URL = `https://api.mapbox.com/mapbox-gl-js/${MAPBOX_GL_VERSION}/mapbox-gl.js`
export const MAPBOX_GL_CSS_URL = `https://api.mapbox.com/mapbox-gl-js/${MAPBOX_GL_VERSION}/mapbox-gl.css`

// The site's Mapbox account: its public token (made to be sent to browsers)
// and the style drawn in Mapbox Studio.
export const MAPBOX_TOKEN =
  'pk.eyJ1IjoiYWxpZ25tZW50ZWNvc3lzdGVtZGV2ZWxvcG1lbnQiLCJhIjoiY201YnNnbnpzNTEyNTJtcHYzMWVhand6OSJ9._HknM4VVUlEU6mbv8NagGw'
export const MAPBOX_STYLE =
  'mapbox://styles/alignmentecosystemdevelopment/cmh1t3h6u00e401st9gu75gvq'

/** Whether a community gets a pin: a local one (tied to a place, whether it
 *  meets in person or online) with coordinates. Inactive communities are left
 *  off the map on purpose; they stay in the cards below it, where the
 *  Activity level filter shows them. */
export function getsPin(
  c: Pick<Community, 'latitude' | 'longitude' | 'scope' | 'activityLevel'>
): boolean {
  return (
    c.latitude !== null &&
    c.longitude !== null &&
    c.scope === 'Local' &&
    c.activityLevel !== 'Inactive'
  )
}

/** Closer than this (in degrees, about 20 meters) two pins never come apart:
 *  the map stops merging pins into numbers at zoom 18, and there they would
 *  still cover each other. */
const SAME_SPOT = 0.0002
/** How far apart such pins are drawn: about 100 meters. */
const APART = 0.001

interface Spot {
  id: string
  lat: number
  lng: number
}

/** Where each pin is drawn: on its own spot, or a little to the side when
 *  another community is on the very same one. Several groups listed only as
 *  "Canada", or under one city, share its center; clicking their number used
 *  to zoom in on what looked like a single pin, with the others under it and
 *  out of reach. Goes by record id, so a pin is always drawn in one place. */
export function spreadApart(
  pins: readonly Spot[]
): Map<string, { lat: number; lng: number }> {
  const drawn: Spot[] = []
  const covered: Spot[] = []
  for (const pin of [...pins].sort((a, b) => (a.id < b.id ? -1 : 1))) {
    const under = drawn.some(d => apart(d, pin) < SAME_SPOT)
    ;(under ? covered : drawn).push(pin)
  }
  for (const pin of covered) drawn.push({ ...pin, ...beside(pin, drawn) })
  return new Map(drawn.map(({ id, lat, lng }) => [id, { lat, lng }]))
}

const apart = (
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
) => Math.hypot(a.lat - b.lat, a.lng - b.lng)

/** The nearest free place around a spot: eight to a ring, ring after ring. */
function beside(pin: Spot, taken: readonly Spot[]) {
  for (let ring = 1; ; ring++) {
    for (let turn = 0; turn < 8; turn++) {
      const angle = (turn * Math.PI) / 4
      const at = {
        lat: pin.lat + Math.sin(angle) * APART * ring,
        lng: pin.lng + Math.cos(angle) * APART * ring,
      }
      if (!taken.some(t => apart(t, at) < APART * 0.7)) return at
    }
  }
}
