/* iPhones and iPads zoom the page in when someone taps a text box whose text is
   under 16px, as ours is. Telling them the page is already at its largest scale
   stops that. People can still pinch to zoom in Safari, which ignores the limit
   for that. Other iPhone browsers, and pages opened inside other apps, may obey
   it and block pinching, so they don't get it and still zoom in on a tap.
   Android doesn't zoom in on text boxes. */

const LIMIT = 'maximum-scale=1'

/** True in Safari on an iPhone or iPad. An iPad says it's a Mac, but no Mac has
 *  a touch screen. Safari gives a Version, as do the few browsers ruled out by
 *  name; one that copies Safari exactly, as Brave does, can't be told apart. */
export function isIosSafari(device: {
  userAgent: string
  platform: string
  maxTouchPoints: number
}): boolean {
  const ios =
    /iPhone|iPad|iPod/.test(device.userAgent) ||
    (device.platform === 'MacIntel' && device.maxTouchPoints > 1)
  return (
    ios &&
    /Version\/.*Safari\//.test(device.userAgent) &&
    !/EdgiOS|DuckDuckGo|OPT\//.test(device.userAgent)
  )
}

/** The page's viewport setting with the limit added, once. */
export function withZoomLimit(viewport: string): string {
  return viewport.includes(LIMIT) ? viewport : `${viewport}, ${LIMIT}`
}
