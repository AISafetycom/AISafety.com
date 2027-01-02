/* eslint-disable @typescript-eslint/no-explicit-any */

// How the /communities map is colored: the site's own look over the Mapbox
// Studio style. The public map (CommunitiesMap.tsx) and the Queue's small copy
// of it (src/app/admin/queue/PinSpot.tsx) both use it, so they stay alike.

// Basemap layers left off the map: the ocean and sea names ("North Atlantic
// Ocean"), the seafloor shading, so the sea is one flat color, and the pale
// glow drawn under the borders. Mapbox Standard has no switch for any of them
// alone (one switch covers every place name), so they're dropped by layer.
const HIDDEN_BASEMAP_LAYERS = [
  'water-line-label',
  'water-point-label',
  'water-depth',
  'admin-0-boundary-bg',
  'admin-1-boundary-bg',
]
const BORDER_LAYERS = [
  'admin-0-boundary',
  'admin-1-boundary',
  'admin-0-boundary-disputed',
]

// A #rrggbb color from globals.css at the given opacity, as rgba(): Mapbox
// can't read CSS color-mix().
function withOpacity(hex: string, opacity: number) {
  if (!/^#[0-9a-f]{6}$/i.test(hex))
    throw new Error(
      `[communities map] Expected a #rrggbb color from globals.css, got "${hex}"`
    )
  const n = parseInt(hex.slice(1), 16)
  return `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, ${opacity})`
}

// The basemap's lit layers that this map colors, made to show their config
// color exactly. The style's dusk light would otherwise darken and tint them,
// as it did the land.
function restyleBasemapLayer(layer: any) {
  if (layer.id === 'water')
    return {
      ...layer,
      paint: {
        ...layer.paint,
        'fill-color': ['config', 'colorWater'],
        'fill-emissive-strength': 1,
      },
    }
  if (BORDER_LAYERS.includes(layer.id))
    return {
      ...layer,
      paint: {
        ...layer.paint,
        'line-color': ['config', 'colorAdminBoundaries'],
        'line-emissive-strength': 1,
      },
    }
  // Every name on the map (places, mountains and deserts, points of
  // interest), which Mapbox otherwise colors several ways, lightens under the
  // dusk light and rings with a grey halo.
  if (layer.type === 'symbol' && layer.layout?.['text-field'])
    return {
      ...layer,
      paint: {
        ...layer.paint,
        'text-color': ['config', 'colorPlaceLabels'],
        'text-halo-width': 0,
        'text-emissive-strength': 1,
      },
    }
  return layer
}

// Puts the map in the site's colors (globals.css) and drops the ocean names
// and seafloor shading. The Mapbox Studio style supplies the shapes; its
// colors are replaced here so the map matches the page around it.
export function applySiteLook(map: any) {
  const palette = getComputedStyle(document.documentElement)
  const color = (name: string) => palette.getPropertyValue(name).trim()
  // Land is the Studio style's own country fill. Full emissive strength keeps
  // the dusk light from tinting it navy, so it shows exactly --teal-800.
  map.setPaintProperty('country-boundaries', 'fill-color', color('--teal-800'))
  map.setPaintProperty(
    'country-boundaries',
    'fill-outline-color',
    color('--teal-800')
  )
  map.setPaintProperty('country-boundaries', 'fill-emissive-strength', 1)
  const basemap = map.getStyle().imports?.find((i: any) => i.id === 'basemap')
  if (!basemap?.data) {
    console.warn(
      '[communities map] The style has no embedded basemap, so its colors and ocean names were left as they are'
    )
    return
  }
  map.updateImport('basemap', {
    ...basemap,
    config: {
      ...basemap.config,
      // The page background, so the map blends into the page.
      colorWater: color('--teal-900'),
      // The guide's alt border color: --teal-300 at 30%.
      colorAdminBoundaries: withOpacity(color('--teal-300'), 0.3),
      colorPlaceLabels: color('--teal-grey-300'),
    },
    data: {
      ...basemap.data,
      layers: basemap.data.layers
        .filter((l: any) => !HIDDEN_BASEMAP_LAYERS.includes(l.id))
        .map(restyleBasemapLayer),
    },
  })
}
