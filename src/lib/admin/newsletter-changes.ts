/*
  Listings that changed under a waiting newsletter (Bryce, 9 October 2026).

  Week 41 went out with three dates the organizers had changed after Comb
  read them (DISPATCH, Test Bench #1, The Commons Problem). Broom caught all
  three two hours after the first wave, and its fixes waited in the Queue,
  which Bryce rarely opens: "I need to be told before I send the newsletters
  out". So the approval page shows, for every waiting draft, each listing in
  it that has
    - an open Broom item in the Queue (a change Broom found on the
      organizer's page that nobody has applied yet), or
    - card text that no longer matches the listing as the site draws it now
      (the listing was edited after the issue was built),
  with one button each: Fix (apply Broom's change to the listing, exactly as
  the Queue's Apply does, then rewrite the card) or Update email (rewrite the
  card from the listing). And each listing in it that has
    - a Newsletter hold (newsletter-hold.ts), set since Pen drafted the issue:
      it isn't for this newsletter, or not yet (24 Dec 2026). Remove is what
      answers that one.

  Fix is a Queue decision like any other, so it goes on what the page
  showed (queue-shown.ts): each Broom item comes with the fingerprint of the
  row its listed changes were read from, the page sends it back, and a row
  that reads differently by then is refused, 412, and read again. A row
  that holds more than the page lists (edits saved on it in the Queue, or a
  teammate's suggestion or question waiting on it) is not applied from
  here at all: it is marked for the page, which turns the button off and
  links to the item in the Queue, and Fix refuses it (newsletter-queue-only.ts).

  Events and Training cards are drawn by the site's own card builders
  (~/Newsletter/sitecards.py runs eventCardProps / trainingCardProps on the
  public Data API), and so are Funding cards since 28 October 2026
  (funderCardProps), so the same builders run here on the listing read fresh
  from Airtable give the text the card should carry: `title` = name, `m0…` =
  the lines under the title, `desc` = description, `b0…` = the bottom rows,
  empty rows dropped before numbering (render.py meta_rows). A card whose
  rows changed shape (a row added or gone, another icon: "Applications
  closed", "Not currently accepting applications") can't be rewritten field
  by field – the page says so and a rebuild from Pen fixes it. A Funding
  card is compared only when its manifest entry says the site drew it
  (`site`): a Pen-worded one (older drafts, or the PEN_CARDS fallback) has
  Pen's wording, so only its open Broom items show. Pen's "Consider
  applying if" line sits outside the card's fields and is never compared.
*/

import type { CardProps } from '@/components/ListingCard'
import { eventCardProps } from '@/app/events/card'
import { funderCardProps } from '@/app/funding/card'
import { trainingCardProps } from '@/app/training/card'
import type { EventListing } from '@/lib/data/events'
import { TABLE_ID as EVENTS_TABLE } from '@/lib/data/events'
import type { Funder } from '@/lib/data/funding'
import { TABLE_ID as FUNDING_TABLE } from '@/lib/data/funding'
import type { TrainingProgram } from '@/lib/data/training'
import { TRAINING_TABLE_ID } from '@/lib/data/training'
import { airtableRequest, isRecordId, listAll } from './airtable'
import {
  DraftProblemError,
  draftCardGroups,
  editDraftCard,
  type CardField,
  type CardGroup,
  type CardInfo,
} from './newsletter'
import { HOLD_FIELD, holdOf } from './newsletter-hold'
import {
  queueOnlyOf,
  queueOnlyText,
  type QueueOnly,
} from './newsletter-queue-only'
import {
  acceptItem,
  deletedColumns,
  getPreviewListings,
  getQueueItem,
  listQueue,
  QueueError,
  requireShown,
  type PreviewListing,
  type QueueItem,
} from './queue'
import { plainReason } from './queue-markdown'
import { goneNote } from './queue-retired'

/** A line of the card the site would draw: the email's field name, its icon
 *  (null for the title and the description) and the text. */
export interface SiteField {
  name: string
  icon: string | null
  value: string
}

/** One piece of card text that differs from the listing now. */
export interface FieldChange {
  name: string
  label: string
  /** What the email says. */
  email: string
  /** What the site says. */
  site: string
}

