// How a rule came about, at the top of its card (Bryce, 11 Dec 2026, on a
// rule Rob proposed: "When I'm not the one who caused the rule to come
// about, I'm struggling to gain enough context quickly to know what the
// rule is trying to do. I don't want to read the massive box of text. Maybe
// we should have a paragraph explaining how the rule came about. Also, it
// would be good to have a button which goes to the listing, which was in
// question at the time, as in goes to it in queue.").
//
// The Mac's stories duty (~/Queue/rule_story.py) writes the proposal's
// `story` {text, row, listing, page, at} on every open rule: a few plain
// sentences, and the Queue item the rule came from. Until it has (a rule is
// a few minutes old, or the Mac is off), the item still comes from where
// the rule itself says it came from, so the button is there from the start.
// The words are a summary for the reader, never part of what Apply writes.

/** Where a rule came from, as its card shows it. */
export interface RuleOrigin {
  /** A few plain sentences; null until the Mac has written them. */
  text: string | null
  /** The Queue row of the item the rule came from; null when it names none. */
  row: string | null
  /** That item's listing and page, when known. */
  listing: string | null
  page: string | null
}

const RECORD_ID_RE = /^rec[A-Za-z0-9]{14}$/

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function text(v: unknown): string | null {
  return typeof v === 'string' && v.trim() ? v.trim() : null
}

function rowId(v: unknown): string | null {
  return typeof v === 'string' && RECORD_ID_RE.test(v) ? v : null
}

function firstRow(v: unknown): string | null {
  return Array.isArray(v) ? (v.map(rowId).find(Boolean) ?? null) : null
}

/** A Rule row's Proposal as its card's origin: the story's words, and the
 *  item from the story, else the decision an instant rule was drafted from,
 *  else the item a chat proposed it on, else the first row it is based on
 *  (the order ~/Queue/rule_story.py source_id reads them in). Null when
 *  there is neither words nor an item. */
export function ruleOriginOf(proposal: unknown): RuleOrigin | null {
  if (!isRecord(proposal)) return null
  const story = isRecord(proposal.story) ? proposal.story : {}
  const instant = isRecord(proposal.instant) ? proposal.instant : {}
  const mark = isRecord(proposal.bryce_applies) ? proposal.bryce_applies : {}
  const origin: RuleOrigin = {
    text: text(story.text),
    row:
      rowId(story.row) ??
      rowId(instant.from) ??
      firstRow(mark.rows) ??
      firstRow(proposal.based_on),
    listing: text(story.listing) ?? text(instant.listing),
    page: text(story.page) ?? text(instant.page),
  }
  return origin.text || origin.row ? origin : null
}

/** The words on the card's button to the item. */
export function originButtonLabel(origin: RuleOrigin): string {
  return origin.listing
    ? `Open “${origin.listing}” in the Queue`
    : 'Open the item it came from'
}
