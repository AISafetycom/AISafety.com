/*
  Who did what to a Queue item, and when (Bryce, 18 Nov 2026, with a second
  person about to decide items: "Stamp each change with who made it … a name
  and an undo on each record").

  Every decision made on the page (Publish or Apply, Reject, Review again,
  Delete, Reopen, Undo, and a field fixed after the decision) adds
  one entry to the row's History field in Airtable: a JSON list, oldest
  first, written in the same write as the decision itself. The name is the
  signed-in admin's, as their Google sign-in gives it.

  It is history on the item, not a feed of what a person has been doing
  (the owner had the admin's "Recent activity" trail removed on 6 Sept 2026):
  nothing here lists a person's actions, and nothing is recorded for
  opening, reading or drafting.

  The Mac adds one kind of entry itself (`fable`, ~/Queue chat.py): when a
  reply in an item's Fable chat has changed the listing, with the fields
  and the name of whoever sent the message (Bryce, the same day: "Include
  the name of the user that prompted it"). The page's token to the Mac
  carries that name (agentInfo in queue.ts).

  What is not here: anything else done outside the page. A row the Mac
  closed, a listing approved in Airtable itself and a decision from before
  18 Nov 2026 have no entry, so they show without a name.

  A verdict the page writes from a reply in someone's Fable chat (the
  chat's `flag` block, queue-flag.ts) is kept too when the chat is not the
  owner's own (27 Nov 2026, with the team's chat): `flag`, and `unflag`
  when they put the earlier one back, each with their name. The owner's
  own chat leaves no line, as before.

  With the 'suggest' grant (queue-suggest.ts, 27 Nov 2026) four more kinds
  are kept: `suggest` (a suggested decision, waiting for someone with full
  edit), `withdraw` (taken back by its author, or dismissed), `ask` (a
  question for someone with full edit) and `answer`. A decision that
  confirmed or overrode a suggestion carries `suggested`, so its entry
  keeps both names, and `note` when the decider wrote one for them (9 Dec
  2026):
  it stays here after they have read it on the item. `back` (11 Dec 2026)
  is a suggestion sent back to its author to change, with `suggested` and
  the note that went with it. `note` (14 Dec 2026) is an item handed to a
  teammate with a note ("Note for Rob"), with `to` (who it is for) and the
  note. A `note` with no `to` (15 Dec 2026) is a note left on the item
  without handing it on (Keep here): the entry is all there is of it, and
  the card shows the latest one while the item is open (keptNote). Either
  keeps the links of the screenshots pasted with it as `pictures`
  (queue-note-pictures.ts).

  What a person wrote stays here for good, whole (Bryce, 22 Dec 2026, on a
  note for Rob: "Will we be able to see this Note forever? We should"). The
  card's own copy, on For Bryce, goes once the item is decided or read, so
  `note` also holds a question's words on `ask`, the answer's on `answer`
  (each with its `pictures`), and why on `suggest`. Entries from before
  that day have none of the three.

  The team's chat server writes two kinds itself, for the writes it
  carries out (its Airtable gateway, ~/Queue airtable_wall.py): `wait` and
  `fable`, each with `email` beside `by`. In a `fable` entry's `fields` two
  labels are not field names: "a comment" (the chat left a comment on the
  record) and "a new <Table> record (rec…)" (it made a record); the line
  words those as things added.

  A picture dropped onto an item, or taken off it, is a `fix` with that
  field (29 Dec 2026; after its decision too since 31 Dec): it goes straight
  onto the listing, so nothing else said who changed it. pictureLabel has the
  words.

  `changes` (31 Dec 2026) is what the decider changed from a teammate's
  suggestion, each value theirs against the decided one, on the decision's
  own entry, and on a later `fix` of that listing. The card's copy goes with
  their Got it, and Rob is to learn from them (Bryce), so here they stay.

  Three more keys ride on an entry without ever being shown:
  - `email`, the address of whoever did it: the Mac goes by it, a name
    being only a label. The site writes its own on every entry it adds
    (queue-actor.ts) and never hands one to the page: historyOf leaves it
    off the entries it returns.
  - `shown`, on a decision about a change or a rule: the fingerprint of the
    changes or edits the person decided on (queue-shown.ts), which the Mac
    compares with the row before it applies a rule.
  - `had`, on a decision: the teammate's suggestion or question it took off
    the item, whole, so an Undo puts it back (replacedIn; Bryce, 31 Dec
    2026: "When I undid this, it lost Rob's suggestion"). It is kept here
    because the card's own copy goes with the teammate's Got it. Only the
    latest decision can be undone, so only its entry holds one: the next
    decision, Undo or Reopen drops it. historyOf leaves it off, as it does
    the address.

  The site only ever adds to this list. withEntry writes back the entries
  exactly as the row held them, the ones this file does not know and the
  keys it does not read included (all but a spent `had`), plus the new one:
  a line somebody else wrote is never rewritten by a later click on the
  page.

  Dependency-free, so the page and the server share it.
*/

