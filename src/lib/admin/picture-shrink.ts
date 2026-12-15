/*
  A screenshot made small enough to send from the browser, shared by
  "Change a listing" (ChangeListing.tsx) and the Queue's note and question
  boxes (QueueAdmin.tsx, queue-note-pictures.ts). A picture Fable can see
  that is already small goes as it came; anything else is drawn again as a
  JPEG, smaller each try, until it fits.

  Browser only: it draws on a canvas.
*/

/** What a screenshot is shrunk to before it is sent: four of them fit in
 *  the 3 MB one request may carry. */
export const PICTURE_TARGET_BYTES = 700_000
const SEEN_AS_IS = ['image/png', 'image/jpeg', 'image/webp', 'image/gif']
/** Long side in pixels and JPEG quality, tried in turn until one fits. */
const SHRINK_STEPS: [number, number][] = [
  [1600, 0.85],
  [1280, 0.8],
  [1024, 0.7],
  [800, 0.6],
]

/** A picture as a form sends it: as it came when Fable can see it and it
 *  is small, else drawn again as a JPEG that fits. */
export async function shrink(file: Blob): Promise<Blob> {
  if (SEEN_AS_IS.includes(file.type) && file.size <= PICTURE_TARGET_BYTES) {
    return file
  }
  const bitmap = await createImageBitmap(file)
  try {
    for (const [side, quality] of SHRINK_STEPS) {
      const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(bitmap.width * scale))
      canvas.height = Math.max(1, Math.round(bitmap.height * scale))
      const ctx = canvas.getContext('2d')
      if (!ctx) break
      // A JPEG has no see-through parts: they would come out black.
      ctx.fillStyle = 'white'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      const blob = await new Promise<Blob | null>(done =>
        canvas.toBlob(done, 'image/jpeg', quality)
      )
      if (blob && blob.size <= PICTURE_TARGET_BYTES) return blob
    }
  } finally {
    bitmap.close()
  }
  throw new Error('That picture could not be made small enough to send.')
}

/** A file's bytes as base64, without the data: prefix. */
export function base64Of(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '')
    reader.onerror = () => reject(new Error('A screenshot could not be read.'))
    reader.readAsDataURL(blob)
  })
}
