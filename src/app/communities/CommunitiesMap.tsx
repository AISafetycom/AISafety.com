'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Script from 'next/script'
import Button from '@/components/Button'
import FilterDropdown from '@/components/FilterDropdown'
import Icon from '@/components/Icon'
import MapControls from '@/components/MapControls'
// MOCK-UP ONLY: the Group type filter, shared with the one above the cards.
import {
  FIRST_CHAPTER_TYPE,
  GROUP_TYPES,
  groupTypeLabel,
  groupTypeOf,
  hasMockChapters,
} from '@/lib/data/mock-chapters'
import {
  pillGroupTypes,
  togglePillGroupType,
  toggleShownGroupType,
  useShownGroupTypes,
} from './group-type-filter'
import styles from './page.module.css'
import { Community } from '@/lib/data/communities'
import { optionCounts } from '@/lib/filter-counts'
import { positionTooltip } from '@/lib/mapTooltip'
import {
  trackListingClick,
  trackListingHover,
  trackCardsButtonClick,
  trackEvent,
} from '@/lib/analytics'
import { withUtm } from '@/lib/utm'
import { MAPBOX_GL_CSS_URL, MAPBOX_GL_JS_URL } from '@/lib/communities-map'
import { SHOW_ONLINE_EVENT } from '@/lib/community-tabs'

interface CommunitiesMapProps {
  communities: Community[]
}

const INITIAL_CENTER: [number, number] = [0, 30]
const INITIAL_ZOOM = 1.5
// MOCK-UP ONLY: the part of the world with groups in it, west coast of North
// America to New Zealand (southwest corner, then northeast).
const ALL_GROUPS = [
  [-124, -44],
  [177, 63],
]
// The invisible layer that picks up hover and taps on pins (see pinHitArea).
const PIN_HIT_LAYER = 'community-pin-hits'
// The invisible box that keeps place names off the title (see
// keepNamesOffTitle), and the clear space it leaves around the title, in px.
const TITLE_BOX = 'title-box'
const TITLE_GAP = 8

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

