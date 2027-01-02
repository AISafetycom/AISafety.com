/*
  "Bryce checks first" (27 November 2026): a new teammate works the Queue
  with the 'suggest' grant (access.ts). Their Publish or Apply, Reject,
  Delete and Review again change nothing live: each saves a
  suggestion on the row, and someone with full Queue edit confirms it with
  the usual key or button, changes it first, or decides differently. They
  can also ask a question on any item ("Ask Bryce"), decided ones included,
  which someone with full edit answers on the card.

  Since 30 Dec 2026 a teammate can also decide changes themselves, and make
  a suggestion only on additions and on the changes they tick (the 'choose'
  grant, queue-check.ts). A suggestion is the same whichever grant it came
  from.

  Both live in one field of the Queue row, For Bryce (fldWFnmC0u06GNC6B,
  queue.ts), as JSON: a suggestion or a question, never both. Its own field
  rather than a key in the Proposal, so no bot that rewrites the Proposal
  can wipe one. A suggestion leaves the row Pending with no Decided at, so
  none of the Mac's decision steps run on it (reply drafts, declines,
  deletions, rule teaching): they key on a real decision. Deciding the item
  clears the field in the same write, and the History line keeps both names
  (queue-history.ts, `suggested`).

  A change to the item after the suggestion stops nobody deciding it. Until
  22 Dec 2026 a decision was refused once when the verdict, the proposed
  changes, the edits or the reply draft were not as the suggester had left
  them, even when the page already showed them as they were now (Bryce, on
  "Reject failed · The reply draft changed after Rob suggested Reject":
  "Surely the listing should be just updated, meaning that when I get to
  it, it's up to date, and so no failure ever happens"). The page now reads
  an item again as it is opened and while it is open (queue-fresh.ts), and
  only what would go live unseen is held back: a Publish or Apply on a
  listing, changes or edits the page had not shown (queue-shown.ts), or on
  an item whose suggestion the page had not shown yet, whose edits the
  press would write over (requireSuggestionSeen).

  A suggestion keeps a fingerprint of what it was made on (`print`), which
  tells whether the row's edits and reply draft are still the suggester's
  own (theirEdits and theirReply in queue.ts). A copied picture's link,
  which the Mac renews every two hours or so, is no part of it.

  When someone with full edit decides an item that carries a teammate's
  suggestion or question, the field is not simply cleared: it takes a
  `decided` record for that teammate (Bryce, 9 Dec 2026: "Rob should see
  what changes I made before publishing … he definitely needs to know what
  the decision is … I should be able to write a note to him, because he
  needs to learn from my decisions"). It says what was decided against
  what they suggested, every field, reply draft, reason or decline text
  the decider changed from theirs (each with their value and the decided
  one), and the decider's note. A suggestion keeps what its author sent
  (`sentEdits`, `sentReply`) for that comparison, since the decider's own
  edits go onto the row's Edits before they decide. A field fixed from
  Done today while the record is still unread joins it, marked `after`.
  A picture they changed, or a field Fable changed for them, goes straight
  onto the listing and is on none of the edits compared, so those are read
  from the item's History each time (withListingChanges,
  queue-changed-by.ts; 31 Dec 2026: a Publish with a new logo told Rob
  "nothing changed"). Got it clears the record, and the changes stay on the
  decision's History line.
  It waits at the top of its teammate's list until they press Got it, which
  clears the field. It is settled, not waiting: no bot holds the row for it
  (the Mac's FOR_BRYCE_DONE_KINDS, ~/Queue queue_lib.py, and
  airtable_wall.py).

  An Undo puts the suggestion or question the decision took off back on the
  item, just as it was, in place of the `decided` record (Bryce, 31 Dec
  2026: "When I undid this, it lost Rob's suggestion"). The decision's
  History entry keeps it for that (`had`, queue-history.ts), so it comes
  back after a Got it too; putBackOnUndo says when.

  Someone with full edit can also send a suggestion back to its author
  instead of deciding it, with a note on what to change (`back`, SentBack;
  Bryce, 11 Dec 2026: "What's the best way to send this back to Rob to
  change it?"). Nothing is decided and nothing changes on the site: the
  item stays open with the author's edits on it and is theirs again. It
  heads their list ("From Bryce") with the note until they suggest again or
  ask, and either takes its place (a new suggestion keeps the note, as
  `sentBack`, so the one deciding it sees what they had asked for). On the
  sender's list it waits folded at the foot ("With Rob"). Like `decided`
  it is settled for the Mac: nothing waits for Bryce on the row.

  The same record hands an item nobody has suggested on to a teammate,
  with a note ("Note for Rob", Z; Bryce, 14 Dec 2026: "I want to be able
  to add a note to some of these for Rob"). It is a send-back with no
  suggestion behind it (`suggested` null) and goes the same way: it heads
  their list with the note until they suggest or ask, and waits folded in
  the sender's. So the Mac reads it as settled with no change of its own.
  A decision on it before they act clears it, with no record for them:
  there was no suggestion of theirs to tell them about.

  Fable hands one back the same way (`sentBy` "Fable", 22 Dec 2026), once
  the rule an item waited on is in or was turned down (the Mac's
  rule_followup.py; Bryce, on Rob having to notice it himself: "This seems
  not ideal"). A logo the item proposes is redone before the note arrives.
  Where only the chat can do the rest, the note carries the message that
  asks for it (`ask`), which a button on the card sends.

  A question asked on a sent-back item is a reply to the note, and one
  asked on an answered question is a follow-up (Rob, 11 Dec 2026: "I
  cannot respond to his message … can we make it so we can continue the
  conversation?"). Either keeps what came before it: the send-back whole
  (`back`) and the earlier questions with their answers (`earlier`), so
  both sides read the exchange on the card. The send-back still stands
  through all of it (standingBack): the answered question stays in "From
  Bryce" with no Got it, taking the question back puts the send-back in
  its place again, and the suggestion that ends it keeps the note.

  Got it on an answer clears the field, and so does taking back a
  suggestion, so the next suggestion or question starts with none of this
  on it. The card then reads what was said from the item's History
  (exchangeIn, queue-history.ts; Bryce, 22 Dec 2026, on an answer of his
  that Rob had read before suggesting: "the note should be still visible").

  Screenshots pasted into a note, a question or an answer (15 Dec 2026)
  ride on the same records as links, `pictures` beside the words and
  `answerPictures` beside an answer (queue-note-pictures.ts). Each is left
  out when there are none, so a record without one reads as before.

  Dependency-free, so the page and the server share it.
*/

