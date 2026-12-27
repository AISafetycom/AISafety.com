/*
  "Also update the listing on the site": when Bryce rewrites a card's
  description on /admin/newsletter and presses the button under it, the same
  text goes into the listing's Description in Airtable, so the site and the
  email say the same thing (Bryce, 25 Sept 2026: ask each time). A card's
  title gets the same button for the listing's Name (Bryce, 6 Nov 2026, after
  a title he shortened in the email kept its old name on /training: "I should
  get asked whether I want it to be transferred over"). A card's key is the
  Airtable record id Pen stamps on the item; the record can sit in the Events,
  Training or Funding table. Airtable answers a record id through ANY table of
  the base (a Training record read through the Events table comes back fine),
  so the table is told apart by which table's Name field the record carries —
  the first version guessed Events and got a 422 on a Training listing.

  Since 9 December 2026 every other line the site's listing shows gets the
  button too (Rob: "should be on all fields that appear on the site"), and
  so does the card's link: newsletter-site-rows.ts turns the line back into
  the field values the site draws it from, `updateListingRow()` writes them.

  Removing a card (9 Oct 2026) clears the listing's Newsletter tick, Pen's
  rule for an item Bryce drops during review: Pen picks listings with the tick
  clear, so it can go in a later issue. Putting it back (29 Oct 2026) ticks
  it again: the listing is in this issue after all.

  Since 24 December 2026 Pen offers an unticked listing every week until it
  starts, so Remove can also say "Never put it in a newsletter": the
  listing's Newsletter hold (newsletter-hold.ts) then becomes "Site only".
  The page only says that it was chosen; the record is the card just taken
  out of the draft, and the field and its value are set here. Putting that
  card back gives the listing the hold it had before (newsletter-never.ts).
  A hold the removal didn't set stays: "Site only" is a person's choice, and
  the draft's listing check names it.
*/

import { airtableRequest, isRecordId } from '@/lib/admin/airtable'
import { HOLD_FIELD, holdOf, SITE_ONLY } from '@/lib/admin/newsletter-hold'
import { beforeNever, noteBeforeNever } from '@/lib/admin/newsletter-never'
import {
  listingValues,
  SITE_ROW_NAMES,
  type ListingTable,
  type SiteRow,
} from '@/lib/admin/newsletter-site-rows'
import { TABLE_ID as EVENTS_TABLE } from '@/lib/data/events'
import { TABLE_ID as FUNDING_TABLE } from '@/lib/data/funding'
import { TRAINING_TABLE_ID } from '@/lib/data/training'

/** The tables the newsletters draw on: each one's Name field (always filled,
 *  so it identifies the table), Description field — the same field ids
 *  src/lib/data/events.ts, training.ts and funding.ts read — and Newsletter
 *  tick (Pen's) and Newsletter hold (Funding has neither: Pen tracks its
 *  issues by snapshot). */
const TABLES: Array<{
  table: string
  kind: ListingTable
  name: string
  description: string
  newsletter: { tick: string; hold: string } | null
}> = [
  {
    table: EVENTS_TABLE,
    kind: 'events',
    name: 'fldHDwWtiBFYN9fgf',
    description: 'fldAdLfIFJlJYD3Fm',
    newsletter: { tick: 'fldRdDbcWhCsoLrQj', hold: HOLD_FIELD.events },
  },
  {
    table: TRAINING_TABLE_ID,
    kind: 'training',
    name: 'fldNq08J2QqQ8SreD',
    description: 'fldIRngvk0vjSwjh8',
    newsletter: { tick: 'fldirVkgSCVk726Di', hold: HOLD_FIELD.training },
  },
  {
    table: FUNDING_TABLE,
    kind: 'funding',
    name: 'fldsFpgVduYnNuYkN',
    description: 'fldBm7ZehvD2anFg8',
    newsletter: null,
  },
]

/** The listing behind a card key: its table and its fields (only filled
 *  ones — Airtable leaves out an unticked box), or why there is none
 *  (`elsewhere`: the card isn't a newsletter table's listing at all, like a
 *  callout card for a /map organization). */
async function findListing(
  recordId: string
): Promise<
  | { home: (typeof TABLES)[number]; fields: Record<string, unknown> }
  | { missing: string; elsewhere: boolean }
