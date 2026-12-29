import {
  fitWithin,
  MAX_IMAGE_BYTES,
  needsRedraw,
  REDRAWN_PX,
} from '@/lib/image-file'

// Runs in the browser, on the file someone chose in an <ImageUpload>.

/** The image as it should be sent: the file itself, or a smaller PNG of it under
 *  the same name. Null when the browser can't open it. A damaged file has the
 *  right type too, so every one is opened. */
export async function imageToSend(file: File): Promise<File | null> {
  const url = URL.createObjectURL(file)
  try {
    const img = new window.Image()
    const opened = new Promise<boolean>(resolve => {
      img.onload = () => resolve(true)
      img.onerror = () => resolve(false)
    })
    img.src = url
    if (!(await opened)) return null
    return needsRedraw(file, img.naturalWidth * img.naturalHeight)
      ? await redraw(img, file.name)
      : file
  } catch {
    // The browser opened it but couldn't draw it.
    return null
  } finally {
    URL.revokeObjectURL(url)
  }
}

async function redraw(
  img: HTMLImageElement,
  name: string
): Promise<File | null> {
  for (const longest of REDRAWN_PX) {
    // An SVG that doesn't give its size has none in some browsers.
    const [width, height] = fitWithin(
      img.naturalWidth || longest,
      img.naturalHeight || longest,
      longest
    )
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')
    if (!context) return null
    context.imageSmoothingQuality = 'high'
    context.drawImage(img, 0, 0, width, height)
    const png = await new Promise<Blob | null>(resolve =>
      canvas.toBlob(resolve, 'image/png')
    )
    if (png && png.size <= MAX_IMAGE_BYTES) {
      return new File([png], name, { type: 'image/png' })
    }
  }
  return null
}