import { keptWeeks, weeksWord } from './queue-later'
import { notePicturesOf, withPictures } from './queue-note-pictures'
import {
  CHECKER_NAME,
  decidedChangesOf,
  firstName,
  MAX_TEXT as MAX_WRITTEN,
  suggestWord,
  SUGGEST_DIDS,
  trimEarlier,
  type DecidedChange,
  type QuestionTurn,
  type SentBack,
  type SuggestDid,
} from './queue-suggest'

/** A picture changed by hand on an item, as its `fix` entry names it:
 *  the field alone for a new one. */
export type PictureEdit = 'new' | 'removed' | 'undone'
const REMOVED = 'the removal of '
const UNDONE = 'the undone change to '

export function pictureLabel(field: string, how: PictureEdit): string {
  if (how === 'removed') return REMOVED + field
  return how === 'undone' ? UNDONE + field : field
}

export function pictureEditOf(label: string): {
  field: string
  how: PictureEdit
} {
  if (label.startsWith(REMOVED)) {
    return { field: label.slice(REMOVED.length), how: 'removed' }
  }
  if (label.startsWith(UNDONE)) {
    return { field: label.slice(UNDONE.length), how: 'undone' }
  }
  return { field: label, how: 'new' }
}

export type HistoryDid =
  | 'accept'
  | 'reject'
  | 'later'
  | 'undo'
  | 'fix'
  | 'reopen'
  | 'delete'
  // "Waiting on them" set or stopped by hand, or set from the chat
  // (queue-asked.ts, 26 Nov 2026).
  | 'wait'
  | 'unwait'
  // Written by the Mac: Fable changed the listing from the item's chat.
  | 'fable'
  // "Bryce checks first" (queue-suggest.ts).
  | 'suggest'
  | 'withdraw'
  | 'ask'
  | 'answer'
  | 'back'
  | 'note'
  // A teammate's Fable chat changed the item's verdict and reasons, or
  // they put the earlier ones back (queue-flag.ts).
  | 'flag'
  | 'unflag'
  // Written by the Mac: a /map policy org held for its week's notice went
  // live with no objection (queue-notice.ts, 10 Dec 2026).
  | 'live'

const DID: readonly string[] = [
  'accept',
  'reject',
  'later',
  'undo',
  'fix',
  'reopen',
  'delete',
  'wait',
  'unwait',
  'fable',
  'suggest',
  'withdraw',
  'ask',
  'answer',
  'back',
  'note',
  'flag',
  'unflag',
  'live',
]

/** Whose suggestion or question an entry is about, and what it was: on a
 *  `suggest` line, what was suggested; on a decision, the suggestion it
 *  confirmed or overrode; on `withdraw`, `answer` and `back`, what was
 *  taken back, answered or sent back (`ask` for a question). */
export interface Suggested {
  by: string | null
  did: SuggestDid | 'ask'
  /** A suggested Review again: in how many weeks. Absent = one. */
  weeks?: number
}

/** What an Undo took back. */
export type Undid = 'accept' | 'reject' | 'later'
const UNDID: readonly string[] = ['accept', 'reject', 'later']

export interface HistoryEntry {
  /** When, ISO. A decision's is the row's Decided at. */
  at: string
  /** The admin's name; null when the caller had none to give. For `fable`,
   *  whoever asked Fable in the chat. */
  by: string | null
  did: HistoryDid
  /** accept of a change: the fields written · fix: the fields edited ·
   *  fable: the fields Fable changed. */
  fields?: string[]
  /** later: for how many weeks. Absent = one (queue-later.ts). */
  weeks?: number
  /** undo: what it took back. */
  undid?: Undid
  /** accept of a /map policy org: Publish held it for the week's notice
   *  instead of putting it live (queue-notice.ts). */
  held?: true
  /** See Suggested. */
  suggested?: Suggested
  /** A decision on someone's suggestion or question: the decider's note to
   *  them (queue-suggest.ts, Decided). On `back`, what to change. On
   *  `note`, the note. On `ask`, the question; on `answer`, the answer; on
   *  `suggest`, why. */
  note?: string
  /** On `note`: who the note was for. None on a note kept on the item. */
  to?: string
  /** On `note`, `ask` and `answer`: the screenshots that came with it. */
  pictures?: string[]
  /** A decision on a change or a rule: the fingerprint of what the person
   *  decided on (queue-shown.ts). Kept for the Mac; never shown. */
  shown?: string
  /** On a decision on someone's suggestion: what the decider changed from
   *  it. On a `fix` after one: what the fix changed. */
  changes?: DecidedChange[]
  /** On `suggest`: the spot on the Field map the page filled in by itself,
   *  so one kept through a send-back never reads as moved by hand. */
  spot?: { x: number; y: number }
}

