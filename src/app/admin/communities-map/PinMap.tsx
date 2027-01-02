'use client'

/*
  The map of the communities map editor: the site's own (its colors, and its
  numbers where pins are close together), with every pin to drag. Shows what
  it is given and says what was done on it; saving is CommunitiesMapEditor's.

  The pin being dragged, or selected, is lifted out of the layer the others
  are drawn in and becomes an element of its own: larger, above the rest, and
  never swallowed by a number.
*/

import {
  useEffect,
  useEffectEvent,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type Ref,
} from 'react'
import Script from 'next/script'
import MapControls from '@/components/MapControls'
import {
  MAPBOX_GL_CSS_URL,
  MAPBOX_GL_JS_URL,
  spreadApart,
} from '@/lib/communities-map'
import {
  addBubbles,
  applySiteLook,
  CLUSTER_RADIUS,
  openBubble,
} from '@/lib/communities-map-look'
import { onSite, type EditorCommunity } from '@/lib/admin/communities-map-core'
import { openingZoom, tidyPlace, type Place } from '@/lib/admin/queue-pin'
import { pinElement, pinImage, startMap } from '../pin-map'
import pinMap from '../pin-map.module.css'
import editor from '../map/map-editor.module.css'
import styles from './communities-map.module.css'

const SOURCE = 'communities'
const BUBBLES = 'community-bubbles'
const PINS = 'community-pins'
/** The site's own size, and the lifted one's. */
const PIN_WIDTH = 32
const LIFTED_WIDTH = 48
/** A press that moves less than this is a click. */
const DRAG_FROM = 4
/** Where the site's map opens. */
const WHOLE_MAP = { center: [0, 30], zoom: 1.5 }

interface Point {
  x: number
  y: number
}

/** What the map's own events carry, as far as it is used here. */
interface MapEvent {
  point: Point
  lngLat: Place
  originalEvent: MouseEvent
  features?: { properties: { id: string; name: string } }[]
  preventDefault: () => void
}

export interface PinMapControls {
  /** Flies to a place, as close as its Location calls for. */
  show: (at: Place, location: string) => void
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e))

