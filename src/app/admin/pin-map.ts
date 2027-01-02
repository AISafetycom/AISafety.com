/*
  What the admin's copies of the /communities map have in common: the map
  under a community in the Queue (queue/PinSpot.tsx) and the communities map
  editor (communities-map/PinMap.tsx). In the browser only, once Mapbox has
  loaded.
*/

import { MAPBOX_STYLE, MAPBOX_TOKEN } from '@/lib/communities-map'

const PIN = '/images/pin.svg'
/** pin.svg's own size, and how far down it the tip is: the rest is shadow. */
const PIN_W = 128
const PIN_H = 140
const PIN_TIP = 104

/** Starts the map in a box. Throws where the browser has no WebGL
 *  (CommunitiesMap.tsx has the story). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function startMap(container: HTMLElement): any {
  const { mapboxgl } = window
  mapboxgl.accessToken = MAPBOX_TOKEN
  const map = new mapboxgl.Map({
    container,
    style: MAPBOX_STYLE,
    // The arrows, + and − are the pages' own keys.
    keyboard: false,
    dragRotate: false,
    touchPitch: false,
    logoPosition: 'bottom-right',
  })
  map.touchZoomRotate.disableRotation()
  return map
}

/** The pin as an element that Mapbox keeps in place, its tip on the spot. */
export function pinElement(width: number, className: string, label: string) {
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

/** pin.svg drawn once at a size, ending at its tip so that a map layer can
 *  stand it on the spot. */
export async function pinImage(width: number): Promise<ImageData> {
  const img = new Image()
  img.src = PIN
  await img.decode()
  const scale = (width * window.devicePixelRatio) / PIN_W
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(PIN_W * scale)
  canvas.height = Math.round(PIN_TIP * scale)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('no 2d canvas')
  ctx.drawImage(img, 0, 0, PIN_W * scale, PIN_H * scale)
  return ctx.getImageData(0, 0, canvas.width, canvas.height)
}