// Airtable holds 100,000 characters in a long text field, and refuses a
// longer one, the decision in the same write with it. MAX_ENTRIES keeps the
// list far below that however often an item is decided and undone; MAX_CHARS
// is for one with many long notes, with room left for the Mac's own lines.
const MAX_ENTRIES = 100
const MAX_CHARS = 90_000
const MAX_FIELDS = 30
const MAX_TEXT = 100
/** The longest note an entry keeps: as long as one can be on the card, so
 *  none is cut here. */
export const MAX_NOTE = MAX_WRITTEN
/** The characters one entry's changes may hold between them, so a decision
 *  never pushes the notes before it out of the field. */
const MAX_CHANGES_TEXT = 20_000
/** The kinds that carry something a person wrote without a `suggested`. */
const WRITTEN: readonly HistoryDid[] = ['note', 'ask']
/** The kinds that keep the screenshots pasted with it. */
const PICTURED: readonly HistoryDid[] = ['note', 'ask', 'answer']

function clean(text: unknown): string | null {
  if (typeof text !== 'string') return null
  const t = text.trim().slice(0, MAX_TEXT)
  return t || null
}

function cleanFields(list: unknown): string[] {
  if (!Array.isArray(list)) return []
  const out: string[] = []
  for (const x of list) {
    const name = clean(x)
    if (name && !out.includes(name)) out.push(name)
    if (out.length >= MAX_FIELDS) break
  }
  return out
}

/** An entry's changes, each checked. One there is no room for keeps its
 *  field's name and loses its values. */
function changesIn(v: unknown): DecidedChange[] {
  let room = MAX_CHANGES_TEXT
  return decidedChangesOf(v).map(c => {
    const size = (c.from?.length ?? 0) + (c.to?.length ?? 0)
    if (size > room) return { ...c, from: null, to: null }
    room -= size
    return c
  })
}

/** One entry, with only what an entry may hold. Null for anything that is
 *  not one (no time, or an action this file does not know). */
function asEntry(x: unknown): HistoryEntry | null {
  if (!x || typeof x !== 'object') return null
  const o = x as Record<string, unknown>
  const at = clean(o.at)
  const did = clean(o.did)
  if (!at || !Number.isFinite(Date.parse(at))) return null
  if (!did || !DID.includes(did)) return null
  const entry: HistoryEntry = { at, by: clean(o.by), did: did as HistoryDid }
  const fields = cleanFields(o.fields)
  if (fields.length > 0) entry.fields = fields
  if (did === 'later') Object.assign(entry, keptWeeks(o.weeks))
  const undid = clean(o.undid)
  if (did === 'undo' && undid && UNDID.includes(undid)) {
    entry.undid = undid as Undid
  }
  if (did === 'accept' && o.held === true) entry.held = true
  const sug = o.suggested
  if (sug && typeof sug === 'object') {
    const s = sug as Record<string, unknown>
    const what = clean(s.did)
    if (
      what &&
      (what === 'ask' || (SUGGEST_DIDS as readonly string[]).includes(what))
    ) {
      entry.suggested = {
        by: clean(s.by),
        did: what as Suggested['did'],
        ...(what === 'later' ? keptWeeks(s.weeks) : {}),
      }
    }
  }
  if (did === 'note') {
    const to = clean(o.to)
    if (to) entry.to = to
  }
  if (PICTURED.includes(entry.did)) {
    const pictures = notePicturesOf(o.pictures)
    if (pictures.length) entry.pictures = pictures
  }
  if (
    (entry.suggested || WRITTEN.includes(entry.did)) &&
    typeof o.note === 'string'
  ) {
    const note = o.note.trim().slice(0, MAX_NOTE)
    if (note) entry.note = note
  }
  if (did === 'fix' || (entry.suggested && DECIDES.includes(entry.did))) {
    const changes = changesIn(o.changes)
    if (changes.length > 0) entry.changes = changes
  }
  if (typeof o.shown === 'string' && /^[0-9a-f]{64}$/.test(o.shown)) {
    entry.shown = o.shown
  }
  if (did === 'suggest' && o.spot && typeof o.spot === 'object') {
    const { x, y } = o.spot as Record<string, unknown>
    if (typeof x === 'number' && typeof y === 'number') entry.spot = { x, y }
  }
  return entry
}

