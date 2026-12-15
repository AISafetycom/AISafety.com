/*
  Stores the screenshots that come with a note, a question or an answer in
  the Queue (queue-note-pictures.ts has the whole story): each on the
  site's Blob store under queue/notes/, named by 16 random bytes, typed by
  its own first bytes, never by what the browser called it. Without a Blob
  store, off the live site only, each is kept as a data: link instead.
*/

import { randomBytes } from 'node:crypto'
import { put } from '@vercel/blob'
import { PICTURE_EXTENSIONS, pictureType } from './change-request'
import { NOTE_PICTURE_FOLDER } from './queue-note-pictures'
import { QueueError } from './queue'

/** The links of the screenshots, in order, once each is stored. `sent` is
 *  what sentNotePictures let through: the files as base64. */
export async function storeNotePictures(sent: string[]): Promise<string[]> {
  if (!sent.length) return []
  const files = sent.map(data => {
    const bytes = Buffer.from(data, 'base64')
    const type = pictureType(bytes)
    if (!type) {
      throw new QueueError(
        'A screenshot is not a PNG, JPEG, WebP or GIF picture.',
        400
      )
    }
    return { data, bytes, type }
  })
  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    if (process.env.VERCEL_ENV === 'production') {
      throw new QueueError(
        'Screenshots cannot be saved right now: the site has no picture store. Send it without them.',
        503
      )
    }
    // The local demo and a contributor's dev server have no store.
    return files.map(f => `data:${f.type};base64,${f.data}`)
  }
  const links: string[] = []
  for (const f of files) {
    const name = randomBytes(16).toString('hex')
    const { url } = await put(
      `${NOTE_PICTURE_FOLDER}${name}.${PICTURE_EXTENSIONS[f.type]}`,
      f.bytes,
      {
        access: 'public',
        addRandomSuffix: false,
        contentType: f.type,
      }
    )
    links.push(url)
  }
  return links
}
