// What a rule's Apply actually writes, read off its edits.
//
// A Rule row's Proposal holds the change twice: as `edits`, the list of
// {file, find, replace} the Mac's worker carries out, and as free text
// about them (`summary`, `wording`, `was`, `diff`, `applies_to`). For a
// rule Fable drafted on the Mac the two come from one hand. A rule that
// carries the `bryce_applies` mark came by way of a teammate (proposed in
// their Fable chat, or drafted from a decision they made), and there the
// text is only somebody's account of the edits: it could say one thing
// while the edits do another. So for a marked rule the card is drawn from
// the edits themselves, here. Its free text is no longer shown at all (11 Dec
// 2026): the team's wall drops it and the Mac writes it from the edits, so
// it only repeated the exact wording (Bryce agreed to take it off).
//
// Dependency-free but for two pure helpers, so the page and the server
// share it.
import {
  policyEditsOf,
  publicSpan,
  publicTextProblem,
  readable,
  type PolicyEdit,
} from './queue-rule-public'
import { tidyName } from './queue-team-chat'

/** One edit to a rulebook file, as the worker reads it. */
export type RuleEdit = PolicyEdit

/** The mark on a rule that goes in only on the owner's own Apply
 *  (`bryce_applies`, written by the Mac): whether it came from a
 *  teammate's chat, and the name beside it when the row carries one.
 *  Since 7 December 2026 a rule from a teammate's chat is that teammate's
 *  to decide too (Bryce: "I want Rob to be able to fix things himself"). */
export interface RuleMark {
  /** Proposed or rewritten in a teammate's Fable chat. Otherwise: drafted
   *  from a decision a teammate made. */
  chat: boolean
  name: string | null
  /** The signed-in person's own chat proposed it: theirs to decide, with
   *  "Bryce checks first" on or off (ownChatRule). Set for each reader by
   *  the API (withOwnRules), never stored. */
  own?: boolean
}

/** Where an item keeps the address of the teammate whose chat proposed its
 *  rule, for the server alone: a symbol key, which JSON leaves out, so the
 *  address never reaches a page. */
export const RULE_CHAT_BY: unique symbol = Symbol('ruleChatBy')

/** The address in the mark, lower case, or null. */
export function ruleChatByOf(v: unknown): string | null {
  if (!isRecord(v) || typeof v.chat !== 'string') return null
  const a = v.chat.trim().toLowerCase()
  return a.includes('@') ? a : null
}

/** A rule this person's own Fable chat proposed or rewrote (7 December
 *  2026): its Apply, Reject or Delete is theirs to make even while Bryce
 *  checks their other decisions first. The Mac takes their Apply on it by
 *  the same address (worker.applied_by_person) and checks code from a chat
 *  before it goes in (codecheck.py). */
export function ownChatRule(
  item: { type?: string | null; [RULE_CHAT_BY]?: string | null },
  email: string | null | undefined
): boolean {
  const by = item[RULE_CHAT_BY]
  const me = (email ?? '').trim().toLowerCase()
  return item.type === 'Rule' && Boolean(by) && Boolean(me) && by === me
}

/** The items as this person's page gets them: a rule their own chat
 *  proposed says so (`ruleMark.own`), so the page offers Apply rather than
 *  a suggestion. New objects: the ones read stay as they were. */
export function withOwnRules<
  T extends {
    type?: string | null
    ruleMark?: RuleMark | null
    [RULE_CHAT_BY]?: string | null
  },
>(items: T[], email: string | null | undefined): T[] {
  return items.map(i =>
    i.ruleMark && ownChatRule(i, email)
      ? { ...i, ruleMark: { ...i.ruleMark, own: true } }
      : i
  )
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === 'object' && !Array.isArray(v)
}

/** The Proposal's `bryce_applies` as the card reads it; null when the rule
 *  has no mark. The address the mark holds is never read out. */
export function ruleMarkOf(v: unknown): RuleMark | null {
  if (!isRecord(v)) return null
  return {
    chat: typeof v.chat === 'string' && v.chat.trim() !== '',
    name: typeof v.name === 'string' ? tidyName(v.name) || null : null,
  }
}

/** The edits when every one reads as an edit; null when there are none or
 *  one is not {file, find, replace} text, which the worker would refuse. */
export function ruleEditsOf(v: unknown): RuleEdit[] | null {
  return policyEditsOf(v)
}

/** An edit as the card shows it: which file, the lines it takes out and
 *  the lines it puts in. The lines `find` and `replace` share at their
 *  start and end only say where in the file the change goes, and are left
 *  out: they are the same before and after. */
export interface ShownEdit {
  /** The file as the row names it, less a leading "~/". */
  file: string
  /** The lines taken out; '' when the edit only adds. */
  out: string
  /** The lines put in; '' when the edit only takes out. */
  in: string
}

