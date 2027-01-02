/** What came with a teammate's suggestion, for the top of its card (Bryce,
 *  29 Dec 2026): each field they edited, the old value against theirs, and
 *  the pictures and fields they changed through Fable, which the card used
 *  to leave out. And the other way, what the decider changed from theirs
 *  (withListingChanges, listedChanges; Bryce, 31 Dec 2026, on Rob seeing his
 *  changes: "I think it's important for him to learn from"). Pure, for the
 *  tests. */

import { notesLast } from './queue-fields'
import { pictureEditOf, type HistoryEntry } from './queue-history'
import { isPictureField } from './queue-picture'
import { isPinField, pinOn } from './queue-pin'
import { sortValue, SORT_FIELD } from './queue-place'
import { spotOf } from './queue-spot'
import {
  decidedChanges,
  editsPrint,
  effectiveEdits,
  type Decided,
  type DecidedChange,
  type Suggestion,
} from './queue-suggest'

export type SuggestedChange =
  /** Their own edit, old value against new; a picture has neither. */
  | ({ kind: 'edit' } & DecidedChange)
  /** Its place in the page's manual order (the Sort field). */
  | { kind: 'place'; field: string; from: number | null; to: number | null }
  /** Its spot on the Field map (x and y together) or its pin on the
   *  communities map (Latitude and Longitude), when it is theirs: the spot
   *  the site suggested is left out. `how`: picked over that one, or
   *  moved from where the listing was; 'unknown' when that was not recorded. */
  | { kind: 'spot'; field: string; how: 'picked' | 'moved' | 'unknown' }
  /** Fable changed it on the listing, asked by them in the chat. History
   *  keeps the field's name only, so there is no old value. */
  | { kind: 'fable'; field: string; picture: boolean }
  /** A picture they dropped onto the listing, or took off it, themselves. */
  | { kind: 'picture'; field: string; how: 'new' | 'removed' }

/** The fields Fable changed for `by` before they suggested, from the item's
 *  History. Some labels there name no field of the listing ("a comment",
 *  "a new Events record (rec…)", "the page from …"), and a picture swapped
 *  on the item itself is "the proposed Logo" (~/Queue airtable_wall.py). */
export function throughFable(
  history: readonly HistoryEntry[],
  by: string | null,
  at: string
): { field: string; picture: boolean }[] {
  if (by === null) return []
  return fableFields(history.filter(e => e.by === by && e.at < at))
}

function fableFields(
  entries: readonly HistoryEntry[]
): { field: string; picture: boolean }[] {
  const out = new Map<string, boolean>()
  for (const e of entries) {
    if (e.did !== 'fable') continue
    for (const label of e.fields ?? []) {
      const swapped =
        /^the proposed (.+)$/.exec(label) ??
        /^the proposal \(added a picture for (.+)\)$/.exec(label)
      if (swapped) out.set(swapped[1], true)
      else if (!/^(a|an|the|their) /.test(label)) {
        out.set(label, /logo|image/i.test(label))
      }
    }
  }
  return [...out].map(([field, picture]) => ({ field, picture }))
}

/** The pictures `by` changed by hand before they suggested, as each was left:
 *  one put back with Undo is no change. */
export function byHand(
  history: readonly HistoryEntry[],
  by: string | null,
  at: string,
  isPicture: (field: string) => boolean
): { field: string; how: 'new' | 'removed' }[] {
  if (by === null) return []
  return handPictures(
    history.filter(e => e.by === by && e.at < at),
    isPicture
  )
}

function handPictures(
  entries: readonly HistoryEntry[],
  isPicture: (field: string) => boolean
): { field: string; how: 'new' | 'removed' }[] {
  const left = new Map<string, ('new' | 'removed')[]>()
  for (const e of entries) {
    if (e.did !== 'fix') continue
    for (const label of e.fields ?? []) {
      const { field, how } = pictureEditOf(label)
      if (!isPicture(field)) continue
      const steps = left.get(field) ?? []
      if (how === 'undone') steps.pop()
      else steps.push(how)
      left.set(field, steps)
    }
  }
  return [...left].flatMap(([field, steps]) => {
    const how = steps.at(-1)
    return how ? [{ field, how }] : []
  })
}

/** The edits as they sent them. One from before 9 Dec 2026 kept no copy; the
 *  row's own are theirs as long as nobody has touched them since (`edits`,
 *  with the left-out list in). */
export function editsSent(
  fb: Suggestion,
  edits: Record<string, unknown>
): Record<string, unknown> | null {
  if (fb.sentEdits !== undefined) return fb.sentEdits
  return editsPrint(edits) === fb.print.edits ? edits : null
}

/** `base` is what each field held without their edits: the listing's own
 *  value, or the one a change proposes. `isPicture` says which fields hold
 *  a picture. Null when their edits are not known (editsSent): the card
 *  then names the fields. */
