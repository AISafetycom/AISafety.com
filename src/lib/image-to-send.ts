import {
  fitWithin,
  MAX_IMAGE_BYTES,
  needsRedraw,
  REDRAWN_PX,
} from '@/lib/image-file'

// Runs in the browser, on the file someone chose in an <ImageUpload>.

/** The image as it should be sent: the file itself, or a PNG of it under the
 *  same name. Null when the browser can't open it. A damaged file has the right
 *  type too, so every one is opened. */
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
    if (!needsRedraw(file, img.naturalWidth * img.naturalHeight)) return file
    const drawing = file.type === 'image/svg+xml'
    // The server can draw an SVG itself, only without its fonts, when this
    // browser can't: some don't draw one that leaves out its size.
    const asItIs = drawing && file.size <= MAX_IMAGE_BYTES ? file : null
    return (await redraw(img, file.name, drawing).catch(() => null)) ?? asItIs
  } finally {
    URL.revokeObjectURL(url)
  }
}

async function redraw(
  img: HTMLImageElement,
  name: string,
  drawing: boolean
): Promise<File | null> {
  if (!img.naturalWidth || !img.naturalHeight) return null
  for (const longest of REDRAWN_PX) {
    const [width, height] = fitWithin(
      img.naturalWidth,
      img.naturalHeight,
      longest,
      drawing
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
