'use client'

/*
  Where a community is on the map: a small copy of the /communities map under
  the listing, with its pin on it, in place of the Latitude and Longitude
  fields (Bryce, 2 Jan 2027: "Let's show where it is on the map instead of the
  latitude longitude thing, a bit like we do for map listings").

  The map is the site's own, in its colors (communities-map-look.ts). The
  listing's pin is full size and drags; the other communities the site has a
  pin for are small and faint, each named on hover. One with no place yet is
  put there by a click, or at its Location.

  As on the Field map's strip (MapSpot.tsx), a pin moved on an item that waits
  for a decision is two ordinary edits (Latitude and Longitude), written when
  it is published or applied. On a listing with nothing waiting on it, each
  move is saved as the pin is dropped, with an Undo.

  The map stays open from one community to the next rather than being built
  again for each, so what belongs to one item (its Undo, the opening view)
  goes by `item`.
*/

import { useEffect, useEffectEvent, useRef, useState } from 'react'
import Script from 'next/script'
import MapControls from '@/components/MapControls'
import {
  MAPBOX_GL_CSS_URL,
  MAPBOX_GL_JS_URL,
  MAPBOX_STYLE,
  MAPBOX_TOKEN,
} from '@/lib/communities-map'
import { applySiteLook } from '@/lib/communities-map-look'
import { listed } from '@/lib/admin/queue-fable'
import {
  freePlace,
  noPinBecause,
  openingZoom,
  pinsUnder,
  samePlace,
  tidyPlace,
  type MapPin,
  type Place,
} from '@/lib/admin/queue-pin'
import styles from './queue.module.css'
import strip from './MapSpot.module.css'
import own from './PinSpot.module.css'

const API = '/api/admin/queue'

// ─── The other communities, read once and shared between items ─────────────

/** How long a read of them is reused while stepping through items. */
const FRESH_MS = 2 * 60 * 1000
let pinsRead: { at: number; pins: Promise<MapPin[]> } | null = null

/** A decision on a community has landed: its pin may be on the map now, or
 *  off it, so they are read again when next needed. */
export function forgetPins() {
  pinsRead = null
}