import { CHECKER_NAME } from './access'
import { keptWeeks, weeksWord } from './queue-later'
import { LEFT_OUT_KEY } from './queue-left-out'
import { withPictures } from './queue-note-pictures'
import { copiedPicture } from './queue-prepared'

export { CHECKER_NAME }

/** Who a note from the Mac's bots is from (rule_followup.py, FROM). */
export const FABLE = 'Fable'

/** What a suggestion would do once confirmed: the decision it stands for. */
export type SuggestDid = 'accept' | 'reject' | 'delete' | 'later'
export const SUGGEST_DIDS: readonly SuggestDid[] = [
  'accept',
  'reject',
  'delete',
  'later',
]

/** The parts of a row a suggestion was made on, each as a short hash. */
export interface Print {
  verdict: string
  changes: string
  target: string
  edits: string
  reply: string
}
const PRINT_KEYS: readonly (keyof Print)[] = [
  'verdict',
  'changes',
  'target',
  'edits',
  'reply',
]

export interface Suggestion {
  kind: 'suggest'
  /** The suggester's name, as the History keeps it. */
  by: string | null
  /** When, ISO. The page sends it back with Confirm. */
  at: string
  did: SuggestDid
  /** Review again: in how many weeks. Absent = one (queue-later.ts). */
  weeks?: number
  /** Why: the reject reason, or a note with another call. */
  reason: string | null
  /** Reject: what they wrote in their note box, beside the reason (which
   *  fills in the decider's own Reject). Absent when they wrote none. */
  note?: string
  /** Reject: the decline text as their page showed it. */
  rejectReply: string | null
  /** Accept of a change: proposed fields Fable had already changed on the
   *  record, which Accept leaves as they are. */
  keep: string[]
  /** Accept of a rule that brings wording for the public listing policy:
   *  what they chose for it. */
  publicChoice: 'apply' | 'internal' | null
  /** The fields their edits set, for the card. */
  edited: string[]
  print: Print
  /** Their question this suggestion took the place of, with its answer
   *  and the screenshots that came with each (queue-note-pictures.ts). */
  asked: {
    question: string
    answer: string | null
    by: string | null
    pictures?: string[]
    answerPictures?: string[]
  } | null
  /** The edits they sent with it, as the row kept them (the left-out list
   *  under its key included): what a decision is compared with, since the
   *  decider's own edits go onto the row before they decide. Absent on a
   *  suggestion from before 9 Dec 2026, and null when too big to keep. */
  sentEdits?: Record<string, unknown> | null
  /** Publish of a /map addition: whether its x and y are the spot the site
   *  suggested, or one they picked. Absent when not recorded (before 29 Dec
   *  2026). */
  spot?: 'suggested' | 'picked'
  /** The reply draft as they sent it; absent or null as sentEdits. */
  sentReply?: string | null
  /** The send-back this suggestion answers: the note that came with it,
   *  and who sent it. Absent or null when it answers none. */
  sentBack?: SentBackNote | null
}

/** What a suggestion keeps of the send-back it answers. `handed` when it
 *  was a note on an item they had not suggested on yet (Note for Rob). */
export interface SentBackNote {
  note: string
  by: string | null
  handed?: true
  /** Screenshots that came with the note (queue-note-pictures.ts). */
  pictures?: string[]
}

export interface Question {
  kind: 'ask'
  by: string | null
  at: string
  question: string
  /** Set by 'answer'; the item is then theirs again, with the answer. */
  answer: string | null
  answeredBy: string | null
  answeredAt: string | null
  /** Screenshots pasted with the question, and with the answer
   *  (queue-note-pictures.ts). Absent when there are none. */
  pictures?: string[]
  answerPictures?: string[]
  /** The send-back this question replies to, as it was (see the top of
   *  this file). Absent or null when it replies to none. */
  back?: SentBack | null
  /** The earlier questions of the same exchange with their answers,
   *  oldest first. Absent when this is the first. */
  earlier?: QuestionTurn[]
}

/** An earlier question of an exchange, and the answer it got. */
export interface QuestionTurn {
  question: string
  answer: string
  /** Who answered. */
  by: string | null
  /** As on a Question. */
  pictures?: string[]
  answerPictures?: string[]
}

