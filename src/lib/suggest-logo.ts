import sharp from 'sharp'
import { postToAirtable } from '@/lib/airtable-post'
import { MAX_IMAGE_BYTES, MAX_IMAGE_PIXELS } from '@/lib/image-file'

// The logo a visitor sends with a suggestion, on its way to Airtable's
// attachment field. The browser has checked the file already (<ImageUpload>);
// here it's checked by what is in it, since its name and type are only what
// the sender says they are.

/** Longest side of an image that's drawn again: 16 times the 64px a card
 *  shows. */
const REDRAWN_PX = 1024
/** Types sharp opens that are drawn again as a PNG. The browser has done that
 *  already, except when the file's name says it's another type. */
const DRAWN_AS_PNG = ['svg', 'gif', 'heif', 'tiff']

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
 *  while it's drawn).
 *
 *  A photo can carry where it was taken, and a logo ends up public, so one that
 *  carries anything of the kind is saved afresh without it. */
export async function prepareLogo(file: Blob): Promise<PreparedLogo | null> {
  if (file.size === 0 || file.size > MAX_IMAGE_BYTES) return null
  let bytes: Buffer = Buffer.from(await file.arrayBuffer())
  try {
    const image = () => sharp(bytes, { limitInputPixels: MAX_IMAGE_PIXELS })
    const { format, exif, xmp, iptc } = await image().metadata()
    const redrawn = DRAWN_AS_PNG.includes(format ?? '')
    const type = CONTENT_TYPES[redrawn ? 'png' : (format ?? '')]
    if (!type) return null
    if (redrawn || exif || xmp || iptc) {
      const afresh = image()
        // The way up is in what's left out.
        .autoOrient()
        .resize(REDRAWN_PX, REDRAWN_PX, {
          fit: 'inside',
          withoutEnlargement: format !== 'svg',
        })
        .timeout({ seconds: 10 })
      bytes = await (
        type.ending === 'jpg'
          ? afresh.jpeg({ quality: 92 })
          : type.ending === 'webp'
            ? afresh.webp({ quality: 92 })
            : afresh.png()
      ).toBuffer()
    }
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
  const baseId = process.env.AIRTABLE_BASE_ID
  try {
    const res = await postToAirtable(
      `https://content.airtable.com/v0/${baseId}/${recordId}/${field}/uploadAttachment`,
      {
        contentType: logo.contentType,
        filename: logo.filename,
        file: logo.base64,
      },
      30_000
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