async function ask<T>(query: string): Promise<T> {
  const res = await fetch(`${API}?${query}`, { cache: 'no-store' })
  const data = (await res.json().catch(() => ({}))) as T & { error?: string }
  if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`)
  return data
}

function readPins(): Promise<MapPin[]> {
  if (pinsRead && Date.now() - pinsRead.at < FRESH_MS) return pinsRead.pins
  const pins = ask<{ pins: MapPin[] }>('pins=1').then(d => d.pins)
  const read = { at: Date.now(), pins }
  pinsRead = read
  // A failed read is not kept: the next item tries again.
  pins.catch(() => {
    if (pinsRead === read) pinsRead = null
  })
  return pins
}

// ─── Pins ──────────────────────────────────────────────────────────────────

const PIN = '/images/pin.svg'
/** pin.svg's own size, and how far down it the tip is: the rest is shadow. */
const PIN_W = 128
const PIN_H = 140
const PIN_TIP = 104
const OTHERS = 'other-communities'
const OTHERS_W = 26

/** The pin as an element that Mapbox keeps in place, its tip on the spot. */
function pinElement(width: number, className: string, label: string) {
  const el = document.createElement('img')
  el.src = PIN
  el.alt = label
  el.width = width
  el.height = (width * PIN_H) / PIN_W
  el.draggable = false
  el.className = className
  return {
    element: el,
    anchor: 'bottom' as const,
    offset: [0, (width * (PIN_H - PIN_TIP)) / PIN_W] as [number, number],
  }
}

/** pin.svg drawn once at the size the other communities have, ending at its
 *  tip so that the layer can stand it on the spot. */
async function smallPin(): Promise<ImageData> {
  const img = new Image()
  img.src = PIN
  await img.decode()
  const scale = (OTHERS_W * window.devicePixelRatio) / PIN_W
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(PIN_W * scale)
  canvas.height = Math.round(PIN_TIP * scale)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('no 2d canvas')
  ctx.drawImage(img, 0, 0, PIN_W * scale, PIN_H * scale)
  return ctx.getImageData(0, 0, canvas.width, canvas.height)
}

const pointsOf = (pins: readonly MapPin[]) => ({
  type: 'FeatureCollection' as const,
  features: pins.map(p => ({
    type: 'Feature' as const,
    properties: { name: p.name },
    geometry: { type: 'Point' as const, coordinates: [p.lng, p.lat] },
  })),
})

const message = (e: unknown) => (e instanceof Error ? e.message : String(e))

// ─── The map under a listing ───────────────────────────────────────────────

/** One move saved here, for Undo. */
interface Saved {
  item: string
  from: Place | null
  to: Place | null
  undone: boolean
}

export default function PinSpot({
  item,
  record,
  name,
  location,
  locationWas,
  activityLevel,
  at,
  stored,
  was = null,
  edited,
  proposed = false,
  canEdit,
  marks,
  focusTick = 0,
  onSave = null,
  onMove,
  onReset,
  onPropose,
  onHide,
}: {
  /** The Queue item the map is for (its listing's record, where there is
   *  none). */
  item: string
  /** The Communities record. */
  record: string
  name: string
  /** Its Location and Activity level, as they would go out. */
  location: string
  /** The Location its pin was placed for, where that is known: another one
   *  now means the pin may have to follow. */
  locationWas?: string
  activityLevel: string
  /** Its place with the edits in; null = none yet. */
  at: Place | null
  /** The place the listing itself holds in Airtable, as last read: `at`
   *  without what waits or is still being saved. Undefined until read. */
  stored: Place | null | undefined
  /** On a change: where the listing is now, when that is somewhere else. */
  was?: Place | null
  /** `at` is an edit made on this page (or, with `onSave`, one that could
   *  not be saved). */
  edited: boolean
  /** `at` is the change's own proposal. */
  proposed?: boolean
  canEdit: boolean
  /** "by Fable", "flagged": beside the title, as on a field. */
  marks?: React.ReactNode
  /** Bumped when Publish is pressed with no place, or when the map is asked
   *  for: it shows itself. */
  focusTick?: number
  /** Set on a listing with nothing waiting on it: writes its place at once
   *  (null = off the map). Resolves to why it was not saved, or null; the
   *  page says it too. */
  onSave?: ((to: Place | null) => Promise<string | null>) | null
  /** Its place as an edit, where it waits for a decision. */
  onMove?: (to: Place) => void
  /** Drops the edited place. */
  onReset?: () => void
  /** On a change that proposes a place: leaves it out, or takes it back in. */
  onPropose?: { words: string; go: () => void } | null
  /** Puts the map away: only where it was asked for. */
  onHide?: (() => void) | null
}) {
  const frameRef = useRef<HTMLDivElement>(null)
  const sectionRef = useRef<HTMLElement>(null)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const mapRef = useRef<any>(null)
  const [scriptLoaded, setScriptLoaded] = useState(false)
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState<string | null>(null)
  const [pins, setPins] = useState<MapPin[]>([])
  const [pinsFailed, setPinsFailed] = useState<string | null>(null)
  const [hovered, setHovered] = useState<{
    name: string
    x: number
    y: number
  } | null>(null)
  /** The item whose move is on its way to Airtable. */
  const [saving, setSaving] = useState<string | null>(null)
  const [saved, setSaved] = useState<Saved | null>(null)
  /** A Location being looked up, or one that was not found. */
  const [lookup, setLookup] = useState<{
    item: string
    location: string
    failed: string | null
  } | null>(null)
  // The Location when this item was opened, for a listing whose fields save
  // as they are typed: nothing else says it was changed. What is shown before
  // the listing itself has been read may be older, so it does not count.
  const read = stored !== undefined
  const [opened, setOpened] = useState({ item, location, read })
  if (
    opened.item !== item ||
    (!opened.read && (read || opened.location !== location))
  ) {
    setOpened({ item, location, read })
  }

  const others = pins.filter(p => p.id !== record)
  const busy = saving === item
  const movable = canEdit && !busy
  const savedHere = saved?.item === item ? saved : null
  const undoable =
    savedHere &&
    !savedHere.undone &&
    !busy &&
    !edited &&
    stored !== undefined &&
    samePlace(stored, savedHere.to)

  // ── What moves it ──

  const save = async (to: Place | null, undone = false) => {
    if (!onSave || busy) return
    const from = stored ?? null
    setSaved(null)
    setSaving(item)
    const error = await onSave(to)
    setSaving(s => (s === item ? null : s))
    if (error === null) setSaved({ item, from, to, undone })
  }
  const put = (to: Place) => {
    if (samePlace(to, at)) return
    setLookup(null)
    setOpened({ item, location, read })
    if (onSave) void save(to)
    else onMove?.(to)
  }
  // What the map's own events call, with this render's values.
  const dropped = useEffectEvent((to: Place) => put(tidyPlace(to)))
  const clicked = useEffectEvent((to: Place) => {
    if (movable && !at) put(tidyPlace(to))
  })

  // The item and the Location on screen now: an answer that comes after
  // either has changed is not for what is there.
  const asking = `${item}/${location}`
  const askingRef = useRef(asking)
  useEffect(() => {
    askingRef.current = asking
  })
  const placeAtLocation = async () => {
    setLookup({ item, location, failed: null })
    let found: Place | null = null
    let why = `${location} was not found`
    try {
      found = (
        await ask<{ at: Place | null }>(`place=${encodeURIComponent(location)}`)
      ).at
    } catch (e) {
      why = `${location} could not be looked up (${message(e)})`
    }
    if (askingRef.current !== asking) return
    if (!found) return setLookup({ item, location, failed: why })
    setLookup(null)
    const to = freePlace(found, others)
    put(to)
    mapRef.current?.easeTo({
      center: [to.lng, to.lat],
      zoom: openingZoom(location),
    })
  }

  // ── The map ──

  useEffect(() => {
    let alive = true
    readPins().then(
      p => {
        if (!alive) return
        setPins(p)
        setPinsFailed(null)
      },
      e => {
        if (alive) setPinsFailed(message(e))
      }
    )
    return () => {
      alive = false
    }
  }, [item])

  const open = (glide: boolean) => {
    const map = mapRef.current
    if (!map) return
    const view =
      at && was
        ? // Where it was and where it goes, far enough in to tell them apart.
          map.cameraForBounds(
            [
              [Math.min(at.lng, was.lng), Math.min(at.lat, was.lat)],
              [Math.max(at.lng, was.lng), Math.max(at.lat, was.lat)],
            ],
            { padding: 80, maxZoom: 9 }
          )
        : {
            center: at ? [at.lng, at.lat] : [0, 30],
            zoom: at ? openingZoom(location) : 0.8,
          }
    if (glide) map.easeTo(view)
    else map.jumpTo(view)
  }
  const openOn = useEffectEvent(open)

  useEffect(() => {
    const frame = frameRef.current
    if (!scriptLoaded || !frame) return
    const { mapboxgl } = window
    mapboxgl.accessToken = MAPBOX_TOKEN
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let map: any
    try {
      map = new mapboxgl.Map({
        container: frame,
        style: MAPBOX_STYLE,
        // The arrows and + and − are the Queue's own keys.
        keyboard: false,
        dragRotate: false,
        touchPitch: false,
        logoPosition: 'bottom-right',
      })
    } catch (e) {
      // No WebGL in this browser (CommunitiesMap.tsx has the story).
      console.warn('[queue] The map could not start:', e)
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setFailed('The map needs WebGL, which this browser does not have.')
      return
    }
    mapRef.current = map
    map.touchZoomRotate.disableRotation()
    const resized = new ResizeObserver(() => map.resize())
    resized.observe(frame)

    let styled = false
    map.on('error', ({ error }: { error?: unknown }) => {
      console.warn('[queue] The map reported an error:', error)
      if (!styled) setFailed(`The map could not be loaded (${message(error)}).`)
    })
    const small = smallPin()
    // Logged where it is awaited; here only so it never counts as unhandled.
    small.catch(() => {})
    map.once('style.load', async () => {
      styled = true
      applySiteLook(map)
      map.addSource(OTHERS, { type: 'geojson', data: pointsOf([]) })
      try {
        map.addImage(OTHERS, await small, {
          pixelRatio: window.devicePixelRatio,
        })
      } catch (e) {
        console.warn('[queue] The other communities have no pins:', e)
      }
      if (mapRef.current !== map) return
      map.addLayer({
        id: OTHERS,
        type: 'symbol',
        source: OTHERS,
        layout: {
          'icon-image': OTHERS,
          'icon-anchor': 'bottom',
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
        },
        paint: { 'icon-opacity': 0.5 },
      })
      setReady(true)
    })
    map.on(
      'mousemove',
      OTHERS,
      (e: {
        point: { x: number; y: number }
        features?: { properties: { name: string } }[]
      }) => {
        const names = new Set(e.features?.map(f => f.properties.name))
        setHovered({ name: listed([...names]), ...e.point })
      }
    )
    map.on('mouseleave', OTHERS, () => setHovered(null))
    map.on('movestart', () => setHovered(null))
    map.on('click', (e: { lngLat: Place }) => clicked(e.lngLat))

    // The page scrolls under a wheel over the map; a pinch, or the wheel with
    // Ctrl or Cmd held, zooms it, as on the Field map's strip.
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) e.stopPropagation()
    }
    frame.addEventListener('wheel', wheel, { capture: true })
    return () => {
      frame.removeEventListener('wheel', wheel, { capture: true })
      resized.disconnect()
      mapRef.current = null
      map.remove()
      setReady(false)
    }
  }, [scriptLoaded])

  // Each item opens on its own place.
  useEffect(() => {
    if (ready) openOn(false)
  }, [ready, item])

  const pointsKey = JSON.stringify(others)
  useEffect(() => {
    if (!ready) return
    mapRef.current
      ?.getSource(OTHERS)
      .setData(pointsOf(JSON.parse(pointsKey) as MapPin[]))
  }, [ready, pointsKey])

  // The listing's own pin, and on a change a faint one where it is now.
  const pinRef = useRef<{ setDraggable: (on: boolean) => void } | null>(null)
  const lat = at?.lat
  const lng = at?.lng
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map || lat === undefined || lng === undefined) return
    const marker = new window.mapboxgl.Marker(
      pinElement(60, own.pin, `${name} on the map`)
    )
      .setLngLat([lng, lat])
      .addTo(map)
    marker.on('dragend', () => dropped(marker.getLngLat()))
    pinRef.current = marker
    // Put somewhere off the edge (by a lookup, an Undo or Fable): follow it.
    if (!map.getBounds().contains([lng, lat])) openOn(true)
    return () => {
      pinRef.current = null
      marker.remove()
    }
  }, [ready, lat, lng, name])
  useEffect(() => {
    pinRef.current?.setDraggable(movable)
  }, [ready, lat, lng, name, movable])

  const wasLat = was?.lat
  const wasLng = was?.lng
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map || wasLat === undefined || wasLng === undefined) return
    const marker = new window.mapboxgl.Marker(
      pinElement(44, own.was, 'Where it is now')
    )
      .setLngLat([wasLng, wasLat])
      .addTo(map)
    return () => marker.remove()
  }, [ready, wasLat, wasLng])

  useEffect(() => {
    if (focusTick > 0) {
      sectionRef.current?.scrollIntoView({
        block: 'center',
        behavior: 'smooth',
      })
    }
  }, [focusTick])

  // ── What it says ──

  const looking = lookup?.item === item && lookup.location === location
  const moved = location !== (locationWas ?? opened.location)
  const offersLocation =
    canEdit && Boolean(location) && (!at || (moved && !edited))
  const covered = pinsUnder(at, others)
  const unseen = at && noPinBecause({ at, location, activityLevel })

  const state = failed ? (
    <span className={strip.error}>{failed}</span>
  ) : !ready ? (
    <span className={strip.muted}>Loading the map…</span>
  ) : busy ? (
    <span className={strip.muted}>Saving…</span>
  ) : !at ? (
    <span className={strip.unplaced}>
      Not on the map{canEdit && ' · click the map to place it'}
    </span>
  ) : onSave && edited ? (
    <span className={strip.error}>Not saved</span>
  ) : savedHere ? (
    <span className={strip.muted}>
      {savedHere.undone ? 'Put back' : 'Saved'}
    </span>
  ) : (
    <span className={strip.muted}>
      {was && (edited ? 'New spot' : proposed ? 'The spot it proposes' : '')}
      {was && canEdit && ' · '}
      {canEdit && (was ? 'drag the pin to move it' : 'Drag the pin to move it')}
      {canEdit && onSave && ' · saves as you drop it'}
    </span>
  )

  return (
    <section className={strip.spot} ref={sectionRef}>
      <link href={MAPBOX_GL_CSS_URL} rel="stylesheet" />
      <Script
        src={MAPBOX_GL_JS_URL}
        onReady={() => setScriptLoaded(true)}
        onError={() => setFailed('The map could not be loaded.')}
      />
      <div className={strip.line}>
        <span className={styles.label}>
          Spot on the map
          {marks}
        </span>
        <span className={strip.said} role="status">
          {state}
          {undoable && (
            <button
              type="button"
              className={strip.link}
              onClick={() => void save(savedHere.from, true)}
            >
              Undo
            </button>
          )}
          {offersLocation &&
            (looking && lookup.failed === null ? (
              <span className={strip.muted}>Looking up {location}…</span>
            ) : looking && lookup.failed ? (
              <span className={strip.error}>{lookup.failed}</span>
            ) : (
              <button
                type="button"
                className={strip.link}
                disabled={busy}
                onClick={() => void placeAtLocation()}
              >
                {at ? 'Move' : 'Place'} it {at ? 'to' : 'in'} {location}
              </button>
            ))}
        </span>
        {edited && !onSave && <em className={styles.edited}>edited</em>}
        {canEdit && edited && onReset && (
          <button type="button" className={strip.link} onClick={onReset}>
            Put it back
          </button>
        )}
        {canEdit && !edited && onPropose && (
          <button type="button" className={strip.link} onClick={onPropose.go}>
            {onPropose.words}
          </button>
        )}
        {onHide && (
          <button type="button" className={strip.link} onClick={onHide}>
            Hide the map
          </button>
        )}
      </div>
      {covered.length > 0 && (
        <div className={strip.line}>
          <span className={strip.unplaced}>
            Right on top of {listed(covered.map(c => c.name))}, so only one of
            them can be seen
          </span>
          {canEdit && (
            <button
              type="button"
              className={strip.link}
              disabled={busy}
              onClick={() => at && put(freePlace(at, others))}
            >
              Move it aside
            </button>
          )}
        </div>
      )}
      {unseen && <div className={`${strip.line} ${strip.muted}`}>{unseen}</div>}
      {pinsFailed && (
        <div className={`${strip.line} ${strip.error}`}>
          The other communities could not be read ({pinsFailed})
        </div>
      )}
      {!failed && (
        <div className={`${strip.frame} ${own.frame}`}>
          <div
            ref={frameRef}
            className={`${own.map} ${ready && movable && !at ? own.placing : ''}`}
          />
          <MapControls
            className={own.controls}
            onZoomIn={() => mapRef.current?.zoomIn()}
            onZoomOut={() => mapRef.current?.zoomOut()}
            onReset={() => open(true)}
          />
          {hovered && (
            <div
              className={own.name}
              style={{ left: hovered.x, top: hovered.y }}
            >
              {hovered.name}
            </div>
          )}
        </div>
      )}
    </section>
  )
}