/** One thing the decider changed from what the teammate sent: a field of
 *  the listing, or "Reply draft", "Reject reason" or "Decline text". Each
 *  value as the page shows it (null = empty). */
export interface DecidedChange {
  field: string
  /** Theirs. */
  from: string | null
  /** As decided. */
  to: string | null
  /** A picture: the values are left out, the card says it changed. */
  picture?: boolean
  /** Changed after the decision, from Done today (fixItem). */
  after?: boolean
  /** Read from the item's History (withListingChanges), never stored: a
   *  picture, or a field Fable changed (`fable`), with no values kept.
   *  `removed`: the picture was taken off. */
  fromHistory?: true
  fable?: true
  removed?: true
}

/** A decision on a teammate's suggestion or question, waiting for them to
 *  read it (see the top of this file). */
export interface Decided {
  kind: 'decided'
  /** Whose suggestion or question it settled: who it is for. */
  by: string | null
  /** When it was decided, ISO. */
  at: string
  decidedBy: string | null
  did: SuggestDid
  /** Set aside: for how many weeks. Absent = one (queue-later.ts). */
  weeks?: number
  /** What they suggested, or 'ask' for a question. */
  suggested: SuggestDid | 'ask'
  /** A suggested Review again: in how many weeks. Absent = one. */
  suggestedWeeks?: number
  /** Their question, and its answer if it had one. */
  question: string | null
  answer: string | null
  /** The decider's word to them. */
  note: string | null
  /** A Reject's reason as decided. */
  reason: string | null
  changes: DecidedChange[]
}

/** A suggestion sent back to its author to change, with a note (see the
 *  top of this file): the item is theirs again. Or an item handed to a
 *  teammate with a note, with no suggestion behind it (`suggested` null). */
export interface SentBack {
  kind: 'back'
  /** Whose suggestion it was, or who the note is for: who it is for. */
  by: string | null
  /** When it was sent back, ISO. */
  at: string
  sentBy: string | null
  /** What to change, or what the note says. */
  note: string
  /** Their suggestion as it was: its call and their reason. Null on a
   *  note handed to them (handedNote). */
  suggested: SuggestDid | null
  /** A suggested Review again: in how many weeks. Absent = one. */
  weeks?: number
  reason: string | null
  /** Screenshots that came with the note (queue-note-pictures.ts). */
  pictures?: string[]
  /** On a note from Fable (the rule the item waited on is in): what the
   *  card's "Ask Fable to carry on" button sends to the chat. */
  ask?: string
}

/** A note handed to a teammate on an item they had not suggested on
 *  (Note for Rob, see the top of this file), not a suggestion sent back. */
export function handedNote(
  fb: ForBryce | null | undefined
): fb is SentBack & { suggested: null } {
  return fb?.kind === 'back' && fb.suggested === null
}

export type ForBryce = Suggestion | Question | Decided | SentBack

export const MAX_TEXT = 5000
const MAX_NAME = 100
const MAX_FIELDS = 50
/** A decided record's limits: each value shown, the changes kept, and a
 *  suggestion's copy of its edits (JSON), all far inside the 100,000
 *  characters Airtable keeps in the field. */
export const MAX_SHOWN = 2000
const MAX_CHANGES = 20
export const MAX_SENT_EDITS = 30000
/** An exchange's limits: the earlier questions kept, and the characters
 *  they may hold between them. The oldest go first. */
const MAX_EARLIER = 6
const MAX_EARLIER_TEXT = 30000

function text(v: unknown, cap = MAX_TEXT): string | null {
  if (typeof v !== 'string') return null
  const t = v.trim().slice(0, cap)
  return t || null
}

function when(v: unknown): string | null {
  const t = text(v, 40)
  return t && Number.isFinite(Date.parse(t)) ? t : null
}

function names(v: unknown): string[] {
  if (!Array.isArray(v)) return []
  const out: string[] = []
  for (const x of v) {
    const n = text(x, MAX_NAME)
    if (n && !out.includes(n)) out.push(n)
    if (out.length >= MAX_FIELDS) break
  }
  return out
}

/** A fingerprint as stored or as a page sent it back; null when it is not
 *  one. */
export function parsePrint(v: unknown): Print | null {
  if (!v || typeof v !== 'object') return null
  const o = v as Record<string, unknown>
  const out = {} as Print
  for (const k of PRINT_KEYS) {
    if (typeof o[k] !== 'string') return null
    out[k] = o[k] as string
  }
  return out
}

/** The For Bryce field as a suggestion or a question; null when empty or
 *  unreadable (a hand edit), which the page then simply does not show. */