// The list as the row held it, by the list of entries read from it, so a
// write can put every entry back untouched. By the list's own identity:
// nothing is added to the entries, and nothing of this reaches the page.
const AS_HELD = new WeakMap<HistoryEntry[], unknown[]>()

/** An address as an entry may carry it: lower-case, and shaped like one. */
function cleanEmail(v: unknown): string | null {
  if (typeof v !== 'string') return null
  const t = v.trim().toLowerCase()
  return /^[^\s@]{1,100}@[^\s@]{1,150}$/.test(t) ? t : null
}

/** The row's History field as entries, oldest first. Anything unreadable
 *  is an empty history, never an error: the item still has to open. */
export function historyOf(raw: unknown): HistoryEntry[] {
  let list: unknown = raw
  if (typeof raw === 'string') {
    if (!raw.trim()) return []
    try {
      list = JSON.parse(raw)
    } catch {
      return []
    }
  }
  if (!Array.isArray(list)) return []
  const out = list.map(asEntry).filter((e): e is HistoryEntry => e !== null)
  AS_HELD.set(out, list)
  return out
}

/** An entry's length in the field. A screenshot kept as a data: link (the
 *  local demo only, which has no such limit) is left out. */
function sizeOf(entry: unknown): number {
  return (
    JSON.stringify(entry, (_, v: unknown) =>
      typeof v === 'string' && v.startsWith('data:') ? '' : v
    ) ?? ''
  ).length
}

/** The list inside its limits. What goes first is the oldest entry with
 *  nothing written on it, then the oldest that only has changes; a note goes
 *  only when there is none of either left. The newest entry always stays. */
function withinLimits(entries: unknown[]): unknown[] {
  const kept = [...entries]
  let size = kept.reduce<number>((n, e) => n + sizeOf(e) + 1, 0)
  while (kept.length > 1 && (kept.length > MAX_ENTRIES || size > MAX_CHARS)) {
    const older = kept.slice(0, -1) as ({
      note?: unknown
      changes?: unknown
    } | null)[]
    const bare = older.findIndex(e => !e?.note && !e?.changes)
    const next = bare < 0 ? older.findIndex(e => !e?.note) : bare
    const [gone] = kept.splice(Math.max(next, 0), 1)
    size -= sizeOf(gone) + 1
  }
  return kept
}

/** An entry as the row held it, for the keys historyOf leaves off. */
function heldEntry(e: unknown): Record<string, unknown> | null {
  return e && typeof e === 'object' && !Array.isArray(e)
    ? (e as Record<string, unknown>)
    : null
}

/** The kinds after which an earlier decision can no longer be undone. */
function settles(did: unknown): boolean {
  return (
    did === 'undo' ||
    did === 'reopen' ||
    (DECIDES as readonly unknown[]).includes(did)
  )
}

/** What the decision an Undo is about to take back had taken off the item
 *  (`had`, see the top of this file), as it was stored. Null when it took
 *  nothing off, or was made before this was kept (31 Dec 2026). */
export function replacedIn(history: HistoryEntry[]): unknown {
  const held: unknown[] = AS_HELD.get(history) ?? history
  const latest = held.map(heldEntry).findLast(e => settles(e?.did))
  return latest?.had ?? null
}

/** The History field's new value: what the row holds plus one entry.
 *  `history` is the list historyOf read from the row: the entries go back
 *  as the row held them (see the top of this file). `email` is the address
 *  of whoever did it, written on the new entry and nowhere else. `had` is
 *  what a decision took off the item, for its Undo; it is left out when
 *  there is no room for it, rather than push an older line out. */