/** An open Broom item in the Queue for a listing in the draft. */
export interface BroomFix {
  id: string
  verdict: string | null
  /** Pending / Failed can be applied; Revising waits for Fable. */
  status: string
  changes: Array<{ field: string; from: string; to: string }>
  /** Fable Review's first reason, as the Queue shows it. */
  reason: string | null
  /** The fingerprint of the row these changes were read from: the row's own
   *  (queue-shown.ts, over its whole Proposal `changes` and its target), not
   *  one worked out from the text above, which is those same changes
   *  flattened for reading. The page sends it back with Fix. */
  shown: string | null
  /** Why Fix leaves this item to the Queue (it holds saved edits, or a
   *  suggestion or question is waiting on it: newsletter-queue-only.ts);
   *  null when Fix may apply it. */
  queueOnly: QueueOnly | null
}

export interface ListingAlert {
  key: string
  group: string
  title: string
  broom: BroomFix[]
  changes: FieldChange[]
  /** The card can be rewritten from the listing, field by field. */
  updatable: boolean
  /** Why it can't, or what else to know; null when there's nothing. */
  note: string | null
  /** The listing's Newsletter hold, which keeps it out of the newsletters;
   *  null when it has none. */
  hold: string | null
}

const OPEN = new Set(['Pending', 'Failed', 'Revising'])

/** A card the site drew whose listing the site no longer maps to a card
 *  (the record was deleted, or has no name in Airtable). */
const NO_SITE_CARD_NOTE =
  'The site has no card for this funder now (deleted, or no name in Airtable), so the email card can’t be compared.'

/** Whitespace collapsed, as the email's text is (sitecards.py `tidy`). */
export function tidy(s: string | null | undefined): string {
  return (s ?? '').replace(/\s+/g, ' ').trim()
}

function iconName(path: string): string {
  return (path.split('/').pop() ?? '').replace(/\.[a-z]+$/i, '')
}

/** Pure: the fields an email card drawn from these props carries, in the
 *  email's order. Mirrors sitecards.py `email_card` + render.py `meta_rows`. */
export function siteFields(p: CardProps): SiteField[] {
  const rows = (prefix: string, list: CardProps['meta'] | undefined) =>
    (list ?? [])
      .map(r => ({ icon: iconName(r.icon), value: tidy(r.value) }))
      .filter(r => r.value)
      .map((r, i) => ({ name: `${prefix}${i}`, ...r }))
  const out: SiteField[] = [
    { name: 'title', icon: null, value: tidy(p.name) },
    ...rows('m', p.titleMeta),
  ]
  const desc = tidy(p.description)
  if (desc) out.push({ name: 'desc', icon: null, value: desc })
  return [...out, ...rows('b', p.meta)]
}

/** Pure: how the card differs from what the site would draw now. A field
 *  counts as changed when the site's text differs from the text the card
 *  was built with (so the listing changed since) and from what it says now
 *  (so it isn't already fixed by hand). */
export function compareCard(
  card: CardInfo,
  site: SiteField[]
): { changes: FieldChange[]; updatable: boolean; note: string | null } {
  // Lines added on the approval page (newsletter.ts, "Lines added to a
  // card") are his own edits, never a change on the listing: compare without
  // them, and without a line the listing has since gained that reads exactly
  // like one of them.
  const fields = card.fields.filter(f => !f.added)
  const addedText = new Set(
    card.fields.filter(f => f.added).map(f => tidy(f.value))
  )
  site = site.filter(f => !addedText.has(f.value))
  const bySite = new Map(site.map(f => [f.name, f]))
  const changes: FieldChange[] = []
  for (const f of fields) {
    const s = bySite.get(f.name)
    if (!s) continue
    const built = tidy(f.original ?? f.value)
    if (s.value !== built && s.value !== tidy(f.value))
      changes.push({
        name: f.name,
        label: f.label,
        email: tidy(f.value),
        site: s.value,
      })
  }
  // An event's Cost row moved from the tag to the money icons on 26 Nov 2026
  // (site PR 907), so a tag in an email built before then matches either.
  // A row edited by hand may have taken another icon with its new text ("Free"
  // → "$20"): that isn't the listing's doing, so the one it was built with
  // matches too.
  const sameIcon = (email: CardField, now: string | null) =>
    email.icon === now ||
    (email.builtIcon !== undefined && email.builtIcon === now) ||
    (email.icon === 'tag' && (now === 'money' || now === 'money-off'))
  const sameShape =
    fields.length === site.length &&
    fields.every((f, i) => f.name === site[i].name && sameIcon(f, site[i].icon))
  if (sameShape) return { changes, updatable: true, note: null }
  // Rows added, gone or with another icon: list what the site has instead.
  const have = new Set(fields.map(f => tidy(f.value)))
  const extra = site.filter(f => !have.has(f.value)).map(f => f.value)
  return {
    changes,
    updatable: false,
    note:
      'The site’s card for this listing now has different lines' +
      (extra.length ? ` (${extra.map(v => `“${v}”`).join(', ')})` : '') +
      ', so the email can’t be updated line by line. Ask Pen to rebuild the issue.',
  }
}