export function forBryceOf(raw: unknown): ForBryce | null {
  let o: unknown = raw
  if (typeof raw === 'string') {
    if (!raw.trim()) return null
    try {
      o = JSON.parse(raw)
    } catch {
      return null
    }
  }
  if (!o || typeof o !== 'object' || Array.isArray(o)) return null
  const r = o as Record<string, unknown>
  const at = when(r.at)
  if (!at) return null
  const by = text(r.by, MAX_NAME)
  if (r.kind === 'suggest') {
    const did = r.did as SuggestDid
    const print = parsePrint(r.print)
    if (!SUGGEST_DIDS.includes(did) || !print) return null
    const asked =
      r.asked && typeof r.asked === 'object'
        ? (r.asked as Record<string, unknown>)
        : null
    const question = asked ? text(asked.question) : null
    const note = did === 'reject' ? text(r.note) : null
    return {
      kind: 'suggest',
      by,
      at,
      did,
      ...(did === 'later' ? keptWeeks(r.weeks) : {}),
      reason: text(r.reason),
      ...(note ? { note } : {}),
      rejectReply: text(r.rejectReply),
      keep: names(r.keep),
      publicChoice:
        r.publicChoice === 'apply' || r.publicChoice === 'internal'
          ? r.publicChoice
          : null,
      edited: names(r.edited),
      print,
      asked:
        asked && question
          ? {
              question,
              answer: text(asked.answer),
              by: text(asked.by, MAX_NAME),
              ...withPictures('pictures', asked.pictures),
              ...withPictures('answerPictures', asked.answerPictures),
            }
          : null,
      ...('sentEdits' in r
        ? {
            sentEdits:
              r.sentEdits &&
              typeof r.sentEdits === 'object' &&
              !Array.isArray(r.sentEdits)
                ? (r.sentEdits as Record<string, unknown>)
                : null,
          }
        : {}),
      ...(r.spot === 'suggested' || r.spot === 'picked'
        ? { spot: r.spot }
        : {}),
      ...('sentReply' in r ? { sentReply: text(r.sentReply) } : {}),
      ...('sentBack' in r ? { sentBack: sentBackOf(r.sentBack) } : {}),
    }
  }
  if (r.kind === 'back') return backOf(r, by, at)
  if (r.kind === 'decided') {
    const did = r.did as SuggestDid
    const suggested = r.suggested as SuggestDid | 'ask'
    if (!SUGGEST_DIDS.includes(did)) return null
    if (suggested !== 'ask' && !SUGGEST_DIDS.includes(suggested)) return null
    const theirs = keptWeeks(r.suggestedWeeks).weeks
    return {
      kind: 'decided',
      by,
      at,
      decidedBy: text(r.decidedBy, MAX_NAME),
      did,
      ...(did === 'later' ? keptWeeks(r.weeks) : {}),
      suggested,
      ...(suggested === 'later' && theirs ? { suggestedWeeks: theirs } : {}),
      question: text(r.question),
      answer: text(r.answer),
      note: text(r.note),
      reason: text(r.reason),
      changes: decidedChangesOf(r.changes),
    }
  }
  if (r.kind === 'ask') {
    const question = text(r.question)
    if (!question) return null
    const answer = text(r.answer)
    return {
      kind: 'ask',
      by,
      at,
      question,
      answer,
      answeredBy: answer ? text(r.answeredBy, MAX_NAME) : null,
      answeredAt: answer ? when(r.answeredAt) : null,
      ...withPictures('pictures', r.pictures),
      ...(answer ? withPictures('answerPictures', r.answerPictures) : {}),
      ...('back' in r ? { back: questionBackOf(r.back) } : {}),
      ...('earlier' in r ? { earlier: earlierOf(r.earlier) } : {}),
    }
  }
  return null
}

/** A send-back as stored, its author and time read already. */
function backOf(
  r: Record<string, unknown>,
  by: string | null,
  at: string
): SentBack | null {
  const note = text(r.note)
  // Null (or absent) on a note handed to them with no suggestion behind it.
  const suggested =
    r.suggested === null || r.suggested === undefined
      ? null
      : (r.suggested as SuggestDid)
  if (!note) return null
  if (suggested !== null && !SUGGEST_DIDS.includes(suggested)) return null
  return {
    kind: 'back',
    by,
    at,
    sentBy: text(r.sentBy, MAX_NAME),
    note,
    suggested,
    ...(suggested === 'later' ? keptWeeks(r.weeks) : {}),
    reason: text(r.reason),
    ...withPictures('pictures', r.pictures),
    ...(text(r.ask) ? { ask: text(r.ask) as string } : {}),
  }
}

/** A question's `back` as stored; null when it is not a send-back. */
function questionBackOf(v: unknown): SentBack | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null
  const o = v as Record<string, unknown>
  const at = when(o.at)
  if (o.kind !== 'back' || !at) return null
  return backOf(o, text(o.by, MAX_NAME), at)
}

/** A question's `earlier` as stored: the turns that read, inside the
 *  limits. */
function earlierOf(v: unknown): QuestionTurn[] {
  if (!Array.isArray(v)) return []
  const out: QuestionTurn[] = []
  for (const x of v) {
    if (!x || typeof x !== 'object' || Array.isArray(x)) continue
    const o = x as Record<string, unknown>
    const question = text(o.question)
    const answer = text(o.answer)
    if (question && answer) {
      out.push({
        question,
        answer,
        by: text(o.by, MAX_NAME),
        ...withPictures('pictures', o.pictures),
        ...withPictures('answerPictures', o.answerPictures),
      })
    }
  }
  return trimEarlier(out)
}

/** The newest turns that fit the limits. */
export function trimEarlier(turns: QuestionTurn[]): QuestionTurn[] {
  let kept = turns.slice(-MAX_EARLIER)
  const size = (t: QuestionTurn[]) =>
    t.reduce((n, x) => n + x.question.length + x.answer.length, 0)
  while (kept.length > 1 && size(kept) > MAX_EARLIER_TEXT) kept = kept.slice(1)
  return kept
}

/** What a new question from `by` keeps of what is on the item (see the top
 *  of this file): the send-back it replies to, and the earlier questions
 *  of the exchange with their answers. Only their own exchange is
 *  continued; anything else on the item gives nothing. */