export function withEntry(
  history: HistoryEntry[],
  entry: {
    at: string
    by: string | null
    did: HistoryDid
    fields?: string[]
    weeks?: number
    undid?: Undid | null
    held?: boolean
    suggested?: Suggested | null
    note?: string | null
    to?: string | null
    pictures?: string[]
    changes?: DecidedChange[]
    shown?: string | null
    spot?: { x: number; y: number } | null
    email?: string | null
    had?: object | null
  }
): string {
  let held: unknown[] = AS_HELD.get(history) ?? history
  const next = asEntry(entry)
  if (!next) return JSON.stringify(withinLimits(held))
  if (settles(next.did)) {
    held = held.map(e => {
      const o = heldEntry(e)
      if (!o || !('had' in o)) return e
      return Object.fromEntries(Object.entries(o).filter(([k]) => k !== 'had'))
    })
  }
  const email = cleanEmail(entry.email)
  // The address sits beside the name, as the Mac writes its own.
  const { at, by, ...rest } = next
  const stored = { at, by, ...(email ? { email } : {}), ...rest }
  const all = withinLimits([...held, stored])
  if (entry.had && DECIDES.includes(next.did)) {
    const withHad = [...all.slice(0, -1), { ...stored, had: entry.had }]
    const size = withHad.reduce<number>((n, e) => n + sizeOf(e) + 1, 0)
    if (size <= MAX_CHARS) return JSON.stringify(withHad)
  }
  return JSON.stringify(all)
}

// ─── Reading it back, for the page ──────────────────────────────────────────

/** What a line needs to know of the row it is on. */
export interface HistoryRow {
  id: string
  type: 'Add' | 'Change' | 'Rule'
  source: string
  status: string
  decidedAt: string | null
  /** The decision was a Reject of an addition (queue-reopen.ts). */
  declined: boolean
  /** Set aside with "Review again". */
  reviewAgainOn: string | null
  history: HistoryEntry[]
  /** A change: the proposed fields its Apply wrote, for a decision made
   *  before entries were kept. */
  written: string[]
  /** A change: every field it proposed, so a Reject can say what it
   *  turned down. */
  proposed: string[]
}

/** One line of a listing's history. */
export interface HistoryLine extends HistoryEntry {
  /** The Queue row it happened on. */
  row: string
  type: HistoryRow['type']
  source: string
  /** False for a decision that has no entry: made before 18 Nov 2026, or
   *  outside the page. Its time is the row's Decided at; nobody is named. */
  recorded: boolean
}

// A decision's entry carries the stamp written to Decided at; Airtable may
// hand that back rounded, so the two are matched to within a few seconds.
const SAME_MOMENT_MS = 5000

function sameMoment(a: string, b: string): boolean {
  return Math.abs(Date.parse(a) - Date.parse(b)) <= SAME_MOMENT_MS
}

function isOpenStatus(status: string): boolean {
  return status === 'Pending' || status === 'Failed' || status === 'Revising'
}

/** The entry of the decision that stands on the row now: the Publish, Apply
 *  or Reject its Decided at belongs to, or the "Review again" an
 *  item set aside is waiting out. Null when the row is open, or when its
 *  decision has no entry. */
export function standing(row: HistoryRow): HistoryEntry | null {
  if (isOpenStatus(row.status)) {
    if (!row.reviewAgainOn) return null
    // A note or a picture may have come after it.
    const last = row.history.findLast(
      e => e.did !== 'note' && e.did !== 'fix' && e.did !== 'fable'
    )
    return last?.did === 'later' ? last : null
  }
  const at = row.decidedAt
  if (!at) return null
  for (let i = row.history.length - 1; i >= 0; i--) {
    const e = row.history[i]
    if ((e.did === 'accept' || e.did === 'reject') && sameMoment(e.at, at)) {
      return e
    }
  }
  return null
}

/** Who made the decision that stands; null when nobody is on record. */
export function decidedBy(row: HistoryRow): string | null {
  return standing(row)?.by ?? null
}

/** The row's own lines, oldest first: its entries, and its standing
 *  decision when that has none. */
export function rowLines(row: HistoryRow): HistoryLine[] {
  const base = { row: row.id, type: row.type, source: row.source }
  // A rejected change names the fields it would have changed: the entry
  // itself keeps none, the row's proposal has them.
  const turnedDown =
    row.type === 'Change' && row.proposed.length > 0
      ? { fields: row.proposed.slice(0, MAX_FIELDS) }
      : {}
  const lines: HistoryLine[] = row.history.map(e => ({
    ...e,
    ...(e.did === 'reject' ? turnedDown : {}),
    ...base,
    recorded: true,
  }))
  if (row.decidedAt && !isOpenStatus(row.status) && !standing(row)) {
    const rejected = row.status === 'Rejected' || row.declined
    lines.push({
      at: row.decidedAt,
      by: null,
      did: rejected ? 'reject' : 'accept',
      ...(rejected
        ? turnedDown
        : row.type === 'Change' && row.written.length > 0
          ? { fields: row.written.slice(0, MAX_FIELDS) }
          : {}),
      ...base,
      recorded: false,
    })
  }
  return lines.sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
}

