/* iPhones and iPads zoom the page in when someone taps a text box whose text is
   under 16px, as ours is. Telling them the page is already at its largest scale
   stops that. People can still pinch to zoom: iOS ignores the limit for that.
   Android doesn't ignore it, and doesn't zoom in on text boxes either, so the
   limit is for iOS only. */

const LIMIT = 'maximum-scale=1'

/** True on an iPhone or iPad. An iPad says it's a Mac, but no Mac has a touch
 *  screen. */
export function isIos(device: {
  userAgent: string
  platform: string
  maxTouchPoints: number
}): boolean {
  return (
    /iPhone|iPad|iPod/.test(device.userAgent) ||
    (device.platform === 'MacIntel' && device.maxTouchPoints > 1)
  )
}

/** The page's viewport setting with the limit added, once. */
export function withZoomLimit(viewport: string): string {
  return viewport.includes(LIMIT) ? viewport : `${viewport}, ${LIMIT}`
}
