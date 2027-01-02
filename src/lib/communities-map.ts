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