/** How close together one person's edits to the same fields count as one. */
const SAME_EDIT_MS = 10 * 60 * 1000

/** One person editing the same fields again within minutes, as in dragging a
 *  logo about the map until it sits right: one line, the latest. The same
 *  for Fable changing its verdict twice in one chat. */
function sameEdit(newer: HistoryLine, older: HistoryLine): boolean {
  return (
    (newer.did === 'fix' || newer.did === 'flag') &&
    older.did === newer.did &&
    newer.row === older.row &&
    newer.by === older.by &&
    !newer.note &&
    !older.note &&
    (newer.fields ?? []).join() === (older.fields ?? []).join() &&
    Date.parse(newer.at) - Date.parse(older.at) < SAME_EDIT_MS
  )
}

/** Every line on a listing, newest first, from all the Queue rows about
 *  it (each row counted once). */
export function listingLines(rows: HistoryRow[]): HistoryLine[] {
  const seen = new Set<string>()
  const lines: HistoryLine[] = []
  for (const row of rows) {
    if (seen.has(row.id)) continue
    seen.add(row.id)
    lines.push(...rowLines(row))
  }
  lines.sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
  const out: HistoryLine[] = []
  lines.forEach((l, i) => {
    if (i === 0 || !sameEdit(lines[i - 1], l)) out.push(l)
    else out[out.length - 1] = sinceBefore(out[out.length - 1], l)
  })
  return out
}

/** The line that stands for both edits, its changes read from before the
 *  first of them. */
function sinceBefore(newer: HistoryLine, older: HistoryLine): HistoryLine {
  if (!older.changes) return newer
  const was = new Map(older.changes.map(c => [c.field, c]))
  const now = (newer.changes ?? []).map(c => {
    const before = was.get(c.field)
    was.delete(c.field)
    return before ? { ...c, from: before.from } : c
  })
  return { ...newer, changes: [...now, ...was.values()] }
}

/** "Deadline", "Deadline and Location", "Deadline, Location, and URL",
 *  then "Deadline, Location, and 3 more". */
export function nameList(names: string[]): string {
  if (names.length <= 1) return names[0] ?? ''
  if (names.length === 2) return `${names[0]} and ${names[1]}`
  if (names.length === 3) return `${names[0]}, ${names[1]}, and ${names[2]}`
  return `${names[0]}, ${names[1]}, and ${names.length - 2} more`
}

/** Lines whose text already names who did it ("Rob suggested Publish"). */
export function namesItself(line: HistoryEntry): boolean {
  return (
    line.did === 'suggest' ||
    line.did === 'ask' ||
    line.did === 'flag' ||
    line.did === 'unflag'
  )
}

/** The note left on the item without handing it on (Keep here, in the
 *  Note box; Bryce, 15 Dec 2026: "Sometimes I don't want it actually to be
 *  sent to Rob. I want it to be left where it is."): the latest `note`
 *  entry, when it went to nobody. Null when there is none, or when the
 *  latest note handed the item to someone. */
export function keptNote(history: HistoryEntry[]): HistoryEntry | null {
  for (let i = history.length - 1; i >= 0; i--) {
    const e = history[i]
    if (e.did !== 'note') continue
    return e.to || !e.note ? null : e
  }
  return null
}

/** What was said to a teammate about an item before what is on it now. */
export interface Exchange {
  /** The latest note that went to them: a suggestion sent back, or an item
   *  handed to them. */
  back: SentBack | null
  /** Their questions with the answers, oldest first. */
  turns: QuestionTurn[]
}

/** The entries since the last decision that still stands: one undone since
 *  does not count, nor does Review again, after which the item
 *  comes back as it was. */
function thisRound(history: HistoryEntry[]): HistoryEntry[] {
  let undone = 0
  for (let i = history.length - 1; i >= 0; i--) {
    const { did } = history[i]
    if (did === 'undo') undone++
    else if (DECIDES.includes(did)) {
      if (undone > 0) undone--
      else if (did !== 'later') return history.slice(i + 1)
    }
  }
  return history
}

/** What was said to `who` on the item, from its History: the card's own
 *  copy goes when they press Got it or take a suggestion back
 *  (queue-suggest.ts). `before` is the time of the suggestion or question
 *  now on the item, which is no part of what came before it. */
