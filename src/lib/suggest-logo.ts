import sharp from 'sharp'
import { MAX_IMAGE_BYTES } from '@/lib/image-file'

// The logo a visitor sends with a suggestion, on its way to Airtable's
// attachment field. The browser has checked the file already (<ImageUpload>);
// here it's checked by what is in it, since its name and type are only what
// the sender says they are.

/** Longest side of the PNG an SVG becomes: 16 times the 64px a card shows. */
const SVG_PX = 1024
/** Past this, decoding would take more memory than any logo needs. */
const MAX_PIXELS = 40_000_000

const CONTENT_TYPES: Record<string, { contentType: string; ending: string }> = {
  png: { contentType: 'image/png', ending: 'png' },
  jpeg: { contentType: 'image/jpeg', ending: 'jpg' },
  webp: { contentType: 'image/webp', ending: 'webp' },
}

export interface PreparedLogo {
  filename: string
  contentType: string
  base64: string
}

/** The logo ready to upload, or null when it isn't an image the form takes.
 *
 *  An SVG is a document that can carry scripts and point at other files, so
 *  it's never passed on: it's drawn as a PNG (nothing in it runs or loads
 *  while it's drawn). */
export async function prepareLogo(file: Blob): Promise<PreparedLogo | null> {
  if (file.size === 0 || file.size > MAX_IMAGE_BYTES) return null
  let bytes: Buffer = Buffer.from(await file.arrayBuffer())
  try {
    const image = () => sharp(bytes, { limitInputPixels: MAX_PIXELS })
    let { format } = await image().metadata()
    if (format === 'svg') {
      bytes = await image()
        .resize(SVG_PX, SVG_PX, { fit: 'inside' })
        .timeout({ seconds: 10 })
        .png()
        .toBuffer()
      format = 'png'
    }
    const type = CONTENT_TYPES[format ?? '']
    if (!type) return null
    return {
      // Not the sender's own file name, which can say anything.
      filename: `logo.${type.ending}`,
      contentType: type.contentType,
      base64: bytes.toString('base64'),
    }
  } catch {
    // Not an image, damaged, or far too large to draw.
    return null
  }
}

/** Puts a logo on a saved row. False when Airtable didn't take it. */
export async function uploadLogo(
  recordId: string,
  field: string,
  logo: PreparedLogo
): Promise<boolean> {
  const token = process.env.AIRTABLE_TOKEN
  const baseId = process.env.AIRTABLE_BASE_ID
  try {
    const res = await fetch(
      `https://content.airtable.com/v0/${baseId}/${recordId}/${field}/uploadAttachment`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          contentType: logo.contentType,
          filename: logo.filename,
          file: logo.base64,
        }),
        signal: AbortSignal.timeout(30_000),
        cache: 'no-store',
      }
    )
    if (res.ok) return true
    console.error(
      `[suggest] Airtable refused the logo: ${res.status} ${(await res.text()).slice(0, 300)}`
    )
  } catch (err) {
    console.error('[suggest] logo upload failed:', err)
  }
  return false
}