export default function PinMap({
  ref,
  communities,
  selectedId,
  placing,
  canEdit,
  onSelect,
  onMove,
  onPlace,
}: {
  ref: Ref<PinMapControls>
  /** Those to show; the ones with no place are skipped. */
  communities: EditorCommunity[]
  selectedId: string | null
  /** The next click puts a pin there, whatever is under it. */
  placing: boolean
  canEdit: boolean
  onSelect: (id: string | null) => void
  onMove: (id: string, to: Place) => void
  onPlace: (to: Place) => void
}) {
  const frameRef = useRef<HTMLDivElement>(null)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const mapRef = useRef<any>(null)
  const [scriptLoaded, setScriptLoaded] = useState(false)
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState<string | null>(null)
  const [hovered, setHovered] = useState<({ name: string } & Point) | null>(
    null
  )
  /** The pin under way, and where it is. */
  const [dragged, setDragged] = useState<{ id: string; at: Place } | null>(null)

  const placed = useMemo(
    () => communities.flatMap(c => (c.at ? [{ ...c, at: c.at }] : [])),
    [communities]
  )
  // Where the site draws them: on their spots, but for two on the same one.
  const spots = useMemo(
    () => spreadApart(placed.map(({ id, at }) => ({ id, ...at }))),
    [placed]
  )

  const liftedId = dragged?.id ?? selectedId
  const lifted = placed.find(c => c.id === liftedId) ?? null
  const liftedAt = lifted ? (dragged?.at ?? spots.get(lifted.id)!) : null

  useImperativeHandle(ref, () => ({
    show: (at, location) =>
      mapRef.current?.easeTo({
        center: [at.lng, at.lat],
        zoom: Math.max(mapRef.current.getZoom(), openingZoom(location)),
      }),
  }))

  // ── What is done on it ──

  const clicked = useEffectEvent((e: MapEvent) => {
    // On the lifted pin itself: it is selected already.
    if ((e.originalEvent.target as Element).closest('.mapboxgl-marker')) return
    if (placing) return onPlace(tidyPlace(e.lngLat))
    const map = mapRef.current
    const [hit] = map.queryRenderedFeatures(e.point, {
      layers: [PINS, BUBBLES],
    })
    if (hit?.layer.id === BUBBLES) openBubble(map, SOURCE, hit)
    else onSelect(hit ? hit.properties.id : null)
  })

  const pressed = useEffectEvent((e: MapEvent) => {
    const id = e.features?.[0]?.properties.id
    const from = id && spots.get(id)
    if (!canEdit || placing || !from || e.originalEvent.button !== 0) return
    // The pin moves, not the map under it.
    e.preventDefault()
    const map = mapRef.current
    const tip: Point = map.project([from.lng, from.lat])
    let at: Place | null = null
    const move = ({ point }: MapEvent) => {
      const dx = point.x - e.point.x
      const dy = point.y - e.point.y
      if (!at && Math.hypot(dx, dy) < DRAG_FROM) return
      at = tidyPlace(map.unproject([tip.x + dx, tip.y + dy]))
      setDragged({ id, at })
    }
    map.on('mousemove', move)
    window.addEventListener(
      'mouseup',
      () => {
        map.off('mousemove', move)
        setDragged(null)
        if (!at) return
        onSelect(id)
        onMove(id, at)
      },
      { once: true }
    )
  })

  const dropped = useEffectEvent((to: Place) => {
    if (lifted) onMove(lifted.id, tidyPlace(to))
  })

  // ── The map ──

  useEffect(() => {
    const frame = frameRef.current
    if (!scriptLoaded || !frame) return
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let map: any
    try {
      map = startMap(frame)
    } catch (e) {
      console.warn('[communities map editor] The map could not start:', e)
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setFailed('The map needs WebGL, which this browser does not have.')
      return
    }
    mapRef.current = map
    map.jumpTo(WHOLE_MAP)
    const resized = new ResizeObserver(() => map.resize())
    resized.observe(frame)

    let styled = false
    map.on('error', ({ error }: { error?: unknown }) => {
      console.warn('[communities map editor] The map reported:', error)
      if (!styled) setFailed(`The map could not be loaded (${message(error)}).`)
    })
    const pin = pinImage(PIN_WIDTH)
    // Reported where it is awaited; here only so it never counts as unhandled.
    pin.catch(() => {})
    map.once('style.load', async () => {
      styled = true
      applySiteLook(map)
      try {
        map.addImage(PINS, await pin, { pixelRatio: window.devicePixelRatio })
      } catch (e) {
        setFailed(`The pins could not be drawn (${message(e)}).`)
        return
      }
      if (mapRef.current !== map) return
      map.addSource(SOURCE, {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
        cluster: true,
        clusterRadius: CLUSTER_RADIUS,
      })
      addBubbles(map, SOURCE, BUBBLES)
      map.addLayer({
        id: PINS,
        type: 'symbol',
        source: SOURCE,
        filter: ['!', ['has', 'point_count']],
        layout: {
          'icon-image': PINS,
          'icon-anchor': 'bottom',
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
        },
        // Faint when visitors don't see it: unpublished, or inactive.
        paint: { 'icon-opacity': ['case', ['get', 'onSite'], 1, 0.5] },
      })
      setReady(true)
    })

    map.on('click', (e: MapEvent) => clicked(e))
    map.on('mousedown', PINS, (e: MapEvent) => pressed(e))
    map.on('mousemove', PINS, (e: MapEvent) => {
      const name = e.features?.[0]?.properties.name
      setHovered(name ? { name, ...e.point } : null)
    })
    map.on('mouseleave', PINS, () => setHovered(null))
    map.on('movestart', () => setHovered(null))
    const over = new Set<string>()
    for (const layer of [PINS, BUBBLES]) {
      map.on('mouseenter', layer, () => {
        over.add(layer)
        map.getCanvas().style.cursor = 'pointer'
      })
      map.on('mouseleave', layer, () => {
        over.delete(layer)
        if (over.size === 0) map.getCanvas().style.cursor = ''
      })
    }
    return () => {
      resized.disconnect()
      mapRef.current = null
      map.remove()
      setReady(false)
    }
  }, [scriptLoaded])

  // Every pin but the lifted one.
  const liftedShown = lifted?.id
  useEffect(() => {
    if (!ready) return
    mapRef.current?.getSource(SOURCE).setData({
      type: 'FeatureCollection',
      features: placed
        .filter(c => c.id !== liftedShown)
        .map(c => {
          const { lat, lng } = spots.get(c.id)!
          return {
            type: 'Feature',
            properties: { id: c.id, name: c.name, onSite: onSite(c) },
            geometry: { type: 'Point', coordinates: [lng, lat] },
          }
        }),
    })
  }, [ready, placed, spots, liftedShown])

  const pinRef = useRef<{ setLngLat: (at: [number, number]) => void } | null>(
    null
  )
  const lat = liftedAt?.lat
  const lng = liftedAt?.lng
  const label = lifted && `${lifted.name} on the map`
  const putLifted = useEffectEvent(
    (marker: NonNullable<typeof pinRef.current>) => {
      if (liftedAt) marker.setLngLat([liftedAt.lng, liftedAt.lat])
    }
  )
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map || !liftedShown || !label) return
    const marker = new window.mapboxgl.Marker({
      ...pinElement(
        LIFTED_WIDTH,
        `${pinMap.pin} ${canEdit ? pinMap.movable : ''}`,
        label
      ),
      draggable: canEdit,
    })
    putLifted(marker)
    marker.addTo(map)
    marker.on('dragend', () => dropped(marker.getLngLat()))
    pinRef.current = marker
    return () => {
      pinRef.current = null
      marker.remove()
    }
  }, [ready, liftedShown, label, canEdit])
  useEffect(() => {
    if (lat !== undefined && lng !== undefined) {
      pinRef.current?.setLngLat([lng, lat])
    }
  }, [lat, lng])

  return (
    <div className={`${editor.canvas} ${styles.frame}`}>
      <link href={MAPBOX_GL_CSS_URL} rel="stylesheet" />
      <Script
        src={MAPBOX_GL_JS_URL}
        onReady={() => setScriptLoaded(true)}
        onError={() => setFailed('The map could not be loaded.')}
      />
      <div
        ref={frameRef}
        className={`${styles.map} ${pinMap.map} ${placing ? pinMap.placing : ''} ${dragged ? styles.dragging : ''}`}
      />
      {(failed || !ready) && (
        <p className={`${styles.state} ${failed ? styles.failed : ''}`}>
          {failed ?? 'Loading map…'}
        </p>
      )}
      <MapControls
        className={editor.controls}
        onZoomIn={() => mapRef.current?.zoomIn()}
        onZoomOut={() => mapRef.current?.zoomOut()}
        onReset={() => mapRef.current?.easeTo(WHOLE_MAP)}
      />
      {hovered && !dragged && (
        <div
          className={pinMap.name}
          style={{ left: hovered.x, top: hovered.y }}
        >
          {hovered.name}
        </div>
      )}
    </div>
  )
}
