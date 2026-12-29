// Which image files the site's forms take. Any image the browser can open may
// be chosen in <ImageUpload>. One that couldn't be sent as it is, because of its
// type or its size, is drawn again as a smaller PNG first (image-to-send.ts), so
// the form names no types and no limit (Bryce, 29 December 2026). Pure: no DOM.

/** The types that are sent as they are. The server takes an SVG too, but it
 *  may not have the font of the words in it, and the browser does. */
const SENT_AS_IS: readonly string[] = ['image/png', 'image/jpeg', 'image/webp']

/** The most that is sent. Vercel takes at most 4.5 MB in one request, and the
 *  form's text goes with the file. */
export const MAX_IMAGE_BYTES = 4 * 1024 * 1024

/** The most pixels the server opens. A flat logo can have more than this in a
 *  file well under MAX_IMAGE_BYTES. */
export const MAX_IMAGE_PIXELS = 40_000_000

/** The biggest file that may be chosen: more than any logo, and still something
 *  a browser can open. */
const MAX_CHOSEN_MB = 100

/** Longest side of an image that's drawn again: 16 times the 64px a card shows.
 *  The smaller one is for a picture so detailed that it's still over
 *  MAX_IMAGE_BYTES: even uncompressed, it's 1 MB. */
export const REDRAWN_PX = [1024, 512] as const

export const WONT_OPEN = "That file won't open as an image. Try a PNG or JPG."

/** Why a file is too big to choose, in words for the person who chose it, or
 *  null. */
export function tooBig(file: { size: number }): string | null {
  return file.size > MAX_CHOSEN_MB * 1024 * 1024
    ? `That file is over ${MAX_CHOSEN_MB} MB. Try a smaller one.`
    : null
}

/** Whether it has to be drawn again to be sent. */
export function needsRedraw(
  file: { type: string; size: number },
  pixels: number
): boolean {
  return (
    !SENT_AS_IS.includes(file.type) ||
    file.size > MAX_IMAGE_BYTES ||
    pixels > MAX_IMAGE_PIXELS
  )
}

/** An image's size once its longest side is at most `longest`. One that's
 *  smaller stays as it is, unless it's a drawing (an SVG), which is as sharp at
 *  any size: its longest side becomes `longest`. */
export function fitWithin(
  width: number,
  height: number,
  longest: number,
  drawing = false
): [number, number] {
  const fit = longest / Math.max(width, height)
  const scale = drawing ? fit : Math.min(1, fit)
  return [
    Math.max(1, Math.round(width * scale)),
    Math.max(1, Math.round(height * scale)),
  ]
}