> {
  if (!isRecordId(recordId))
    return { missing: 'this card isn’t linked to a listing', elsewhere: true }
  // Any table's URL reads the record; the field ids it comes back with say
  // which table it really belongs to.
  const found = await airtableRequest(
    `${TABLES[0].table}/${recordId}?returnFieldsByFieldId=true`
  )
  if (found.status === 404 || found.status === 403)
    return { missing: 'the listing wasn’t found in Airtable', elsewhere: false }
  if (!found.ok)
    return {
      missing: `Airtable read failed (${found.status})`,
      elsewhere: false,
    }
  const record = (await found.json()) as { fields?: Record<string, unknown> }
  const fields = record.fields ?? {}
  const home = TABLES.find(t => fields[t.name] !== undefined)
  if (!home)
    return {
      missing: 'the listing isn’t in the Events, Training or Funding table',
      elsewhere: true,
    }
  return { home, fields }
}

/** Airtable's answer to a write, as a line for the page. */
async function refusal(res: Response): Promise<string> {
  return res.status === 429
    ? 'Airtable is rate-limiting right now; try again in a few seconds'
    : `Airtable refused the change (${res.status}: ${(await res.text()).slice(
        0,
        200
      )})`
}

/** Leave a comment on the record saying where a change came from. The change
 *  is already saved, so a failed comment is logged, not reported. */
async function noteOnRecord(table: string, recordId: string, text: string) {
  const comment = await airtableRequest(`${table}/${recordId}/comments`, {
    method: 'POST',
    body: JSON.stringify({ text }),
  }).catch((err: unknown) => err)
  if (!(comment instanceof Response) || !comment.ok)
    console.warn(
      `[newsletter] comment on ${recordId} failed: ${
        comment instanceof Response ? comment.status : String(comment)
      }`
    )
}

export type ListingUpdate =
  | {
      ok: true
      table: string
      /** Something the write left alone that the editor should check. */
      note?: string
    }
  | { ok: false; reason: string }

/** Write `description` (plain text) into the listing's Description and leave
 *  a record comment saying where the change came from. */
export function updateListingDescription(
  recordId: string,
  description: string
): Promise<ListingUpdate> {
  return updateListingRow(recordId, 'desc', description)
}

/** Write `name` (plain text) into the listing's Name, the same way. */
export function updateListingName(
  recordId: string,
  name: string
): Promise<ListingUpdate> {
  return updateListingRow(recordId, 'title', name)
}

/** Make the listing's line `row` say `text` on the site: the field values
 *  newsletter-site-rows.ts reads it back into, written in one PATCH, and a
 *  record comment saying where the change came from. Never throws: the
 *  draft edit has already been saved when this runs, so a failure here is
 *  reported next to it, not instead of it. */
export async function updateListingRow(
  recordId: string,
  row: SiteRow,
  text: string
): Promise<ListingUpdate> {
  try {
    const found = await findListing(recordId)
    if ('missing' in found) return { ok: false, reason: found.missing }
    const { table, kind } = found.home
    const values = listingValues(kind, row, text, found.fields)
    if ('error' in values) return { ok: false, reason: values.error }
    const res = await airtableRequest(`${table}/${recordId}`, {
      method: 'PATCH',
      body: JSON.stringify({ fields: values.fields }),
    })
    if (!res.ok) return { ok: false, reason: await refusal(res) }
    // The comment tells whoever looks at the record later where the change
    // came from.
    await noteOnRecord(
      table,
      recordId,
      `${SITE_ROW_NAMES[row]} updated from the newsletter editor`
    )
    return values.note
      ? { ok: true, table, note: values.note }
      : { ok: true, table }
  } catch (err) {
    // The page gets a plain line; what went wrong stays in the server log.
    console.error(
      `[newsletter] listing update ${recordId} failed: ${
        err instanceof Error ? err.message : String(err)
      }`
    )
    return {
      ok: false,
      reason: 'Airtable couldn’t be reached; details are in the server log',
    }
  }
}

export type NewsletterTickUpdate =
  /** The tick is clear. `hold`: the Newsletter hold that keeps the listing
   *  out of later issues all the same, when it has one. */
  | { status: 'unticked'; hold?: string }
  /** Nothing to clear: why (not a listing, Funding, or not ticked). */
  | { status: 'none'; why: string }
  | { status: 'failed'; reason: string }

/** Clear the Newsletter tick of the listing behind a card that was removed
 *  from a draft, and leave a record comment saying why. With `never`, its
 *  Newsletter hold becomes "Site only" in the same write, and the one it had
 *  is noted for retickNewsletter. Never throws: the
 *  card is already out of the email when this runs, so a failure here is
 *  reported next to the removal, not instead of it. */