function display(v: unknown): string {
  if (v == null || v === '') return '(empty)'
  if (Array.isArray(v)) return v.map(x => display(x)).join(', ')
  if (typeof v === 'object') return '(file)'
  return String(v)
}

function broomFix(item: QueueItem): BroomFix {
  return {
    id: item.id,
    verdict: item.verdict,
    status: item.status,
    changes: item.changes.map(c => ({
      field: c.field,
      from: display(c.from),
      to: display(c.to),
    })),
    reason: item.reasons[0] ? plainReason(item.reasons[0]) : null,
    shown: item.shown ?? null,
    queueOnly: queueOnlyOf(item),
  }
}

/** The open changes that should hold a send: anything but a Fable
 *  "Dismiss" (Broom was wrong). Broom reads the listing's page; Comb files
 *  the dates a later post gives (27 December 2026), and Broom then stays
 *  quiet about the same date. */
export function openBroomItems(items: QueueItem[], keys: Set<string>) {
  return items.filter(
    i =>
      (i.source === 'Broom' || (i.source === 'Comb' && i.changes.length > 0)) &&
      i.type === 'Change' &&
      OPEN.has(i.status) &&
      i.verdict !== 'Dismiss' &&
      i.targetRecord != null &&
      keys.has(i.targetRecord)
  )
}

function propsOf(preview: PreviewListing | null): CardProps | null {
  if (!preview) return null
  if (preview.kind === 'event')
    return eventCardProps(preview.listing as EventListing)
  if (preview.kind === 'training')
    return trainingCardProps(preview.listing as TrainingProgram)
  if (preview.kind === 'funder')
    return funderCardProps(preview.listing as Funder)
  return null
}

/** The site's card for the card's listing now, or null when there is none
 *  to compare with: Events and Training tried for every card (a key is in
 *  one of them), Funding only for a card the site drew. */
function siteProps(
  card: CardInfo,
  previews: Record<string, PreviewListing | null>
): CardProps | null {
  return (
    propsOf(previews[`${EVENTS_TABLE}/${card.key}`] ?? null) ??
    propsOf(previews[`${TRAINING_TABLE_ID}/${card.key}`] ?? null) ??
    (card.site
      ? propsOf(previews[`${FUNDING_TABLE}/${card.key}`] ?? null)
      : null)
  )
}

/** Pure: the alerts for one draft, from its cards, the open Queue rows, each
 *  listing as the site would map it now (keyed "table/record"; see
 *  siteProps for the tables tried) and the Newsletter holds set on them, by
 *  record. */
export function listingAlerts(
  groups: CardGroup[],
  queue: QueueItem[],
  previews: Record<string, PreviewListing | null>,
  holds: ReadonlyMap<string, string> = new Map()
): ListingAlert[] {
  const keys = new Set(
    groups.flatMap(g => g.cards.map(c => c.key)).filter(isRecordId)
  )
  const broom = openBroomItems(queue, keys)
  const out: ListingAlert[] = []
  for (const g of groups) {
    for (const card of g.cards) {
      if (!isRecordId(card.key)) continue
      const mine = broom.filter(i => i.targetRecord === card.key)
      const props = siteProps(card, previews)
      const cmp =
        props && card.fields.length > 0
          ? compareCard(card, siteFields(props))
          : { changes: [], updatable: false, note: null }
      const hold = holds.get(card.key) ?? null
      // A shape change with no text change is still news (a deadline row
      // appeared); a Pen-worded funding card has no site card to compare
      // with.
      if (mine.length === 0 && cmp.changes.length === 0 && !cmp.note && !hold)
        continue
      out.push({
        key: card.key,
        group: g.id,
        title: card.title,
        broom: mine.map(broomFix),
        changes: cmp.changes,
        updatable: cmp.updatable,
        note:
          cmp.note ??
          (!props && mine.length > 0
            ? card.site
              ? NO_SITE_CARD_NOTE
              : 'This card’s text comes from Pen: after Fix, edit it in the preview or ask Pen to rebuild.'
            : null),
        hold,
      })
    }
  }
  return out
}