export function exchangeBefore(
  fb: ForBryce | null | undefined,
  by: string | null
): { back?: SentBack; earlier?: QuestionTurn[] } {
  if (!fb || fb.by === null || fb.by !== by) return {}
  if (fb.kind === 'back') return { back: fb }
  if (fb.kind !== 'ask') return {}
  const earlier = trimEarlier([
    ...(fb.earlier ?? []),
    ...(fb.answer
      ? [
          {
            question: fb.question,
            answer: fb.answer,
            by: fb.answeredBy,
            ...withPictures('pictures', fb.pictures),
            ...withPictures('answerPictures', fb.answerPictures),
          },
        ]
      : []),
  ])
  return {
    ...(fb.back ? { back: fb.back } : {}),
    ...(earlier.length ? { earlier } : {}),
  }
}

/** The send-back that still stands on an item: the record itself, or the
 *  one a question about it replies to. It is with its author while this
 *  is set and nothing waits (isWaiting); a question waiting on it is with
 *  Bryce. */
export function standingBack(fb: ForBryce | null | undefined): SentBack | null {
  if (fb?.kind === 'back') return fb
  if (fb?.kind === 'ask') return fb.back ?? null
  return null
}

/** A send-back as the suggestion that answers it keeps it. */
export function sentBackNote(back: SentBack | null): SentBackNote | null {
  if (!back) return null
  return {
    note: back.note,
    by: back.sentBy,
    ...(back.suggested === null ? { handed: true as const } : {}),
    ...withPictures('pictures', back.pictures),
  }
}

/** A suggestion's `sentBack` as stored; null when it is not one. */
function sentBackOf(v: unknown): SentBackNote | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null
  const o = v as Record<string, unknown>
  const note = text(o.note)
  if (!note) return null
  return {
    note,
    by: text(o.by, MAX_NAME),
    ...(o.handed === true ? { handed: true as const } : {}),
    ...withPictures('pictures', o.pictures),
  }
}

/** Still waiting for someone with full edit: any suggestion, or a question
 *  with no answer yet. An answered question is the asker's again, and so
 *  is a suggestion sent back. */
export function isWaiting(fb: ForBryce | null | undefined): boolean {
  if (!fb) return false
  return fb.kind === 'suggest' || (fb.kind === 'ask' && fb.answer === null)
}

/** The suggestion still waiting, when there is one. */
export function openSuggestion(
  fb: ForBryce | null | undefined
): Suggestion | null {
  return fb?.kind === 'suggest' ? fb : null
}

/** The time of the suggestion waiting on an item, or null: what the page
 *  notes on a draft it makes from the row, so a draft made before this
 *  suggestion (or on another one) is known for what it is. */
export function suggestionAt(fb: ForBryce | null | undefined): string | null {
  return openSuggestion(fb)?.at ?? null
}

/** The page's drafts made on another suggestion than the one now on their
 *  item, or on none: they hold the edits the page had before, not the ones
 *  the suggestion was made with, so the page makes them again from the row
 *  and a confirm sends what the card shows. A draft whose decision is on
 *  its way is left alone, and so is one whose item the page no longer
 *  lists. */
export function staleDrafts(
  drafts: Record<string, { seed: string | null; busy: boolean }>,
  items: readonly { id: string; forBryce?: ForBryce | null }[]
): string[] {
  const byId = new Map(items.map(i => [i.id, i]))
  const out: string[] = []
  for (const [id, d] of Object.entries(drafts)) {
    const item = byId.get(id)
    if (!item || d.busy) continue
    if (d.seed !== suggestionAt(item.forBryce)) out.push(id)
  }
  return out
}

// ─── The fingerprint ────────────────────────────────────────────────────────

/** JSON with every object's keys in order, so the same value always reads
 *  the same however it was written. */
export function stableJson(v: unknown): string {
  if (v === undefined) return 'null'
  if (v === null || typeof v !== 'object') return JSON.stringify(v)
  if (Array.isArray(v)) return `[${v.map(stableJson).join(',')}]`
  const o = v as Record<string, unknown>
  return `{${Object.keys(o)
    .filter(k => o[k] !== undefined)
    .sort()
    .map(k => `${JSON.stringify(k)}:${stableJson(o[k])}`)
    .join(',')}}`
}

/** A short hash of a value (FNV-1a, 32 bits): enough to tell one version
 *  of a field from the next, which is all it is for. */
export function hashOf(v: unknown): string {
  const s = stableJson(v)
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0).toString(16).padStart(8, '0')
}

function blank(v: unknown): unknown {
  return v === undefined ||
    v === '' ||
    (v !== null &&
      typeof v === 'object' &&
      !Array.isArray(v) &&
      Object.keys(v).length === 0)
    ? null
    : v
}

/** The Edits part of a fingerprint: the row's Edits as stored (an empty
 *  one reads the same as none). */
export function editsPrint(edits: unknown): string {
  return hashOf(blank(edits))
}

/** The Reply draft part of a fingerprint. */
export function replyPrint(reply: unknown): string {
  return hashOf(typeof reply === 'string' ? reply.trim() || null : null)
}

/** The Changes part of a fingerprint: the Proposal's changes, each as it
 *  is except a picture copied from a record, taken with its `to` as null
 *  (copiedPicture: its link is renewed while the item waits, and
 *  `copy_from` says which picture it is). A list with no such change
 *  hashes as it always did. */