/* eslint-disable @typescript-eslint/no-explicit-any */
declare global {
  interface Window {
    mapboxgl: any
  }
}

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
function applySiteLook(map: any) {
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

// Keeps place names out from under the map's title. Which names land there
// depends on the window's size (Greenland on a tall one, Iceland and Sweden on
// a laptop) and changes as the visitor moves the map, so no name is hidden for
// good. Instead an invisible box stays under the title: Mapbox leaves out any
// name that would touch something already on the map, and shows it again once
// there is room. Pins ignore the box, since they are allowed to overlap.
function keepNamesOffTitle(map: any, title: HTMLElement) {
  let boxSize = ''
  // Mapbox can only pin things to a place, not to the screen, so the box moves
  // to whichever place is under the title now.
  function boxUnderTitle() {
    const titleRect = title.getBoundingClientRect()
    const mapRect = map.getCanvas().getBoundingClientRect()
    const width = Math.ceil(titleRect.width) + TITLE_GAP * 2
    const height = Math.ceil(titleRect.height) + TITLE_GAP * 2
    // The title is smaller on mobile, so the box is redrawn when it changes.
    if (boxSize !== `${width}x${height}`) {
      boxSize = `${width}x${height}`
      if (map.hasImage(TITLE_BOX)) map.removeImage(TITLE_BOX)
      map.addImage(TITLE_BOX, {
        width,
        height,
        data: new Uint8Array(width * height * 4),
      })
    }
    return {
      type: 'Feature' as const,
      properties: {},
      geometry: {
        type: 'Point' as const,
        coordinates: map
          .unproject([
            titleRect.left + titleRect.width / 2 - mapRect.left,
            titleRect.top + titleRect.height / 2 - mapRect.top,
          ])
          .toArray(),
      },
    }
  }
  map.addSource(TITLE_BOX, { type: 'geojson', data: boxUnderTitle() })
  map.addLayer({
    id: TITLE_BOX,
    type: 'symbol',
    source: TITLE_BOX,
    layout: { 'icon-image': TITLE_BOX, 'icon-allow-overlap': true },
  })
  // Also fires when the map changes size.
  map.on('move', () => map.getSource(TITLE_BOX).setData(boxUnderTitle()))
}

// The communities that get a pin: local ones (tied to a place, whether they
// meet in person or online) with coordinates.
function hasPin(c: Community) {
  return (
    c.latitude !== null &&
    c.longitude !== null &&
    c.scope === 'Local' &&
    // Inactive communities are left off the map on purpose; they stay
    // in the cards below, where the Activity level filter shows them.
    c.activityLevel !== 'Inactive'
  )
}

function toMapPins(communities: Community[]) {
  return communities.filter(hasPin).map(c => {
    const typeStr = c.type.join(' ').toLowerCase()
    let locationType = 'city'
    if (typeStr.includes('country')) locationType = 'country'
    else if (typeStr.includes('continent') || typeStr.includes('global'))
      locationType = 'continent'
    return {
      // Airtable record id — lets analytics join map interactions back
      // to the exact source record.
      id: c.id,
      name: c.name,
      description: c.description,
      type: locationType,
      coordinates: [c.longitude!, c.latitude!] as [number, number],
      location: c.location || '',
      link: c.joinLink,
      logo: c.logo || '',
      // MOCK-UP ONLY
      groupType: groupTypeLabel(c),
    }
  })
}

type MapPin = ReturnType<typeof toMapPins>[number]

function toFeatureCollection(pins: MapPin[]) {
  return {
    type: 'FeatureCollection' as const,
    features: pins.map((pin, index) => ({
      type: 'Feature' as const,
      id: index,
      properties: {
        id: index,
        // Distinct name on purpose — `id` above is the feature index
        // that the hover/tap state machine keys on; `recordId` is the
        // Airtable record id that analytics reports.
        recordId: pin.id,
        name: pin.name,
        description: pin.description,
        type: pin.type,
        link: pin.link,
        location: pin.location,
        logo: pin.logo,
        groupType: pin.groupType,
        hover: false,
      },
      geometry: {
        type: 'Point' as const,
        coordinates: pin.coordinates,
      },
    })),
  }
}

export default function CommunitiesMap({
  communities: allCommunities,
}: CommunitiesMapProps) {
  // MOCK-UP ONLY: the pins follow the Group type filter. The counts are the
  // groups with a pin, so each number matches what ticking it shows.
  const showGroupTypes = useMemo(
    () => hasMockChapters(allCommunities),
    [allCommunities]
  )
  const shownGroupTypes = useShownGroupTypes()
  const communities = useMemo(
    () => allCommunities.filter(c => shownGroupTypes.includes(groupTypeOf(c))),
    [allCommunities, shownGroupTypes]
  )
  const groupTypeCounts = useMemo(
    () =>
      optionCounts(
        allCommunities.filter(hasPin),
        GROUP_TYPES,
        (c, type) => groupTypeOf(c) === type
      ),
    [allCommunities]
  )

  const mapContainerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<any>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const tooltipRef = useRef<HTMLDivElement>(null)
  // MOCK-UP ONLY
  const filterBoxRef = useRef<HTMLDivElement>(null)
  // The tooltip is built as an HTML string, so its icon is drawn once, hidden,
  // and copied in. The team icon on the cards has no 12px version, so this is
  // the closest one that does.
  const groupTypeIconRef = useRef<HTMLSpanElement>(null)
  const cleanupRef = useRef<(() => void) | null>(null)
  // Keeps preloaded logo images alive after their bytes + decoded bitmaps are
  // ready. Without these refs the browser may garbage-collect the decoded
  // bitmap and the first tooltip hover still pays the decode cost.
  const preloadedLogosRef = useRef<HTMLImageElement[]>([])
  // The newest list from the server. The map is built once, so a page refresh
  // (preview mode's auto-refresh after an Airtable edit) reaches the pins only
  // through updatePinsRef, which the map sets once its pins are on.
  const communitiesRef = useRef(communities)
  const updatePinsRef = useRef<((next: Community[]) => void) | null>(null)
  const [scriptLoaded, setScriptLoaded] = useState(false)
  const [pinsLoaded, setPinsLoaded] = useState(false)
  // True when Mapbox couldn't start in this browser (no WebGL).
  const [mapFailed, setMapFailed] = useState(false)

  // MOCK-UP ONLY: where the map starts, and goes back to. With the Group type
  // box open, it zooms out just enough to fit every group in the space beside
  // the box: at the usual zoom the box would hide Seattle and Vancouver on a
  // laptop, and most of North America in a smaller window. On mobile the box is
  // hidden and measures 0, so the map starts where it always has.
  function startView(map: any) {
    const box = filterBoxRef.current
    const boxRight = box ? box.offsetLeft + box.offsetWidth : 0
    if (boxRight === 0)
      return {
        center: INITIAL_CENTER,
        zoom: INITIAL_ZOOM,
        padding: { top: 0, right: 0, bottom: 0, left: 0 },
      }
    // The top leaves room for the title.
    const padding = { top: 88, right: 24, bottom: 24, left: boxRight + 24 }
    return {
      ...map.cameraForBounds(ALL_GROUPS, { padding, maxZoom: INITIAL_ZOOM }),
      // The camera's center is the middle of the groups; this puts that middle
      // in the space that is left, not in the middle of the window.
      padding,
    }
  }

  function initMap() {
    if (
      !mapContainerRef.current ||
      !titleRef.current ||
      !tooltipRef.current ||
      !window.mapboxgl
    )
      return
    if (mapRef.current) return

    const mapboxgl = window.mapboxgl
    const mapContainer = mapContainerRef.current
    const mapTitle = titleRef.current
    const tooltip = tooltipRef.current

    mapboxgl.accessToken =
      'pk.eyJ1IjoiYWxpZ25tZW50ZWNvc3lzdGVtZGV2ZWxvcG1lbnQiLCJhIjoiY201YnNnbnpzNTEyNTJtcHYzMWVhand6OSJ9._HknM4VVUlEU6mbv8NagGw'

    let map: any
    try {
      map = new mapboxgl.Map({
        container: mapContainer,
        style:
          'mapbox://styles/alignmentecosystemdevelopment/cmh1t3h6u00e401st9gu75gvq',
        center: INITIAL_CENTER,
        zoom: INITIAL_ZOOM,
        logoPosition: 'bottom-right',
      })
    } catch (error) {
      // Mapbox throws here when the browser gives it no WebGL (switched off,
      // or the graphics card is blocked). Uncaught, that error replaced the
      // whole page with Next's "This page couldn't load" screen: a Brave
      // user saw it on 7 December 2026. Only the map needs WebGL, so the map
      // says so in its place and the cards below still work.
      console.warn(
        '[communities map] Mapbox could not start, so the page shows the cards without the map',
        error
      )
      trackEvent('map_unavailable', { page: 'Communities' })
      setMapFailed(true)
      return
    }
    mapRef.current = map

    // MOCK-UP ONLY
    map.jumpTo(startView(map))

    // Read live so behavior adapts when the viewport is resized (e.g.
    // dev tools mobile mode toggled after load).
    const isMobile = () => window.innerWidth < 768

    // Mapbox doesn't auto-resize when its container changes size (e.g. via
    // CSS media queries). Watch the container and tell Mapbox to recalculate.
    const resizeObserver = new ResizeObserver(() => map.resize())
    resizeObserver.observe(mapContainer)

    // Start loading the pin image immediately, in parallel with the map
    // style. Wrapping it in a promise lets us await it alongside the map's
    // `style.load` event without nesting callbacks (the nested version
    // caused a race where the image resolved after the map event fired and
    // the listener attached too late — leaving the map pin-less on an
    // uncached first visit).
    const pinImagePromise = new Promise<HTMLImageElement | null>(resolve => {
      // No `crossOrigin` set — /images/pin.svg is same-origin, and
      // setting it would cause the browser to issue a second fetch that
      // doesn't match the `<link rel="preload">` hint.
      const customPin = new window.Image()
      customPin.onload = () => resolve(customPin)
      // null = fall back to a plain canvas-drawn pin in rasterizePin.
      customPin.onerror = () => resolve(null)
      customPin.src = '/images/pin.svg'
    })

    // Use `style.load` instead of `load`. Mapbox's `load` event waits for
    // the first complete tile render before firing, which introduces a
    // visible gap where the basemap is painted but the pins aren't added
    // yet. `style.load` fires as soon as the style JSON is parsed — well
    // before any tiles come back — so we can register the source and
    // layer early enough that pins render in the *same frame* as the
    // first tiles, not a second or two after.
    const styleLoadPromise = new Promise<void>(resolve => {
      if (map.isStyleLoaded()) {
        resolve()
      } else {
        map.once('style.load', () => resolve())
      }
    })
    // Recolored on its own, not in the chain the pins wait on: a failure here
    // is logged as an error and leaves Studio's colors, but the pins still load.
    styleLoadPromise.then(() => applySiteLook(map))
    styleLoadPromise.then(() => keepNamesOffTitle(map, mapTitle))

    Promise.all([pinImagePromise, styleLoadPromise]).then(([pinImage]) => {
      // Mapbox rasterizes an added image once and then scales that bitmap on
      // the GPU, which is what made the pins blurry — one 128px raster was
      // being resized for every pin size and screen density. Instead,
      // re-render the SVG at each displayed size × devicePixelRatio and
      // register the results as separate images, so pins map 1:1 onto
      // physical pixels.
      const dpr = window.devicePixelRatio || 1
      // 128×140 is pin.svg's intrinsic size; the widths reproduce the old
      // look (icon-size 0.25 / 0.35 / 0.45 of the 128px raster).
      const PIN_ASPECT = 140 / 128
      // The pin's tip sits at y=104 of the SVG's 128×140 canvas (the rest
      // is shadow padding). The raster is padded with extra transparent
      // space at the bottom so the tip lands exactly at the canvas's
      // vertical center — that lets the layer's `icon-anchor: center`
      // place the tip on the location for every pin size and hover
      // variant, with no per-size offset expressions.
      const PIN_TIP_Y = 104 / 128
      const CANVAS_ASPECT = 2 * PIN_TIP_Y
      const pinWidths: Record<string, number> = {
        city: 32,
        country: 44.8,
        continent: 57.6,
      }

      function rasterizePin(cssWidth: number) {
        const canvas = document.createElement('canvas')
        canvas.width = Math.round(cssWidth * dpr)
        canvas.height = Math.round(cssWidth * CANVAS_ASPECT * dpr)
        const pinHeight = Math.round(cssWidth * PIN_ASPECT * dpr)
        const ctx = canvas.getContext('2d')!
        if (pinImage) {
          // Drawing an SVG <img> scaled makes the browser re-render the
          // vector at the destination resolution — not resize a bitmap.
          ctx.drawImage(pinImage, 0, 0, canvas.width, pinHeight)
        } else {
          // Fallback if pin.svg failed to load: a simple filled circle
          // resting its bottom edge on the tip point (the canvas center).
          const radius = canvas.width / 2 - 2 * dpr
          ctx.beginPath()
          ctx.arc(
            canvas.width / 2,
            canvas.height / 2 - radius,
            radius,
            0,
            Math.PI * 2
          )
          // The palette's colors, read from globals.css, not hard-coded.
          const palette = getComputedStyle(document.documentElement)
          ctx.fillStyle = palette.getPropertyValue('--teal-400').trim()
          ctx.fill()
          ctx.lineWidth = dpr
          ctx.strokeStyle = palette.getPropertyValue('--white').trim()
          ctx.stroke()
        }
        return ctx.getImageData(0, 0, canvas.width, canvas.height)
      }

      for (const [type, width] of Object.entries(pinWidths)) {
        if (!map.hasImage(`pin-${type}`)) {
          map.addImage(`pin-${type}`, rasterizePin(width), { pixelRatio: dpr })
          // Hovered pins get their own full-resolution raster too, instead
          // of GPU-upscaling the base image by 1.2.
          map.addImage(`pin-${type}-hover`, rasterizePin(width * 1.2), {
            pixelRatio: dpr,
          })
        }
      }

      // Mapbox treats a pin's whole raster as the pin, so the transparent
      // padding under the tip (as tall as the pin itself) used to pick up
      // the cursor before it reached the pin. Hover and taps therefore
      // listen on an invisible copy of each pin that ends at the tip: the
      // pin's full width, from the top of its raster down to the tip.
      function pinHitArea(cssWidth: number) {
        const width = Math.round(cssWidth * dpr)
        const height = Math.round(cssWidth * PIN_TIP_Y * dpr)
        return { width, height, data: new Uint8Array(width * height * 4) }
      }

      for (const [type, width] of Object.entries(pinWidths)) {
        if (!map.hasImage(`pin-hit-${type}`)) {
          map.addImage(`pin-hit-${type}`, pinHitArea(width), {
            pixelRatio: dpr,
          })
          map.addImage(`pin-hit-${type}-hover`, pinHitArea(width * 1.2), {
            pixelRatio: dpr,
          })
        }
      }

      let hoveredPinId: number | null = null
      let tappedPinId: number | null = null

      // Pending hover-analytics dwell. A desktop hover only counts once the
      // cursor has rested on a pin for 500 ms — the timer restarts when the
      // cursor enters a new pin and is canceled whenever it leaves the pins
      // (mouseleave or the empty-features branch below), so drive-by mouse
      // passes across the map don't record.
      let hoverTimer: ReturnType<typeof setTimeout> | null = null

      function cancelHoverTimer() {
        if (hoverTimer !== null) {
          clearTimeout(hoverTimer)
          hoverTimer = null
        }
      }

      // Read from the ref, not the render that started the map: a refresh
      // may have brought a newer list while the style was loading.
      let pins = toMapPins(communitiesRef.current)
      // What the pins show, to tell a refresh with real changes from one
      // with the same data (preview mode also refreshes on window focus).
      let pinsKey = JSON.stringify(pins)
      // `let`: replaced whole when the list changes. The handlers below
      // read it by name, so they always see the current one.
      let geojsonData = toFeatureCollection(pins)

      // Pins close together merge into one numbered bubble that splits up
      // as the visitor zooms in (Melissa's feature matrix, 22 Nov 2026):
      // Europe and North America were a heap of overlapping pins.
      map.addSource('communities', {
        type: 'geojson',
        data: geojsonData,
        cluster: true,
        clusterRadius: 40,
      })

      // A bubble is drawn like the pin: the pin's teal gradient (--teal-400
      // fading to --teal-500, the design system's alt gradient surface) in a
      // white ring like the pin's white frame. Rasterized per size at the
      // screen's pixel density, as the pins are, so it stays sharp.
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
        id: 'community-clusters',
        type: 'symbol',
        source: 'communities',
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

      map.addLayer({
        id: 'community-pins',
        type: 'symbol',
        source: 'communities',
        filter: ['!', ['has', 'point_count']],
        layout: {
          'icon-image': [
            'concat',
            'pin-',
            ['get', 'type'],
            ['case', ['boolean', ['get', 'hover'], false], '-hover', ''],
          ],
          // The raster is bottom-padded so its center IS the pin's tip —
          // see rasterizePin. Anchoring at center pins the tip to the
          // location.
          'icon-anchor': 'center',
          'icon-allow-overlap': true,
        },
      })

      // The invisible hover and tap areas (see pinHitArea), sized to follow
      // each pin, hovered or not. Its bottom edge is the tip, so it anchors
      // at the bottom. It never hides the basemap's place names.
      map.addLayer({
        id: PIN_HIT_LAYER,
        type: 'symbol',
        source: 'communities',
        filter: ['!', ['has', 'point_count']],
        layout: {
          'icon-image': [
            'concat',
            'pin-hit-',
            ['get', 'type'],
            ['case', ['boolean', ['get', 'hover'], false], '-hover', ''],
          ],
          'icon-anchor': 'bottom',
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
        },
      })

      // Warm the browser cache for every tooltip logo so the first hover
      // doesn't show an empty image slot. Runs during idle time so it
      // doesn't compete with the page render. We also call `.decode()` on
      // each image and hold the reference — that forces the browser to
      // decode the bitmap during preload (instead of on first hover) and
      // prevents GC from evicting it. Logos already warmed are skipped, so
      // a refreshed list only fetches the new ones.
      const preloadedLogoUrls = new Set<string>()
      function preloadLogos() {
        const run = () => {
          pins.forEach(pin => {
            if (!pin.logo || preloadedLogoUrls.has(pin.logo)) return
            preloadedLogoUrls.add(pin.logo)
            const img = new window.Image()
            img.decoding = 'async'
            img.src = pin.logo
            img.decode().catch(() => {})
            preloadedLogosRef.current.push(img)
          })
        }
        if ('requestIdleCallback' in window) {
          ;(window as any).requestIdleCallback(run, { timeout: 2000 })
        } else {
          setTimeout(run, 200)
        }
      }

      // `idle` fires after tiles + pins have actually painted — much more
      // accurate than hiding the loader when the layer is merely registered.
      map.once('idle', () => {
        setPinsLoaded(true)
        preloadLogos()
      })

      // Escapes text for both attribute values and element content.
      function escapeAttr(value: string) {
        return value
          .replace(/&/g, '&amp;')
          .replace(/"/g, '&quot;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
      }

      function buildTooltipHTML(props: any) {
        const name = props?.name ?? ''
        const description = props?.description ?? ''
        const location = props?.location
        const logo = props?.logo
        const headerImage = logo
          ? `<div class="tooltip-img"><img src="${escapeAttr(logo)}" alt="${escapeAttr(name)} logo" class="tooltip-image" fetchpriority="high" decoding="sync" onerror="this.style.display='none'" /></div>`
          : ''
        const locationLine = location
          ? `<span class="location-text"><svg class="location-icon" width="12" height="12" viewBox="0 0 12 12" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="M6 1C7 1 7.96 1.43 8.66 2.19C9.36 2.95 9.75 3.98 9.75 5.04C9.75 6.96 8.69 8.66 7.85 9.72C7.36 10.33 6.82 10.89 6.25 11.4C6.11 11.53 5.89 11.53 5.75 11.4C5.18 10.89 4.64 10.33 4.15 9.72C3.31 8.66 2.25 6.96 2.25 5.04C2.25 3.98 2.64 2.95 3.34 2.19C4.04 1.43 5 1 6 1Z" stroke="currentColor" stroke-linejoin="round"/><circle cx="6" cy="4.9" r="1.9" stroke="currentColor" stroke-linejoin="round"/></svg>${escapeAttr(location)}</span>`
          : ''
        // MOCK-UP ONLY: what kind of group it is, under the place.
        const groupTypeLine = showGroupTypes
          ? `<span class="location-text">${groupTypeIconRef.current?.innerHTML ?? ''}${escapeAttr(props?.groupType ?? '')}</span>`
          : ''
        return `<div class="tooltip-header">${headerImage}<div class="tooltip-title-block"><strong class="paragraph-small-bold">${escapeAttr(name)}</strong>${locationLine}${groupTypeLine}</div></div>${escapeAttr(description)}`
      }

      function updateTooltipPosition(
        e: any,
        tt: HTMLDivElement,
        container: HTMLDivElement
      ) {
        positionTooltip(
          e.originalEvent.clientX,
          e.originalEvent.clientY,
          tt,
          container,
          isMobile() ? { minLeftMargin: 20 } : {}
        )
      }

      function setData(data: any) {
        map.getSource('communities').setData(data)
      }

      function resetHover() {
        geojsonData.features.forEach((f: any) => (f.properties.hover = false))
        setData(geojsonData)
      }

      // Desktop hover
      map.on('mousemove', PIN_HIT_LAYER, (e: any) => {
        if (isMobile() || !e.features || e.features.length === 0) {
          if (!isMobile() && hoveredPinId !== null) {
            map.getCanvas().style.cursor = ''
            resetHover()
            hoveredPinId = null
            tooltip.style.display = 'none'
            // Cursor slid off the pins — an unfinished dwell doesn't count.
            cancelHoverTimer()
          }
          return
        }
        map.getCanvas().style.cursor = 'pointer'
        const feature = e.features[0]
        const currentFeatureId = feature.id as number
        if (hoveredPinId !== currentFeatureId) {
          geojsonData.features.forEach((f: any) => {
            f.properties.hover = f.id === currentFeatureId
          })
          setData(geojsonData)
          hoveredPinId = currentFeatureId
          tooltip.innerHTML = buildTooltipHTML(feature.properties)
          tooltip.style.display = 'block'
          // Restart the hover dwell — entering a new pin (including moving
          // straight from one pin onto another) resets the 500 ms clock.
          cancelHoverTimer()
          const props = feature.properties
          hoverTimer = setTimeout(() => {
            hoverTimer = null
            trackListingHover(
              'Communities',
              props?.name ?? '',
              props?.link || undefined,
              props?.recordId || undefined
            )
          }, 500)
        }
        updateTooltipPosition(e, tooltip, mapContainer)
      })

      map.on('mouseleave', PIN_HIT_LAYER, () => {
        // Leaving before the dwell elapses means it wasn't a real hover.
        cancelHoverTimer()
        if (isMobile()) return
        if (hoveredPinId !== null) {
          map.getCanvas().style.cursor = ''
          resetHover()
          hoveredPinId = null
          tooltip.style.display = 'none'
        }
      })

      // Open the URL in a new tab via a synthetic anchor click. Some
      // browser/extension popup blockers stop `window.open(url, '_blank')`
      // from a Mapbox click handler because they treat it as a popup
      // rather than a link click. Programmatically clicking a real <a>
      // bypasses that — it's what `target="_blank"` links already do.
      function openInNewTab(url: string) {
        // Only web links: a listing's link comes from Airtable, and anything
        // else (javascript:, data:) must never run from a pin click.
        if (!/^https?:\/\//i.test(url)) return
        const a = document.createElement('a')
        a.href = url
        a.target = '_blank'
        a.rel = 'noopener noreferrer'
        document.body.appendChild(a)
        a.click()
        document.body.removeChild(a)
      }

      // Click handler — desktop opens the listing directly. Mobile shows
      // the tooltip first so users can preview the info; tapping the
      // tooltip then opens the listing (handled below).
      map.on('click', PIN_HIT_LAYER, (e: any) => {
        if (!e.features || e.features.length === 0) return
        const feature = e.features[0]

        if (!isMobile()) {
          const link = feature.properties?.link
          if (link && link !== '#') {
            trackListingClick(
              'Communities',
              feature.properties?.name,
              link,
              feature.properties?.recordId || undefined,
              undefined,
              'map'
            )
            openInNewTab(withUtm(link, 'Communities'))
          }
          return
        }

        const currentFeatureId = feature.id as number
        if (tappedPinId !== currentFeatureId) {
          geojsonData.features.forEach((f: any) => {
            f.properties.hover = f.id === currentFeatureId
          })
          setData(geojsonData)
          tappedPinId = currentFeatureId

          tooltip.innerHTML = buildTooltipHTML(feature.properties)

          const link = feature.properties?.link
          tooltip.setAttribute('data-link-url', link || '')
          tooltip.setAttribute(
            'data-link-title',
            feature.properties?.name || ''
          )
          // Stash the record id too, so the tooltip-tap click below can
          // report it — that handler has no feature in scope.
          tooltip.setAttribute(
            'data-listing-id',
            feature.properties?.recordId || ''
          )
          tooltip.style.display = 'block'
          // A mobile "hover" is the first tap that opens the tooltip —
          // there's no cursor to dwell, so it counts immediately.
          trackListingHover(
            'Communities',
            feature.properties?.name ?? '',
            link || undefined,
            feature.properties?.recordId || undefined
          )
        }
        updateTooltipPosition(e, tooltip, mapContainer)
      })

      // A bubble zooms in to where its pins split apart, on desktop and
      // mobile alike.
      map.on('click', 'community-clusters', (e: any) => {
        const feature = e.features?.[0]
        if (!feature) return
        const count = feature.properties?.point_count
        map
          .getSource('communities')
          .getClusterExpansionZoom(
            feature.properties?.cluster_id,
            (err: unknown, zoom: number) => {
              if (err) {
                console.warn('Community cluster zoom failed', err)
                return
              }
              map.easeTo({ center: feature.geometry.coordinates, zoom })
            }
          )
        trackEvent('map_cluster_click', {
          page: 'Communities',
          label: String(count ?? ''),
        })
      })
      map.on('mouseenter', 'community-clusters', () => {
        map.getCanvas().style.cursor = 'pointer'
      })
      map.on('mouseleave', 'community-clusters', () => {
        map.getCanvas().style.cursor = ''
      })

      // Tooltip tap → open listing. Registered unconditionally so it
      // still works if the viewport is resized to mobile after load.
      const handleTooltipClick = function (e: MouseEvent) {
        if ((e.target as HTMLElement).closest('#mapbox-tooltip')) {
          const lnk = tooltip.getAttribute('data-link-url')
          if (lnk && lnk !== '#') {
            tooltip.style.display = 'none'
            if (tappedPinId !== null) {
              resetHover()
              tappedPinId = null
            }
            const title = tooltip.getAttribute('data-link-title')
            if (title)
              trackListingClick(
                'Communities',
                title,
                lnk,
                // Stashed on the tooltip by the first tap.
                tooltip.getAttribute('data-listing-id') || undefined,
                undefined,
                'map'
              )
            openInNewTab(withUtm(lnk, 'Communities'))
          }
          e.stopPropagation()
        }
      }

      // Tap outside any pin/tooltip → dismiss tooltip.
      const handleDocumentClick = function (e: MouseEvent) {
        const clickedOnMapCanvas = (e.target as HTMLElement).closest(
          '.mapboxgl-canvas'
        ) as HTMLCanvasElement | null
        const clickedOnTooltip = (e.target as HTMLElement).closest(
          '#mapbox-tooltip'
        )
        let clickedOnPin = false
        if (clickedOnMapCanvas && map.queryRenderedFeatures) {
          try {
            // queryRenderedFeatures expects canvas-relative coordinates,
            // not viewport coordinates. Without this offset the lookup
            // misses the pin when the map sits below any header.
            const canvasRect = clickedOnMapCanvas.getBoundingClientRect()
            const features = map.queryRenderedFeatures(
              [e.clientX - canvasRect.left, e.clientY - canvasRect.top],
              { layers: [PIN_HIT_LAYER] }
            )
            clickedOnPin = features.length > 0
          } catch {
            /* Ignore - map may be in invalid state */
          }
        }
        if (!clickedOnTooltip && !clickedOnPin) {
          if (tooltip.style.display !== 'none') {
            tooltip.style.display = 'none'
            if (tappedPinId !== null) {
              resetHover()
              tappedPinId = null
            }
          }
        }
      }

      // ESC resets the view, same as the reset button. Skip while typing in
      // a form field — ESC there shouldn't yank the map.
      const handleEscKey = function (e: KeyboardEvent) {
        if (e.key !== 'Escape') return
        const target = e.target as HTMLElement | null
        if (
          target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.isContentEditable)
        )
          return
        handleResetView()
      }

      tooltip.addEventListener('click', handleTooltipClick)
      document.addEventListener('click', handleDocumentClick)
      document.addEventListener('keydown', handleEscKey)

      // A newer list from the server (preview mode's auto-refresh after an
      // Airtable edit): swap the pins in place, keeping the zoom and position.
      updatePinsRef.current = (next: Community[]) => {
        const nextPins = toMapPins(next)
        const nextKey = JSON.stringify(nextPins)
        if (nextKey === pinsKey) return
        pins = nextPins
        pinsKey = nextKey
        geojsonData = toFeatureCollection(pins)
        // Pin numbers follow the list order, so an open tooltip may now
        // belong to a different pin, or to one that's gone. Close it.
        cancelHoverTimer()
        hoveredPinId = null
        tappedPinId = null
        tooltip.style.display = 'none'
        map.getCanvas().style.cursor = ''
        setData(geojsonData)
        preloadLogos()
      }

      // Store cleanup function for useEffect teardown
      cleanupRef.current = () => {
        updatePinsRef.current = null
        // A pending hover dwell must not fire after unmount.
        cancelHoverTimer()
        tooltip.removeEventListener('click', handleTooltipClick)
        document.removeEventListener('click', handleDocumentClick)
        document.removeEventListener('keydown', handleEscKey)
        resizeObserver.disconnect()
      }
    })
  }

  // A refreshed page passes a new list; hand it to the map if it's up.
  useEffect(() => {
    communitiesRef.current = communities
    updatePinsRef.current?.(communities)
  }, [communities])

  useEffect(() => {
    // If the script was already loaded (e.g. cached from a previous visit),
    // mark it as ready so the init effect below fires.
    if (window.mapboxgl) {
      setScriptLoaded(true)
    }
  }, [])

  useEffect(() => {
    if (!scriptLoaded) return
    initMap()
    return () => {
      // Clean up event listeners
      if (cleanupRef.current) {
        cleanupRef.current()
        cleanupRef.current = null
      }
      // Clean up map instance
      if (mapRef.current) {
        mapRef.current.remove()
        mapRef.current = null
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scriptLoaded])

  function handleScriptLoad() {
    setScriptLoaded(true)
  }

  function handleZoomIn() {
    mapRef.current?.zoomIn()
  }

  function handleZoomOut() {
    mapRef.current?.zoomOut()
  }

  function handleResetView() {
    if (!mapRef.current) return
    mapRef.current.flyTo({
      ...startView(mapRef.current),
      bearing: 0,
      pitch: 0,
      duration: 500,
      essential: true,
    })
  }

  function handleViewOnline() {
    trackCardsButtonClick('Communities', 'View online communities')
    // The button promises the online ones, so the list below switches back
    // to its Online tab if it's on Local (CommunitiesClient listens).
    window.dispatchEvent(new Event(SHOW_ONLINE_EVENT))
    if (mapContainerRef.current) {
      const mapRect = mapContainerRef.current.getBoundingClientRect()
      window.scrollTo({
        top: window.scrollY + mapRect.bottom,
        behavior: 'smooth',
      })
    }
  }

  return (
    <>
      {/*
       * Preconnect + preload hints so the browser starts fetching the Mapbox
       * script, stylesheet, and pin image as soon as the HTML arrives —
       * instead of waiting for React hydration + `Script strategy=afterInteractive`.
       * Together these shave ~500–1000ms off the time-to-pins on first load.
       */}
      <link rel="preconnect" href="https://api.mapbox.com" />
      <link rel="dns-prefetch" href="https://events.mapbox.com" />
      <link
        rel="preload"
        as="script"
        href={MAPBOX_GL_JS_URL}
        fetchPriority="high"
      />
      <link rel="preload" as="style" href={MAPBOX_GL_CSS_URL} />
      <link
        rel="preload"
        as="image"
        href="/images/pin.svg"
        type="image/svg+xml"
      />
      <link href={MAPBOX_GL_CSS_URL} rel="stylesheet" />
      <Script
        src={MAPBOX_GL_JS_URL}
        strategy="afterInteractive"
        onLoad={handleScriptLoad}
      />
      <div ref={mapContainerRef} className={styles.mapContainer}>
        {!pinsLoaded && (
          <div
            className={`${styles.mapLoading} border-plus-fill`}
            aria-live="polite"
          >
            {mapFailed ? (
              <p className="paragraph-small">
                The map needs WebGL, which isn’t available in this browser.
                Every community is listed below.
              </p>
            ) : (
              <>
                <div className={styles.mapSpinner} aria-hidden="true" />
                <p className="paragraph-small">Loading map…</p>
              </>
            )}
          </div>
        )}
        <Button
          onClick={handleViewOnline}
          className={styles.mapButton}
          icon="/images/icons/arrow-down.svg"
        >
          View online communities
        </Button>
        {!mapFailed && (
          <MapControls
            className={styles.mapControls}
            onZoomIn={handleZoomIn}
            onZoomOut={handleZoomOut}
            onReset={handleResetView}
          />
        )}
      </div>
      <h2 ref={titleRef} className={`${styles.mapTitleOverlay} shadow-text`}>
        Local AI safety communities
      </h2>
      {/* MOCK-UP ONLY: both sit beside the map, not in it, where Mapbox's own
          font would show and the map would cut the pill's open list off on a
          short screen. The box is desktop only: on mobile it would cover the
          title and much of the map, so the pill takes its place. */}
      {showGroupTypes && !mapFailed && (
        <>
          <div
            ref={filterBoxRef}
            className={`${styles.mapFilterBox} hide-mobile`}
          >
            <FilterDropdown
              title="Group type"
              options={GROUP_TYPES}
              dividerBefore={FIRST_CHAPTER_TYPE}
              selected={shownGroupTypes}
              counts={groupTypeCounts}
              onToggle={toggleShownGroupType}
              alwaysOpen
            />
          </div>
          <div className={styles.mapFilterPill}>
            <FilterDropdown
              trackingPage="Communities"
              title="Group type"
              icon="/images/icons/team.svg"
              options={GROUP_TYPES}
              dividerBefore={FIRST_CHAPTER_TYPE}
              selected={pillGroupTypes(shownGroupTypes)}
              counts={groupTypeCounts}
              onToggle={togglePillGroupType}
            />
          </div>
        </>
      )}
      {showGroupTypes && (
        <span ref={groupTypeIconRef} className="hidden">
          <Icon src="/images/icons/person-small.svg" size={12} />
        </span>
      )}
      <div
        ref={tooltipRef}
        id="mapbox-tooltip"
        className="paragraph-xs border-plus-fill"
        style={{ display: 'none', position: 'fixed' }}
      />
    </>
  )
}