/** Each listing in the draft as the site would map it now: one list read
 *  per table, uncached, so an edit a moment ago counts. Events and Training
 *  for every listing card; Funding only for the cards the site drew, the
 *  only ones compared with it (siteProps). */
async function previewsFor(
  cards: CardInfo[]
): Promise<Record<string, PreviewListing | null>> {
  const listed = cards.filter(c => isRecordId(c.key))
  if (listed.length === 0) return {}
  const keys = [...new Set(listed.map(c => c.key))]
  const funding = [...new Set(listed.filter(c => c.site).map(c => c.key))]
  const targets = [
    ...keys.flatMap(record => [
      { table: EVENTS_TABLE, record, edits: {} },
      { table: TRAINING_TABLE_ID, record, edits: {} },
    ]),
    ...funding.map(record => ({ table: FUNDING_TABLE, record, edits: {} })),
  ]
  // One answer per target, in order. No target here has edits and each
  // table/record pair is asked once, so keying them back is safe.
  const found = await getPreviewListings(targets)
  return Object.fromEntries(
    targets.map((t, at) => [`${t.table}/${t.record}`, found[at] ?? null])
  )
}

/** The Newsletter holds set on the draft's Events and Training listings, by
 *  record id: read uncached like previewsFor, so one set a moment ago
 *  counts. */
async function holdsFor(cards: CardInfo[]): Promise<Map<string, string>> {
  const holds = new Map<string, string>()
  const keys = [...new Set(cards.map(c => c.key).filter(isRecordId))]
  for (const [table, field] of [
    [EVENTS_TABLE, HOLD_FIELD.events],
    [TRAINING_TABLE_ID, HOLD_FIELD.training],
  ]) {
    for (let i = 0; i < keys.length; i += 40) {
      const params = new URLSearchParams({
        returnFieldsByFieldId: 'true',
        'fields[]': field,
        filterByFormula: `OR(${keys
          .slice(i, i + 40)
          .map(k => `RECORD_ID()='${k}'`)
          .join(',')})`,
      })
      for (const r of await listAll<Record<string, unknown>>(table, params)) {
        const hold = holdOf(r.fields[field])
        if (hold) holds.set(r.id, hold)
      }
    }
  }
  return holds
}

function allCards(groups: CardGroup[]): CardInfo[] {
  return groups.flatMap(g => g.cards)
}

/** The alerts for a draft, read now: its cards from ActiveCampaign, the
 *  Queue's open rows and the listings from Airtable. */
export async function draftListingAlerts(
  draftId: string,
  messageId?: string
): Promise<ListingAlert[]> {
  const groups = await draftCardGroups(draftId, messageId)
  const cards = allCards(groups)
  const [queue, previews, holds] = await Promise.all([
    cards.some(c => isRecordId(c.key))
      ? listQueue()
      : Promise.resolve([] as QueueItem[]),
    previewsFor(cards),
    holdsFor(cards),
  ])
  return listingAlerts(groups, queue, previews, holds)
}

/** Proposed fields someone already changed on the listing since Broom
 *  flagged it (the value is neither Broom's "from" nor its "to"): Apply
 *  leaves those alone, as the Queue does for Fable's chat changes. A field
 *  whose column has since been deleted from Airtable (queue-retired.ts)
 *  reads as empty, which is no one's change: it is left to Apply, which
 *  leaves it out and says why. */
async function alreadyChanged(item: QueueItem): Promise<string[]> {
  if (!item.targetTable || !item.targetRecord) return []
  const res = await airtableRequest(`${item.targetTable}/${item.targetRecord}`)
  if (!res.ok) return []
  const fields = ((await res.json()) as { fields?: Record<string, unknown> })
    .fields
  const gone = await deletedColumns(
    item.targetTable,
    item.changes.map(c => c.field)
  )
  const same = (a: unknown, b: unknown) => display(a) === display(b)
  return item.changes
    .filter(c => !gone.includes(c.field))
    .filter(c => {
      const now = fields?.[c.field] ?? null
      return !same(now, c.from) && !same(now, c.to)
    })
    .map(c => c.field)
}

