// Which image files the site's forms take: checked in the browser as a file is
// chosen (<ImageUpload>), and again by whatever receives it. Pure: no DOM.

/** For a file input's `accept`. */
export const IMAGE_TYPES = [
  'image/png',
  'image/jpeg',
  'image/svg+xml',
  'image/webp',
] as const

// Vercel takes at most 4.5 MB in one request, and the form's text goes with
// the file.
export const MAX_IMAGE_BYTES = 4 * 1024 * 1024

export const IMAGE_HELPER = 'PNG, JPG, SVG, or WebP, up to 4 MB'

/** What's wrong with a file, in words for the person who chose it, or null
 *  when its type and size are fine. IMAGE_HELPER shows right under it, so it
 *  doesn't list the types again. */
export function imageFileProblem(file: {
  type: string
  size: number
}): string | null {
  if (!(IMAGE_TYPES as readonly string[]).includes(file.type)) {
    return "That type of file won't work here."
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return 'That file is over 4 MB.'
  }
  return null
}
