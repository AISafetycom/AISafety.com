/*
  Notes and history: everything written and done about a listing in the
  Queue, as one timeline, oldest first (Rob, 30 Dec 2026: "It would be
  helpful to have a straightforward way to see all notes/communications
  between team members on a specific queue item", and of the History section
  at the foot: "We want this also to be logical, and to avoid redundancy").

  The lines are the History field's (queue-history.ts), from every Queue
  item about the listing. A line somebody wrote carries their words whole; a
  line that only says what was done is quiet between them, so a send-back,
  what Fable then changed and the new suggestion read in the order they
  happened. The card at the top of an item (queue-suggest.ts) shows the
  latest exchange already, so the timeline opens by itself only when it has
  words the card does not (saysMore).

  Nothing new is stored. Dependency-free, so it can be tested alone.
*/

import {
  exchangeIn,
  keptNote,
  lastSaid,
  listingLines,
  standing,
  type HistoryDid,
  type HistoryLine,
  type HistoryRow,
} from './queue-history'
import { sentBackNote, type ForBryce } from './queue-suggest'

/** What the timeline reads of an item: its History, what is on its card,
 *  and why it was rejected (null where the page says so elsewhere). */
export interface TimelineRow extends HistoryRow {
  forBryce?: ForBryce | null
  rejectReason?: string | null
}

export interface TimelineLine extends HistoryLine {
  /** Somebody wrote something here that is not on record: a question or an
   *  answer from before 22 Dec 2026, when History began to keep them. */
  lost?: true
}

/** The kinds that are always something a person wrote. */
const WRITTEN: readonly HistoryDid[] = ['ask', 'answer', 'note', 'back']

/** The words the card still holds for the entry written at `at`, for one
 *  whose History line kept none. */
function onCard(fb: ForBryce | null | undefined, at: string): string | null {
  if (!fb) return null
  if (fb.kind === 'ask') {
    if (fb.at === at) return fb.question
    return fb.answeredAt === at ? fb.answer : null
  }
  return fb.kind === 'suggest' && fb.at === at ? fb.reason : null
}

/** Whether a line has something somebody wrote, or once did. */
export function hasWords(line: TimelineLine): boolean {
  return Boolean(line.note || line.lost || line.pictures?.length)
}

/** Every line about a listing, oldest first, from all the Queue items about
 *  it (each counted once). A Reject that stands says why, unless somebody
 *  has said it already. */
export function timeline(rows: readonly TimelineRow[]): TimelineLine[] {
  const byId = new Map(rows.map(r => [r.id, r]))
  const lines = listingLines([...byId.values()])
    // Sorted, not reversed: two entries of one moment stay as they were made.
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
    .map((line): TimelineLine => {
      const note = line.note ?? onCard(byId.get(line.row)?.forBryce, line.at)
      if (note) return { ...line, note }
      const lost = WRITTEN.includes(line.did) && !line.pictures?.length
      return lost ? { ...line, lost: true } : line
    })
  const said = new Set(lines.map(l => `${l.row}/${l.note?.trim()}`))
  return lines.map(line => {
    if (line.did !== 'reject' || line.note) return line
    const row = byId.get(line.row)
    const why = row?.rejectReason?.trim()
    if (!row || !why || said.has(`${row.id}/${why}`)) return line
    // A line made up from the row itself has no entry to stand.
    const stands = !line.recorded || standing(row)?.at === line.at
    return stands ? { ...line, note: why } : line
  })
}

/** The words and pictures the card at the top of an item shows already
 *  (ForBryceCard, QueueAdmin.tsx). `waits`: the item is still to be decided,
 *  now or later, when the last thing said stays in sight with nothing on
 *  the card. */
export function cardWords(row: TimelineRow, waits: boolean): Set<string> {
  const { forBryce: fb, history } = row
  const words: Array<string | null | undefined> = []
  const add = (
    said:
      | {
          note?: string | null
          question?: string | null
          answer?: string | null
          pictures?: string[]
          answerPictures?: string[]
        }
      | null
      | undefined
  ) => {
    if (!said) return
    words.push(said.note, said.question, said.answer)
    words.push(...(said.pictures ?? []), ...(said.answerPictures ?? []))
  }
  if (!fb) {
    if (waits) {
      const last = lastSaid(history)
      add(last?.back)
      add(last?.turn)
      add(keptNote(history))
    }
  } else {
    add(fb)
    if (fb.kind !== 'decided') words.push('reason' in fb ? fb.reason : null)
    else if (fb.did === 'reject' && fb.suggested !== 'reject') {
      words.push(fb.reason)
    }
    const before = exchangeIn(history, fb.by, fb.at)
    if (fb.kind === 'suggest') {
      add(fb.asked ?? before.turns.at(-1))
      add(fb.sentBack ?? sentBackNote(before.back))
    } else if (fb.kind === 'ask') {
      const back = fb.back ?? before.back
      add(back)
      words.push(back?.reason)
      for (const turn of fb.earlier?.length ? fb.earlier : before.turns) {
        add(turn)
      }
    }
  }
  return new Set(words.flatMap(w => (w?.trim() ? [w.trim()] : [])))
}

/** Whether the timeline has words the card does not show. */
export function saysMore(
  lines: readonly TimelineLine[],
  card: ReadonlySet<string>
): boolean {
  return lines.some(
    l =>
      l.lost ||
      [l.note, ...(l.pictures ?? [])].some(w => w && !card.has(w.trim()))
  )
}
