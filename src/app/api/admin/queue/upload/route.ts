/*
  Queue image upload (sessions whose Queue grant writes: 'edit', or
  a teammate's, 'suggest' or 'choose', for whom it works the same: a
  picture on an open addition is part of working on the item).

  POST /api/admin/queue/upload
       body { id, field, filename, contentType, data }   data = base64
       body { id, field, clear: true }                    empty the field
       body { …, undo: true }                             it is an Undo
       body { id, field, prepared: filename }             Fable's proposed logo
       → { urls, attachments, previous }
       A listing the search found takes { listing: <its record id> } in
       place of `id`, for a dropped picture or `clear`.

  Drops one image into an attachment field of the item's target record,
  replacing what was there – or empties the field. `previous` is the picture
  the write took off the record (bytes included), so the page can offer
  Undo without Airtable keeping anything extra. The record is unpublished,
  so the site does not change; Accept is still the only thing that
  publishes. On an addition already published (opened from Done today)
  the picture goes live with the listing, as any field fixed there does.

  `prepared` is Use on the logo Fable's field check proposes for an open
  addition (queue-field-flags.ts, 17 Nov 2026): the file Logo Prep made,
  which the Mac keeps on the Queue row, is copied onto the record – only
  while the record still holds the logo Fable looked at.
*/

import { NextRequest } from 'next/server'
import { canWorkQueue, currentAdmin } from '@/lib/admin/auth'
import { actingAs } from '@/lib/admin/queue-actor'
import {
  afterListingPicture,
  clearImage,
  findListing,
  forgetRowEdit,
  getQueueItem,
  isFixable,
  notePicture,
  QueueError,
  uploadImage,
  applyPreparedLogo,
} from '@/lib/admin/queue'
import { isQueueOwner, ownerOnly } from '@/lib/admin/queue-owner-only'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
  })
}

export async function POST(req: NextRequest) {
  if (!(await canWorkQueue())) return json({ error: 'unauthorized' }, 401)
  let body: Record<string, unknown> = {}
  try {
    const parsed: unknown = await req.json()
    if (parsed && typeof parsed === 'object') {
      body = parsed as Record<string, unknown>
    }
  } catch {
    // handled below
  }
  const id = typeof body.id === 'string' ? body.id : ''
  const listing = typeof body.listing === 'string' ? body.listing : ''
  const field = typeof body.field === 'string' ? body.field : ''
  const filename = typeof body.filename === 'string' ? body.filename : 'image'
  const contentType =
    typeof body.contentType === 'string' ? body.contentType : ''
  const data = typeof body.data === 'string' ? body.data : ''
  const clear = body.clear === true
  const prepared = typeof body.prepared === 'string' ? body.prepared : ''
  if (!field || (!data && !clear && !prepared)) {
    return json({ error: 'No image received.' }, 400)
  }
  try {
    const me = await currentAdmin()
    if (listing) {
      const found = await findListing(listing)
      if (!found) {
        return json({ error: 'That listing is no longer in Airtable.' }, 404)
      }
      if (!data && !clear) return json({ error: 'No image received.' }, 400)
      const stored = clear
        ? await clearImage(found.table, listing, field)
        : await uploadImage(found.table, listing, field, {
            filename,
            contentType,
            base64: data,
          })
      await actingAs(me?.email, () =>
        afterListingPicture(found, field, me?.name || me?.email || null)
      )
      console.log(
        `[admin-queue] image ${field} ${clear ? 'cleared' : 'replaced'} on ${listing} (${found.name}) by ${me?.name ?? '?'}`
      )
      return json(stored)
    }
    const item = await getQueueItem(id)
    // The owner's Discord items are his alone (queue-owner-only.ts).
    if (!item || (!isQueueOwner(me?.email) && ownerOnly(item))) {
      return json({ error: 'That item no longer exists.' }, 404)
    }
    if (!item.targetTable || !item.targetRecord) {
      return json({ error: 'This item has no record to attach to.' }, 400)
    }
    const stored = prepared
      ? await applyPreparedLogo(item, field, prepared)
      : clear
        ? await clearImage(item.targetTable, item.targetRecord, field)
        : await uploadImage(item.targetTable, item.targetRecord, field, {
            filename,
            contentType,
            base64: data,
          })
    if (isFixable(item)) await forgetRowEdit(item, field)
    else if (!('unchanged' in stored && stored.unchanged)) {
      // The picture is on the listing by now, so a failure here is only said
      // in the log.
      await notePicture(
        item.id,
        field,
        body.undo === true ? 'undone' : clear ? 'removed' : 'new',
        me?.name || me?.email || null
      ).catch((e: unknown) =>
        console.error('[admin-queue] upload, its History line', e)
      )
    }
    console.log(
      `[admin-queue] image ${field} ${prepared ? "replaced with Fable's prepared logo" : clear ? 'cleared' : 'replaced'} on ${item.targetRecord} (${item.title}) by ${me?.name ?? '?'}`
    )
    return json(stored)
  } catch (e) {
    if (e instanceof QueueError) return json({ error: e.detail }, e.status)
    const msg = e instanceof Error ? e.message : String(e)
    console.error('[admin-queue] upload', msg)
    return json(
      { error: 'The upload failed; details are in the server log.' },
      502
    )
  }
}