function changesValue(changes: unknown): unknown {
  if (!Array.isArray(changes)) return changes
  return changes.map(c =>
    copiedPicture(c) ? { ...(c as object), to: null } : c
  )
}

/** The fingerprint from the row's own values: the verdict, the proposed
 *  changes as the Proposal holds them (not the prepared pictures, whose
 *  links Airtable renews on every read, nor a copied picture's link:
 *  changesValue), the target, the Edits and the Reply draft. */
export function makePrint(parts: {
  verdict: unknown
  changes: unknown
  table: unknown
  record: unknown
  edits: unknown
  reply: unknown
}): Print {
  return {
    verdict: hashOf(blank(parts.verdict)),
    changes: hashOf(blank(changesValue(parts.changes))),
    target: hashOf(`${parts.table ?? ''}/${parts.record ?? ''}`),
    edits: editsPrint(parts.edits),
    reply: replyPrint(parts.reply),
  }
}

/** The parts that differ between two fingerprints, in a fixed order. */
export function printDiff(a: Print, b: Print): (keyof Print)[] {
  return PRINT_KEYS.filter(k => a[k] !== b[k])
}

// ─── Words for the page ─────────────────────────────────────────────────────

/** A suggestion's call in the page's button words: Publish, Apply, Reject,
 *  Delete, Review again in a week (or in as many as `weeks`). */
export function suggestWord(
  did: SuggestDid,
  type: 'Add' | 'Change' | 'Rule',
  weeks?: number
): string {
  switch (did) {
    case 'accept':
      return type === 'Add' ? 'Publish' : 'Apply'
    case 'reject':
      return 'Reject'
    case 'delete':
      return 'Delete'
    case 'later':
      return `Review again in ${weeksWord(weeks)}`
  }
}

/** A suggestion's colour, as a Fable verdict's: go (Publish, Apply), no
 *  (Reject, Delete), or later (Review again). So a suggested
 *  Reject never looks like a suggested Apply (Bryce, 9 Dec 2026). */
export function suggestTone(did: SuggestDid): 'go' | 'no' | 'later' {
  if (did === 'accept') return 'go'
  if (did === 'later') return 'later'
  return 'no'
}

/** The first word of a name ("Rob" for "Rob Grayson"), or the part of an
 *  email before the @; "Someone" when there is none. */
export function firstName(name: string | null | undefined): string {
  const t = (name ?? '').trim()
  if (!t) return 'Someone'
  const word = t.split(/\s+/)[0]
  return word.includes('@') ? word.split('@')[0] : word
}

/** The From section's label, from whoever is waiting in it: "From Rob",
 *  "From Rob and Sam", "From Rob, Sam, and Ana". */
export function fromLabel(by: (string | null)[], lead = 'From'): string {
  const first: string[] = []
  for (const b of by) {
    const n = firstName(b)
    if (!first.includes(n)) first.push(n)
  }
  if (first.length === 0) return `${lead} the team`
  if (first.length === 1) return `${lead} ${first[0]}`
  if (first.length === 2) return `${lead} ${first[0]} and ${first[1]}`
  return `${lead} ${first.slice(0, -1).join(', ')}, and ${first[first.length - 1]}`
}

/** The section of what was sent back, by whom it is with: "With Rob". */
export function withLabel(by: (string | null)[]): string {
  return fromLabel(by, 'With')
}

/** The section of what came back to a teammate, by who sent it: Bryce, or
 *  Fable with a note of its own ("From Bryce and Fable"). */
export function backLabel(fbs: (ForBryce | null | undefined)[]): string {
  const fable = (fb: ForBryce | null | undefined) =>
    fb?.kind === 'back' && fb.sentBy === FABLE
  const from = [
    ...(fbs.every(fable) && fbs.length ? [] : [CHECKER_NAME]),
    ...(fbs.some(fable) ? [FABLE] : []),
  ]
  return fromLabel(from)
}

/** Where an item sits inside its page in From Rob, lowest first: a
 *  suggested Publish (or Apply), then a question, then Review again,
 *  Reject, and Delete (Bryce, 9 Dec 2026: "order secondarily by
 *  whether it's suggest publish, ask, or reject"). Nothing waiting goes
 *  last. */
const FROM_RANK: Record<SuggestDid | 'ask', number> = {
  accept: 0,
  ask: 1,
  later: 2,
  reject: 3,
  delete: 4,
}
export function fromRank(fb: ForBryce | null | undefined): number {
  if (!fb || fb.kind === 'decided' || fb.kind === 'back') return 5
  return FROM_RANK[fb.kind === 'suggest' ? fb.did : 'ask'] ?? 5
}

/** A question still waiting for Bryce's answer ("Rob asked"): these head
 *  From Rob, above every page (Bryce, 15 Dec 2026: "In the From Rob
 *  section, let's have Rob asked put to the top"). */
export function fromAsked(fb: ForBryce | null | undefined): boolean {
  return fb?.kind === 'ask' && !fb.answer
}

/** A short line for the list row: "Rob suggests Publish", "Rob asked",
 *  "Bryce answered", "Bryce sent it back", "Note from Bryce". */
