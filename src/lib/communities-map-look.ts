/* eslint-disable @typescript-eslint/no-explicit-any */

// How the /communities map looks: the site's own colors over the Mapbox Studio
// style, and the numbers that pins close together merge into. The public map
// (CommunitiesMap.tsx) and the admin's copies of it (the Queue's PinSpot.tsx
// and the communities map editor) share it, so they stay alike.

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

// How close together, in pixels, pins merge into a number.
export const CLUSTER_RADIUS = 40

// The numbers, as a layer over a clustered source.
export function addBubbles(map: any, source: string, layer: string) {
  // A bubble is drawn like the pin: the pin's teal gradient (--teal-400
  // fading to --teal-500, the design system's alt gradient surface) in a
  // white ring like the pin's white frame. Rasterized per size at the
  // screen's pixel density, as the pins are, so it stays sharp.
  const dpr = window.devicePixelRatio || 1
  const cssVar = (name: string) =>
    getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  const bubbleRadii: Record<string, number> = { sm: 14, md: 18, lg: 22 }
  const RING = 2
  for (const [size, radius] of Object.entries(bubbleRadii)) {
    if (map.hasImage(`bubble-${size}`)) continue
    const side = Math.round((radius + RING) * 2 * dpr)
    const canvas = document.createElement('canvas')
    canvas.width = side
    canvas.height = side
    const ctx = canvas.getContext('2d')!
    const c = side / 2
    ctx.beginPath()
    ctx.arc(c, c, c, 0, Math.PI * 2)
    ctx.fillStyle = cssVar('--white')
    ctx.fill()
    // Same light-to-dark direction as pin.svg's radial gradient.
    const gradient = ctx.createRadialGradient(
      side * 0.39,
      side * 0.22,
      0,
      side * 0.39,
      side * 0.22,
      side
    )
    gradient.addColorStop(0, cssVar('--teal-400'))
    gradient.addColorStop(1, cssVar('--teal-500'))
    ctx.beginPath()
    ctx.arc(c, c, c - RING * dpr, 0, Math.PI * 2)
    ctx.fillStyle = gradient
    ctx.fill()
    map.addImage(`bubble-${size}`, ctx.getImageData(0, 0, side, side), {
      pixelRatio: dpr,
    })
  }
  map.addLayer({
    id: layer,
    type: 'symbol',
    source,
    filter: ['has', 'point_count'],
    layout: {
      'icon-image': [
        'step',
        ['get', 'point_count'],
        'bubble-sm',
        10,
        'bubble-md',
        50,
        'bubble-lg',
      ],
      'icon-allow-overlap': true,
      'text-field': ['get', 'point_count_abbreviated'],
      // Inter, the site's font, from Mapbox's font server.
      'text-font': ['Inter Bold'],
      // 13px, the size of .paragraph-xs-bold, the site's smallest text.
      'text-size': 13,
      'text-allow-overlap': true,
    },
    paint: {
      'text-color': cssVar('--teal-900'),
      // Full brightness: the basemap's dusk lighting would darken them.
      'icon-emissive-strength': 1,
      'text-emissive-strength': 1,
    },
  })
}

// Zooms in to where a number's pins split apart.
export function openBubble(map: any, source: string, bubble: any) {
  map
    .getSource(source)
    .getClusterExpansionZoom(
      bubble.properties?.cluster_id,
      (err: unknown, zoom: number) => {
        if (err) {
          console.warn('Community cluster zoom failed', err)
          return
        }
        map.easeTo({ center: bubble.geometry.coordinates, zoom })
      }
    )
}
