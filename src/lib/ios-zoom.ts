/* iPhones and iPads zoom the page in when someone taps a text box whose text is
   under 16px, as ours is. Every browser there runs on Safari's engine, so they
   all do it. Telling them the page is already at its largest scale stops that.
   Safari, Chrome, Firefox and DuckDuckGo still let people pinch to zoom, since
   they ignore the limit for that, so they have it all the time. Anything else,
   such as a page opened inside another app, may obey it and block pinching, so
   there it is on only while a text box is in use.
   Android doesn't zoom in on text boxes. */

const LIMIT = ', maximum-scale=1'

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

/** True in the iPhone and iPad browsers known to let people pinch to zoom
 *  whatever the page says. Safari gives a Version, as do the few browsers ruled
 *  out by name; one that copies Safari exactly, as Brave does, can't be told
 *  apart. */
export function alwaysLetsPinch(userAgent: string): boolean {
  return (
    /CriOS|FxiOS|DuckDuckGo|Version\/.*Safari\//.test(userAgent) &&
    !/EdgiOS|OPT\//.test(userAgent)
  )
}

/** The page's viewport setting with the limit added, once. */
export function withZoomLimit(viewport: string): string {
  return viewport.includes(LIMIT) ? viewport : `${viewport}${LIMIT}`
}

/** The page's viewport setting without the limit. */
export function withoutZoomLimit(viewport: string): string {
  return viewport.replace(LIMIT, '')
}