export function rowNote(
  fb: ForBryce,
  type: 'Add' | 'Change' | 'Rule',
  held = false
): string {
  if (fb.kind === 'suggest') {
    return `${firstName(fb.by)} suggests ${suggestWord(fb.did, type, fb.weeks)}`
  }
  if (fb.kind === 'decided') return decidedNote(fb, type, held)
  if (fb.kind === 'back') {
    return fb.suggested === null
      ? `Note from ${firstName(fb.sentBy)}`
      : `${firstName(fb.sentBy)} sent it back`
  }
  if (fb.answer) return `${firstName(fb.answeredBy)} answered`
  // What a teammate leaves on a rule is a note, not a question: the rest is
  // view-only to them (queue-check.ts).
  if (type === 'Rule') return `Note from ${firstName(fb.by)}`
  return `${firstName(fb.by)} asked`
}

/** Whether Fable's verdict says the same as a suggested call, so a row says
 *  it once (Bryce, 29 Dec 2026). A delete is a no, like a reject; Unsure,
 *  no verdict and "Review again" agree with nothing. */
export function sameCall(did: SuggestDid, verdict: string | null): boolean {
  if (did === 'accept') return verdict === 'Publish' || verdict === 'Fix'
  if (did === 'later') return false
  return verdict === "Don't publish" || verdict === 'Dismiss'
}

/** Where a confirmed Reject starts: the suggester's reason, as one of the
 *  reject buttons when it is one, else typed, and their decline text. */
export function rejectSeed(
  fb: ForBryce | null | undefined,
  chips: string[]
): { chip: string | null; other: string; decline: string | null } | null {
  const s = openSuggestion(fb)
  if (!s || s.did !== 'reject') return null
  const reason = s.reason ?? ''
  const chip = chips.includes(reason) ? reason : null
  return { chip, other: chip ? '' : reason, decline: s.rejectReply }
}

/** Where a confirmed Review again starts: the weeks suggested, or null when
 *  that is not what was suggested. */
export function weeksSeed(fb: ForBryce | null | undefined): number | null {
  const s = openSuggestion(fb)
  return s?.did === 'later' ? (s.weeks ?? 1) : null
}

/** Where a confirmed Apply of a rule starts on its public listing policy
 *  wording: as the suggester chose (true = it stays internal), or null to
 *  leave it as the row has it. */
export function publicSeed(fb: ForBryce | null | undefined): boolean | null {
  const s = openSuggestion(fb)
  if (!s || s.did !== 'accept' || !s.publicChoice) return null
  return s.publicChoice === 'internal'
}

// ─── A decision, back to whoever suggested it ───────────────────────────────

/** What was decided, in the past tense: "published", "applied", "rejected",
 *  "deleted", "set aside for a week" (or for as many as `weeks`). An
 *  addition `held` for its week's notice (queue-notice.ts) is "approved": it
 *  is not on the site yet. */
export function decidedWord(
  did: SuggestDid,
  type: 'Add' | 'Change' | 'Rule',
  weeks?: number,
  held = false
): string {
  switch (did) {
    case 'accept':
      if (type !== 'Add') return 'applied'
      return held ? 'approved' : 'published'
    case 'reject':
      return 'rejected'
    case 'delete':
      return 'deleted'
    case 'later':
      return `set aside for ${weeksWord(weeks)}`
  }
}

/** The decision went another way than the suggestion. A question has no
 *  call to go against. */
export function overrode(d: Decided): boolean {
  return d.suggested !== 'ask' && d.suggested !== d.did
}

/** Done exactly as suggested, with nothing changed and nothing said: no
 *  more to read than that it went (the page lists these together, with one
 *  Got it). */
export function plainConfirm(d: Decided): boolean {
  return (
    d.suggested === d.did && d.changes.length === 0 && !d.note && !d.question
  )
}

/** A decided record on a list row: "Bryce published", "Bryce rejected
 *  instead", "Bryce published, with changes", "… · note". */
export function decidedNote(
  d: Decided,
  type: 'Add' | 'Change' | 'Rule',
  held = false
): string {
  const who = firstName(d.decidedBy)
  const base = `${who} ${decidedWord(d.did, type, d.weeks, held)}`
  const how = overrode(d)
    ? `${base} instead`
    : d.changes.length > 0
      ? `${base}, with changes`
      : base
  return d.note ? `${how} · note` : how
}

/** A decided record's changes as stored, each checked. */
export function decidedChangesOf(v: unknown): DecidedChange[] {
  if (!Array.isArray(v)) return []
  const out: DecidedChange[] = []
  for (const x of v) {
    if (!x || typeof x !== 'object') continue
    const o = x as Record<string, unknown>
    const field = text(o.field, MAX_NAME)
    if (!field) continue
    out.push({
      field,
      from: text(o.from, MAX_SHOWN),
      to: text(o.to, MAX_SHOWN),
      ...(o.picture === true ? { picture: true } : {}),
      ...(o.after === true ? { after: true } : {}),
    })
    if (out.length >= MAX_CHANGES) break
  }
  return out
}

/** A decided record as it is stored: without what is read from History. */
export function asStored(d: Decided): Decided {
  return { ...d, changes: d.changes.filter(c => !c.fromHistory) }
}

/** What an Undo leaves on For Bryce. `now` is what is on it; `had` is what
 *  the decision being undone took off (replacedIn, queue-history.ts).
 *  Undefined leaves the field alone. */