export function suggestedChanges(
  fb: Suggestion,
  edits: Record<string, unknown>,
  base: Record<string, unknown>,
  history: readonly HistoryEntry[],
  isPicture: (field: string) => boolean
): SuggestedChange[] | null {
  const theirs = editsSent(fb, edits)
  if (!theirs) return null
  const sent = effectiveEdits(theirs)
  const out: SuggestedChange[] = []
  for (const c of decidedChanges({}, sent, base)) {
    if (c.field === 'x' || c.field === 'y') {
      if (
        fb.did === 'accept' &&
        fb.spot !== 'suggested' &&
        !out.some(x => x.kind === 'spot')
      ) {
        const how = spotOf(base, {}) ? 'moved' : (fb.spot ?? 'unknown')
        out.push({ kind: 'spot', field: 'Spot', how })
      }
    } else if (isPinField(c.field)) {
      if (c.from !== c.to && !out.some(x => x.kind === 'spot')) {
        const how = pinOn(base, {}) ? 'moved' : 'unknown'
        out.push({ kind: 'spot', field: 'Spot', how })
      }
    } else if (c.field === SORT_FIELD) {
      const from = sortValue(base[SORT_FIELD])
      const to = sortValue(sent[SORT_FIELD])
      if (from !== to) out.push({ kind: 'place', field: 'Position', from, to })
    } else if (isPicture(c.field)) {
      out.push({
        kind: 'edit',
        field: c.field,
        from: null,
        to: null,
        picture: true,
      })
    } else if (c.picture || c.from !== c.to) {
      // A number typed in reads the same as the number it was.
      out.push({ kind: 'edit', ...c })
    }
  }
  const hand = byHand(history, fb.by, fb.at, isPicture)
  for (const p of hand) {
    if (!(p.field in sent)) out.push({ kind: 'picture', ...p })
  }
  for (const f of throughFable(history, fb.by, fb.at)) {
    if (f.field in sent || hand.some(p => p.field === f.field)) continue
    out.push({ kind: 'fable', ...f })
  }
  return notesLast(out, c => c.field)
}

/** What these entries changed on the listing itself, past the page's edits:
 *  the pictures, and the fields Fable changed. */
function onListing(entries: readonly HistoryEntry[]): DecidedChange[] {
  const none = { from: null, to: null, fromHistory: true } as const
  const hand = handPictures(entries, isPictureField)
  return [
    ...hand.map(
      ({ field, how }): DecidedChange => ({
        field,
        ...none,
        picture: true,
        ...(how === 'removed' ? { removed: true } : {}),
      })
    ),
    ...fableFields(entries)
      .filter(f => !hand.some(p => p.field === f.field))
      .map(
        ({ field, picture }): DecidedChange => ({
          field,
          ...none,
          ...(picture ? { picture: true } : {}),
          fable: true,
        })
      ),
  ]
}

/** A decided record with what changed on the listing itself since their
 *  suggestion, from the item's History: by the decider before the decision,
 *  and by anyone but its author after it went live. A question, a Reject and
 *  a Delete have none: there is no version of theirs, or nothing went out. */
export function withListingChanges(
  d: Decided,
  history: readonly HistoryEntry[]
): Decided {
  if (d.suggested === 'ask') return d
  if (d.did !== 'accept' && d.did !== 'later') return d
  // By their place in the list: the Mac's times are whole seconds.
  const decision = history.findLastIndex(e => e.did === d.did && e.at === d.at)
  if (decision < 0) return d
  const theirs = history
    .slice(0, decision)
    .findLastIndex(e => e.did === 'suggest' && e.by === d.by)
  const since = history.slice(decision + 1).filter(e => e.by !== d.by)
  const after = (d.did === 'accept' ? onListing(since) : [])
    .filter(c => !d.changes.some(x => x.after && x.field === c.field))
    .map((c): DecidedChange => ({ ...c, after: true }))
  const between = history
    .slice(theirs < 0 ? decision : theirs + 1, decision)
    .filter(e => e.by !== null && e.by === d.decidedBy)
  const before = onListing(between).filter(
    c => ![...d.changes, ...after].some(x => x.field === c.field)
  )
  if (before.length + after.length === 0) return d
  return { ...d, changes: [...d.changes, ...before, ...after] }
}

/** A change as the page lists it. `words` stand in for the two values where
 *  those say nothing or were not kept. */
export type ListedChange = DecidedChange & { words?: string }

/** The decider's changes in the page's own terms: x and y are one spot, as
 *  are Latitude and Longitude, Sort is the position, and Internal notes come
 *  last. */
export function listedChanges(
  changes: readonly DecidedChange[]
): ListedChange[] {
  const out: ListedChange[] = []
  for (const c of changes) {
    if (c.field === 'x' || c.field === 'y' || isPinField(c.field)) {
      if (!out.some(o => o.field === 'Spot')) {
        const words = `${c.from === null && !c.fable ? 'Placed' : 'Moved'} on the map${c.fable ? ', through Fable' : ''}`
        out.push({ ...c, field: 'Spot', words })
      }
    } else if (c.field === SORT_FIELD) {
      const words = c.from === null ? 'Set' : 'Moved'
      out.push({ ...c, field: 'Position', words })
    } else {
      const words = wordsFor(c)
      out.push(words ? { ...c, words } : c)
    }
  }
  return notesLast(out, c => c.field)
}

function wordsFor(c: DecidedChange): string | null {
  if (c.removed) return 'Picture removed'
  if (c.picture) return `A different picture${c.fable ? ', through Fable' : ''}`
  if (c.fable) return 'Changed through Fable'
  // Two empty values are no change: History had no room for them.
  return c.from === null && c.to === null ? 'Changed, too long to show' : null
}