export function exchangeIn(
  history: HistoryEntry[],
  who: string | null,
  before: string | null = null
): Exchange {
  let back: SentBack | null = null
  let asked: HistoryEntry | null = null
  const turns: QuestionTurn[] = []
  if (who === null) return { back, turns }
  const end = before === null ? Infinity : Date.parse(before)
  for (const e of thisRound(history)) {
    if (Date.parse(e.at) >= end) break
    const s = e.suggested
    if (e.did === 'ask') {
      if (e.by === who) asked = e
    } else if (e.did === 'note') {
      if (e.to === who && e.note) back = backFrom(e, who, null)
    } else if (s?.by !== who) {
      continue
    } else if (e.did === 'withdraw') {
      if (s.did === 'ask') asked = null
    } else if (e.did === 'answer') {
      if (asked?.note && e.note) {
        turns.push({
          question: asked.note,
          answer: e.note,
          by: e.by,
          ...withPictures('pictures', asked.pictures),
          ...withPictures('answerPictures', e.pictures),
        })
      }
      asked = null
    } else if (e.did === 'back') {
      if (e.note)
        back = backFrom(e, who, s.did === 'ask' ? null : s.did, s.weeks)
    }
  }
  return { back, turns: trimEarlier(turns) }
}

function backFrom(
  e: HistoryEntry,
  who: string,
  suggested: SuggestDid | null,
  weeks?: number
): SentBack {
  return {
    kind: 'back',
    by: who,
    at: e.at,
    sentBy: e.by,
    note: e.note ?? '',
    suggested,
    ...keptWeeks(weeks),
    reason: null,
    ...withPictures('pictures', e.pictures),
  }
}

/** See lastSaid: one of `back` and `turn` is set. */
export interface LastSaid {
  to: string
  at: string
  back: SentBack | null
  turn: QuestionTurn | null
}

/** The latest thing said to a teammate on an item nothing is on now, and
 *  to whom: an answer they have read, or a note whose suggestion they took
 *  back. Null when there is none. */
export function lastSaid(history: HistoryEntry[]): LastSaid | null {
  const round = thisRound(history)
  for (let i = round.length - 1; i >= 0; i--) {
    const e = round[i]
    if (!e.note) continue
    const to = e.did === 'note' ? e.to : e.suggested?.by
    if (!to || !SAID.includes(e.did)) continue
    const { back, turns } = exchangeIn(round.slice(0, i + 1), to)
    if (e.did !== 'answer') return { to, at: e.at, back, turn: null }
    // An answer whose question was never kept has no turn: nothing to show.
    const turn = turns.at(-1)
    if (turn?.answer === e.note) return { to, at: e.at, back: null, turn }
  }
  return null
}
const SAID: readonly HistoryDid[] = ['answer', 'back', 'note']

/** What a suggestion asked for, in a line's words. */
function suggestedWord(s: Suggested, type: HistoryRow['type']): string {
  return s.did === 'ask' ? 'question' : suggestWord(s.did, type, s.weeks)
}

/** A line as the page says it, whoever did it first: "Rob" "asked Bryce a
 *  question", "Bryce" "rejected it", "Fable" "changed Logo in Rob's chat"
 *  (Rob, 30 Dec 2026: "Rejected · suggested by Rob by Bryce", and "Fable
 *  changed Logo asked by Rob" beside "Rob asked a question", were hard to
 *  tell apart). What was suggested is the line before it. `who` is null when
 *  nobody is on record, and `what` then stands alone. */
export function lineHeading(line: HistoryLine): {
  who: string | null
  what: string
} {
  const text = lineText(line)
  const by = firstName(line.by)
  if (line.did === 'fable') {
    const chat = line.by ? ` in ${by}'s chat` : ''
    return { who: 'Fable', what: text.slice('Fable '.length) + chat }
  }
  if (line.did === 'flag') {
    return { who: 'Fable', what: text.slice('Fable '.length) }
  }
  if (namesItself(line)) return { who: by, what: text.slice(by.length + 1) }
  if (!line.by || line.did === 'live') return { who: null, what: text }
  const what = text
    .replace(/^Flag cleared$/, 'Cleared the flag')
    .replace(/^(Set|Moved|Marked|Brought)(?= (aside|on|as|back)\b)/, '$1 it')
    // One word alone wants its object: "rejected it".
    .replace(/^(\w+)(?=,|$)/, '$1 it')
  return { who: by, what: what[0].toLowerCase() + what.slice(1) }
}

const DECIDES: readonly HistoryDid[] = ['accept', 'reject', 'later', 'delete']