export async function untickNewsletter(
  recordId: string,
  { never = false }: { never?: boolean } = {}
): Promise<NewsletterTickUpdate> {
  try {
    const found = await findListing(recordId)
    if ('missing' in found)
      return found.elsewhere
        ? { status: 'none', why: found.missing }
        : { status: 'failed', reason: found.missing }
    const { table, newsletter } = found.home
    if (!newsletter)
      return { status: 'none', why: 'Funding listings have no Newsletter tick' }
    const ticked = found.fields[newsletter.tick] === true
    const held = holdOf(found.fields[newsletter.hold])
    const setHold = never && held !== SITE_ONLY
    // This removal leaves the hold alone: so must putting the card back.
    if (!setHold) await noteBeforeNever(recordId, null)
    if (!ticked && !never)
      return { status: 'none', why: 'its Newsletter box wasn’t ticked' }
    if (ticked || setHold) {
      const res = await airtableRequest(`${table}/${recordId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          fields: {
            ...(ticked ? { [newsletter.tick]: false } : {}),
            ...(setHold ? { [newsletter.hold]: SITE_ONLY } : {}),
          },
        }),
      })
      if (!res.ok) return { status: 'failed', reason: await refusal(res) }
      if (setHold) await noteBeforeNever(recordId, { hold: held })
      const did = [
        ticked ? 'Newsletter unticked' : null,
        setHold ? `Newsletter hold set to ${SITE_ONLY}` : null,
      ].filter(Boolean)
      await noteOnRecord(
        table,
        recordId,
        `${did.join(' and ')}: its card was removed from a newsletter draft`
      )
    }
    const hold = never ? SITE_ONLY : held
    return hold ? { status: 'unticked', hold } : { status: 'unticked' }
  } catch (err) {
    console.error(
      `[newsletter] untick ${recordId} failed: ${
        err instanceof Error ? err.message : String(err)
      }`
    )
    return {
      status: 'failed',
      reason: 'Airtable couldn’t be reached; details are in the server log',
    }
  }
}

export type NewsletterRetickUpdate =
  /** The tick is set. `undone`: the hold the card's removal had put on,
   *  taken off again with it. `hold`: the one the listing has now. */
  | { status: 'ticked'; undone?: string; hold?: string }
  /** Nothing to set: why (not a listing, Funding, or ticked already). */
  | { status: 'none'; why: string }
  | { status: 'failed'; reason: string }

/** Tick the Newsletter box again on the listing behind a card that was put
 *  back into a draft, and leave a record comment saying why. When its
 *  removal had set the hold to "Site only", the listing gets the hold it had
 *  before in the same write; any other hold stays, and the draft's listing
 *  check warns about it (newsletter-changes.ts). Never throws: the card is
 *  already back in the email when this runs, so a failure here is reported
 *  next to it, not instead of it. */
export async function retickNewsletter(
  recordId: string
): Promise<NewsletterRetickUpdate> {
  try {
    const found = await findListing(recordId)
    if ('missing' in found)
      return found.elsewhere
        ? { status: 'none', why: found.missing }
        : { status: 'failed', reason: found.missing }
    const { table, newsletter } = found.home
    if (!newsletter)
      return { status: 'none', why: 'Funding listings have no Newsletter tick' }
    const ticked = found.fields[newsletter.tick] === true
    const held = holdOf(found.fields[newsletter.hold])
    // Only while it still says what the removal set: a hold somebody changed
    // since is theirs.
    const before = held === SITE_ONLY ? await beforeNever(recordId) : null
    if (ticked && !before)
      return { status: 'none', why: 'its Newsletter box is ticked already' }
    const res = await airtableRequest(`${table}/${recordId}`, {
      method: 'PATCH',
      body: JSON.stringify({
        fields: {
          ...(ticked ? {} : { [newsletter.tick]: true }),
          ...(before ? { [newsletter.hold]: before.hold } : {}),
        },
      }),
    })
    if (!res.ok) return { status: 'failed', reason: await refusal(res) }
    if (before) await noteBeforeNever(recordId, null)
    const did = [
      ticked ? null : 'Newsletter ticked again',
      before
        ? before.hold
          ? `Newsletter hold back to ${before.hold} (it was ${SITE_ONLY})`
          : `Newsletter hold emptied (it was ${SITE_ONLY})`
        : null,
    ].filter(Boolean)
    await noteOnRecord(
      table,
      recordId,
      `${did.join(' and ')}: its card was put back into a newsletter draft`
    )
    const hold = before ? before.hold : held
    return {
      status: 'ticked',
      ...(before ? { undone: SITE_ONLY } : {}),
      ...(hold ? { hold } : {}),
    }
  } catch (err) {
    console.error(
      `[newsletter] retick ${recordId} failed: ${
        err instanceof Error ? err.message : String(err)
      }`
    )
    return {
      status: 'failed',
      reason: 'Airtable couldn’t be reached; details are in the server log',
    }
  }
}