export function putBackOnUndo(
  now: ForBryce | null | undefined,
  had: unknown
): ForBryce | null | undefined {
  // Something newer is on it: a question about the decision, or a new
  // suggestion on an item set aside.
  if (now && now.kind !== 'decided') return undefined
  const was = forBryceOf(had)
  // The decision's own record for them goes with it either way.
  if (!was) return now ? null : undefined
  // An answer, or word of an earlier decision, is there only to be read,
  // and it has been: the field is empty since their Got it.
  if (!now && !isWaiting(was) && !standingBack(was)) return undefined
  return was
}

/** A field left out of a change, in the values compared below: the listing
 *  keeps what it holds there. */
const LEFT_AS_IS = Object.freeze({ [LEFT_OUT_KEY]: true })
const LEFT_AS_IS_TEXT = 'Left as the listing has it'

/** Edits as a page sends them or the row keeps them, as field → value: the
 *  bookkeeping keys (in brackets, never a field name) dropped, and each
 *  field left out standing for "left as the listing has it". */
export function effectiveEdits(
  edits: Record<string, unknown> | null | undefined
): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  if (!edits) return out
  for (const [k, v] of Object.entries(edits)) {
    if (!k.startsWith('(')) out[k] = v
  }
  const left = edits[LEFT_OUT_KEY]
  if (Array.isArray(left)) {
    for (const k of left) if (typeof k === 'string') out[k] = LEFT_AS_IS
  }
  return out
}

/** A picture value: one attachment or a list of them. */
function isPicture(v: unknown): boolean {
  const list = Array.isArray(v) ? v : [v]
  return (
    list.length > 0 &&
    list.every(
      x =>
        x !== null &&
        typeof x === 'object' &&
        typeof (x as Record<string, unknown>).url === 'string'
    )
  )
}

/** A value as the decided card shows it; null when empty. */
export function shownValue(v: unknown): string | null {
  if (v === LEFT_AS_IS) return LEFT_AS_IS_TEXT
  if (v === null || v === undefined || v === '') return null
  if (typeof v === 'boolean') return v ? 'Ticked' : 'Not ticked'
  if (typeof v === 'number') return String(v)
  if (typeof v === 'string') return v.trim().slice(0, MAX_SHOWN) || null
  if (Array.isArray(v) && v.every(x => typeof x === 'string')) {
    return v.join(', ').slice(0, MAX_SHOWN) || null
  }
  return stableJson(v).slice(0, MAX_SHOWN)
}

/** Two values the same as far as the listing goes: an empty one is any
 *  other empty one, a text the same with its ends trimmed. */
function sameValue(a: unknown, b: unknown): boolean {
  const norm = (v: unknown) =>
    v === undefined || v === '' || (Array.isArray(v) && v.length === 0)
      ? null
      : typeof v === 'string'
        ? v.trim() || null
        : v
  return stableJson(norm(a)) === stableJson(norm(b))
}

/** The fields whose value differs between their edits and the decided
 *  ones (each as effectiveEdits gives it): set by either, and not the same
 *  in both. A field one side does not set is compared with what it holds
 *  (`base`, read only for these), so the list may still shrink. */
export function editsApart(
  theirs: Record<string, unknown>,
  decided: Record<string, unknown>
): string[] {
  const keys = [
    ...Object.keys(theirs),
    ...Object.keys(decided).filter(k => !(k in theirs)),
  ]
  return keys.filter(
    k => !(k in theirs && k in decided && sameValue(theirs[k], decided[k]))
  )
}

/** What the decider changed in the fields, theirs against the decided
 *  ones: `base` holds a field's value where one side does not set it (the
 *  record's own, or a change's proposed value). */
export function decidedChanges(
  theirs: Record<string, unknown>,
  decided: Record<string, unknown>,
  base: Record<string, unknown>
): DecidedChange[] {
  const out: DecidedChange[] = []
  for (const k of editsApart(theirs, decided)) {
    const a = k in theirs ? theirs[k] : base[k]
    const b = k in decided ? decided[k] : base[k]
    if (sameValue(a, b)) continue
    if (isPicture(a) || isPicture(b)) {
      out.push({ field: k, from: null, to: null, picture: true })
    } else {
      out.push({ field: k, from: shownValue(a), to: shownValue(b) })
    }
    if (out.length >= MAX_CHANGES) break
  }
  return out
}

/** A text the decider changed (a reply draft, a reason, a decline text),
 *  or null when it reads the same. */
export function textChange(
  field: string,
  theirs: string | null | undefined,
  decided: string | null | undefined
): DecidedChange | null {
  if (sameValue(theirs ?? null, decided ?? null)) return null
  return { field, from: shownValue(theirs), to: shownValue(decided) }
}

/** A decided record with fields fixed after the decision added: a field
 *  already on it keeps their value and takes the new one; one now back to
 *  their value drops off. */
export function withAfter(d: Decided, fixes: DecidedChange[]): Decided {
  const changes = [...d.changes]
  for (const fix of fixes) {
    const i = changes.findIndex(c => c.field === fix.field)
    if (i < 0) {
      changes.push({ ...fix, after: true })
      continue
    }
    const was = changes[i]
    const next: DecidedChange = {
      ...was,
      to: fix.to,
      ...(fix.picture ? { picture: true } : {}),
      after: true,
    }
    if (!next.picture && sameValue(next.from, next.to)) changes.splice(i, 1)
    else changes[i] = next
  }
  return { ...d, changes: changes.slice(0, MAX_CHANGES) }
}