/** What Fable did from the chat: the fields it changed, and what it added
 *  beside them. Two entries of `fields` are not field names (the team's
 *  chat server writes them, ~/Queue airtable_wall.py): "a comment", and "a
 *  new <Table> record (rec…)" for a record it made. */
function fableText(fields: string[]): string {
  const changed: string[] = []
  const added: string[] = []
  for (const f of fields) {
    const made = /^a new (.+) record \(rec[A-Za-z0-9]{14}\)$/.exec(f)
    if (f === 'a comment') added.push(f)
    else if (made) added.push(`a new ${made[1]} record`)
    else changed.push(f)
  }
  if (changed.length === 0 && added.length === 0) {
    return 'Fable changed the listing'
  }
  if (added.length === 0) return `Fable changed ${nameList(changed)}`
  if (changed.length === 0) return `Fable added ${nameList(added)}`
  return `Fable changed ${nameList(changed)}${changed.length > 1 ? ',' : ''} and added ${nameList(added)}`
}

/** What the chat's flag block changes, as the chat's own card calls it. */
function flagNoun(type: HistoryRow['type']): string {
  return type === 'Add' ? 'verdict' : 'flag'
}

/** What a line says happened, in the words the page uses for a decision. */
export function lineText(line: HistoryLine): string {
  const fields = line.fields ?? []
  switch (line.did) {
    case 'accept':
      if (line.type === 'Add' && line.held) {
        return 'Published, to go live after a week’s notice'
      }
      if (line.type === 'Add') return 'Published'
      if (line.type === 'Rule') return 'Applied'
      if (fields.length > 0) return `Changed ${nameList(fields)}`
      return line.source === 'Broom' ? 'Flag cleared' : 'Accepted'
    case 'reject':
      return line.type === 'Change' && fields.length > 0
        ? `Rejected a change to ${nameList(fields)}`
        : 'Rejected'
    case 'later':
      return `Set aside for ${weeksWord(line.weeks)}`
    case 'fix':
      if ([...fields].sort().join() === 'x,y') return 'Moved on the map'
      if (fields.length === 1) {
        const { field, how } = pictureEditOf(fields[0])
        if (how === 'removed') return `Removed ${field}`
        if (how === 'undone') return `Undid the change to ${field}`
      }
      return fields.length > 0 ? `Edited ${nameList(fields)}` : 'Edited'
    case 'fable':
      return fableText(fields)
    case 'reopen':
      return 'Reopened'
    case 'live':
      return 'Went live after a week with no objection'
    case 'delete':
      return 'Deleted'
    case 'wait':
      return 'Marked as waiting on them'
    case 'unwait':
      return 'Stopped waiting on them'
    case 'undo':
      if (line.undid === 'later') return 'Brought back early'
      if (line.undid === 'reject') return 'Undid the reject'
      if (line.undid === 'accept') {
        if (line.type === 'Add') return 'Undid the publish'
        if (line.type === 'Rule') return 'Undid the rule'
        return 'Undid the change'
      }
      return 'Undid the decision'
    case 'suggest':
      return line.suggested && line.suggested.did !== 'ask'
        ? `${firstName(line.by)} suggested ${suggestWord(line.suggested.did, line.type, line.suggested.weeks)}`
        : `${firstName(line.by)} made a suggestion`
    case 'ask':
      return line.type === 'Rule'
        ? `${firstName(line.by)} left a note`
        : `${firstName(line.by)} asked ${CHECKER_NAME} a question`
    case 'flag':
      return `Fable changed the ${flagNoun(line.type)} in ${firstName(line.by)}'s chat`
    case 'unflag':
      return `${firstName(line.by)} put the earlier ${flagNoun(line.type)} back`
    case 'answer':
      return line.suggested
        ? `Answered ${firstName(line.suggested.by)}'s question`
        : 'Answered the question'
    case 'note':
      return line.to
        ? `Sent it to ${firstName(line.to)} with a note`
        : 'Left a note'
    case 'back':
      return line.suggested && line.suggested.did !== 'ask'
        ? `Sent ${firstName(line.suggested.by)}'s suggestion (${suggestWord(line.suggested.did, line.type, line.suggested.weeks)}) back`
        : 'Sent the suggestion back'
    case 'withdraw': {
      const s = line.suggested
      if (!s) return 'Took back a suggestion'
      const what = suggestedWord(s, line.type)
      const word = s.did === 'ask' ? 'question' : `suggestion (${what})`
      return s.by && line.by && s.by !== line.by
        ? `Dismissed ${firstName(s.by)}'s ${word}`
        : `Took back the ${word}`
    }
  }
}