export interface FixResult {
  cards: CardGroup[]
  alerts: ListingAlert[]
  /** Broom's change went into the listing. */
  applied: boolean
  /** The card's text in the email was rewritten. */
  cardUpdated: boolean
  /** The email's checksum after that; null when it wasn't rewritten. */
  version: string | null
  /** What still needs doing, in plain words; null when nothing does. */
  note: string | null
}

/** Fix one listing of a draft: with `queueId`, apply that open Broom item
 *  to the listing first (the Queue's Apply: Status Applied, the flag row
 *  gone); then rewrite the card from the listing as the site now draws it,
 *  when its lines still have the same shape. */
export async function fixListing(
  draftId: string,
  key: string,
  queueId: string | null,
  messageId?: string,
  /** Who pressed Fix, for the Queue row's history (queue-history.ts). */
  by: string | null = null,
  /** With `queueId`: the fingerprint the page was given with that Broom
   *  item's changes (BroomFix.shown). */
  shown: unknown = null
): Promise<FixResult> {
  if (!isRecordId(key)) throw new QueueError('Not a listing card.', 400)
  let groups = await draftCardGroups(draftId, messageId)
  const group = groups.find(g => g.cards.some(c => c.key === key))
  if (!group) throw new QueueError('That card is no longer in this email.', 409)
  let applied = false
  let note: string | null = null
  if (queueId) {
    const item = await getQueueItem(queueId)
    if (
      !item ||
      (item.source !== 'Broom' && item.source !== 'Comb') ||
      item.type !== 'Change' ||
      item.targetRecord !== key
    )
      throw new QueueError(
        'That Queue item is gone or isn’t about this listing. Reload the page.',
        409
      )
    // Before anything is written. A row that holds more than this page
    // lists (edits saved on it in the Queue, a suggestion or a question
    // waiting on it) is decided there, where all of it shows: applying it
    // from here would write or settle what nobody pressing Fix saw. 409,
    // and the page reads its alerts again, which now say so with a link.
    const queueOnly = queueOnlyOf(item)
    if (queueOnly) throw new QueueError(queueOnlyText(queueOnly), 409)
    // And the row's changes are still the ones the page listed (412
    // otherwise, and the page reads its alerts again). The history entry
    // the Apply below writes carries the same fingerprint.
    requireShown(item, shown)
    const keep = await alreadyChanged(item)
    // The changes as proposed: the row has no saved edits (above).
    const gone = await acceptItem(item, {}, null, keep, null, by)
    applied = true
    if (keep.length)
      note = `Left ${keep.join(', ')} as it is: someone changed it on the listing since this fix was suggested.`
    // An old flag's field whose column has since been deleted from Airtable.
    if (gone.length && item.targetTable)
      note = `${note ? `${note} ` : ''}${goneNote(item.targetTable, gone)}`
  }
  const card = group.cards.find(c => c.key === key) as CardInfo
  const props = siteProps(card, await previewsFor([card]))
  let cardUpdated = false
  let version: string | null = null
  if (props && card.fields.length > 0) {
    const cmp = compareCard(card, siteFields(props))
    if (cmp.changes.length > 0 && cmp.updatable) {
      try {
        const values = Object.fromEntries(
          cmp.changes.map(c => [c.name, c.site])
        )
        const edited = await editDraftCard(
          draftId,
          group.id,
          key,
          values,
          undefined,
          messageId
        )
        groups = edited.cards
        version = edited.version
        cardUpdated = true
      } catch (err) {
        if (!(err instanceof DraftProblemError)) throw err
        note = [
          note,
          `The email couldn’t be updated: ${err.problems.join('; ')}.`,
        ]
          .filter(Boolean)
          .join(' ')
      }
    } else if (!cmp.updatable) {
      note = [note, cmp.note].filter(Boolean).join(' ')
    }
  } else if (!props && card.site) {
    note = [note, NO_SITE_CARD_NOTE].filter(Boolean).join(' ')
  }
  const queue = await listQueue()
  const alerts = listingAlerts(
    groups,
    queue,
    await previewsFor(allCards(groups)),
    await holdsFor(allCards(groups))
  )
  return { cards: groups, alerts, applied, cardUpdated, version, note }
}