export function shownEdit(edit: RuleEdit): ShownEdit {
  const a = edit.find.split('\n')
  const b = edit.replace.split('\n')
  let head = 0
  while (head < a.length && head < b.length && a[head] === b[head]) head++
  let tail = 0
  while (
    tail < a.length - head &&
    tail < b.length - head &&
    a[a.length - 1 - tail] === b[b.length - 1 - tail]
  ) {
    tail++
  }
  return {
    file: edit.file.replace(/^~\//, ''),
    out: a.slice(head, a.length - tail).join('\n'),
    in: b.slice(head, b.length - tail).join('\n'),
  }
}

/** Whether an edit changes anything at all. */
export function editChanges(edit: RuleEdit): boolean {
  return edit.find !== edit.replace
}

// ─── Typed by hand on the card ─────────────────────────────────────────────
//
// Bryce, 9 Dec 2026: "Let's make the exact rules editable manually." The
// words an edit puts in can be retyped on the card, like the public
// wording (queue-rule-public.ts): his words take the place of the lines the
// card shows in `replace`; `find`, and the lines `replace` keeps of it at
// its start and end, stay, so the edit still goes where it was checked to
// fit. The rule then carries HAND_EDIT, and the Mac tests it again (its old
// test was of the old words) but never rewrites, drops or applies it by
// itself (~/Queue/replay.py, hand_edited).

/** The Proposal key that says a person typed the rule's wording. */
export const HAND_EDIT = 'hand_edit'

/** Longest wording one edit takes from the box. */
export const RULE_TEXT_MAX = 20000

/** The listing policy is the public page: its words have rules of their own. */
const PUBLIC_POLICY_RE = /(^|\/)Comb\/listing-policy\.md$/

/** What the box for one edit starts with: the lines it puts in, as they
 *  will be written in the file (the card's `in`). Null when it puts in
 *  nothing (it only takes words out), which the chat can still change. */
export function editBoxText(edit: RuleEdit): string | null {
  const span = publicSpan(edit, '')
  return span ? edit.replace.slice(span[0], span[1]) : null
}

/** Who typed a rule's wording, and when, as the card shows it. */
export interface HandEdit {
  at: string
  by: string | null
}

/** The Proposal's HAND_EDIT as the card reads it; null when nobody typed. */
export function handEditOf(v: unknown): HandEdit | null {
  if (!isRecord(v) || typeof v.at !== 'string') return null
  return {
    at: v.at,
    by: typeof v.by === 'string' ? tidyName(v.by) || null : null,
  }
}

/** The text from the box as it goes in the file: its line ends, with no
 *  spaces at the end of a line and no blank lines around it. */
function tidyBox(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map(line => line.trimEnd())
    .join('\n')
    .replace(/^\n+|\n+$/g, '')
}

/** Why the words can't go in, or null when they can. */
export function ruleTextProblem(file: string, text: string): string | null {
  if (!text.trim()) {
    return 'The wording is empty. To drop the rule, reject it instead.'
  }
  if (text.length > RULE_TEXT_MAX) {
    return `That is longer than the ${RULE_TEXT_MAX.toLocaleString('en-US')} characters the box takes. Shorten it, then save again.`
  }
  if (PUBLIC_POLICY_RE.test(file)) return publicTextProblem(text)
  return null
}

/** The Proposal with the box's words in place of the ones edit `index`
 *  showed: that edit's `replace` changes, nothing else of it. The test (of
 *  the old words) and the diff (describing them) go. On a marked rule the
 *  card text the Mac wrote from the edits goes too, and the Mac writes it
 *  again from the new ones (worker.rule_cards; a marked rule whose card
 *  text is not what its edits write is never applied); on any other rule
 *  the page's `wording` and `was` are written again from the edits here.
 *  Null when the words are the same as before. Throws an Error with a
 *  sentence for the page when they can't go in. */
export function rewriteRuleEdit(
  proposal: Record<string, unknown>,
  index: number,
  text: string,
  hand: HandEdit
): Record<string, unknown> | null {
  const raw = Array.isArray(proposal.edits) ? proposal.edits : null
  const edits = ruleEditsOf(raw)
  if (!raw || !edits || !Number.isInteger(index) || !edits[index]) {
    throw new Error(
      'This rule’s edits could not be read, so its wording can only be changed in the chat.'
    )
  }
  const edit = edits[index]
  const span = publicSpan(edit, '')
  if (!span) {
    throw new Error(
      'This edit only takes words out, so there is nothing to type here. Ask in the chat to change it.'
    )
  }
  const next = tidyBox(text)
  const problem = ruleTextProblem(edit.file, next)
  if (problem) throw new Error(problem)
  if (edit.replace.slice(span[0], span[1]) === next) return null
  const replaced =
    edit.replace.slice(0, span[0]) + next + edit.replace.slice(span[1])
  if (replaced.trim() === edit.find.trim()) {
    throw new Error(
      'That is what the file says already. To leave it as it is, reject the rule.'
    )
  }
  const nextEdits = raw.map((e, i) =>
    i === index ? { ...(e as Record<string, unknown>), replace: replaced } : e
  )
  const out: Record<string, unknown> = {
    ...proposal,
    edits: nextEdits,
    [HAND_EDIT]: { at: hand.at, by: hand.by },
  }
  delete out.replay
  delete out.diff
  if (isRecord(proposal.bryce_applies)) {
    delete out.wording
    delete out.was
  } else {
    const now = ruleEditsOf(nextEdits) ?? []
    const shown = now.map(shownEdit)
    out.wording = shown
      .map(s => readable(s.in))
      .filter(Boolean)
      .join('\n\n')
    out.was =
      shown
        .map(s => readable(s.out))
        .filter(Boolean)
        .join('\n\n') || null
  }
  return out
}
