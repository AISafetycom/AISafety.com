/*
  What the team did in the Queue without a check (30 December 2026). Once
  Rob's decisions went live on his own press, Bryce asked for "an easy way
  for me to occasionally check recent changes … I'll continue checking them
  after the fact". The owner's page has a "Rob: 5 new" link (V) that lists
  them, newest first, each opening as a decision from Done today does.

  Listed is what changed the site or closed an item: a decision, a fix made
  to a listing after its decision, a delete, and a published listing taken
  off again. Each is the work, with the name its History already holds;
  nothing is recorded for opening or reading, and it says nothing about when
  someone was here (the owner had that kind of trail removed, 6 Sept 2026).

  Which ones he has looked at is kept in his browser. Losing it only makes
  the last 30 days read as new again.

  Dependency-light and pure, so the page, the site, and the tests share it.
*/

import {
  nameList,
  pictureEditOf,
  standing,
  type HistoryEntry,
  type HistoryRow,
} from './queue-history'
import { firstName } from './queue-suggest'

/** How far back the list goes. */
export const TEAM_DONE_DAYS = 30
const DAY_MS = 86_400_000

/** The kinds of History line that can put a row on the list. */
const COUNTED = ['accept', 'reject', 'later', 'delete', 'undo', 'fix'] as const

/** One of those lines, as withEntry writes it: the address straight before
 *  the kind (queue-team-done.test.ts holds the two together). */
export const COUNTED_LINE = `"email":"[^"]+","did":"(${COUNTED.join('|')})"`

/** Pure: the Airtable formula for the rows someone other than an owner did
 *  one of those to, whose History changed in the last 30 days. It may let a
 *  few more through; teamDone decides. `history` is the field's id. */
export function teamDoneFormula(
  history: string,
  owners: Iterable<string>
): string {
  let text = `{${history}}&''`
  for (const email of owners) {
    // An address holds neither; one that did could end the formula's text.
    if (/['"\\]/.test(email)) continue
    text = `SUBSTITUTE(${text},'"email":"${email}"','')`
  }
  return (
    `AND(IS_AFTER(LAST_MODIFIED_TIME({${history}}),DATEADD(NOW(),-${TEAM_DONE_DAYS},'day')),` +
    `REGEX_MATCH(${text},'${COUNTED_LINE}'))`
  )
}

export interface TeamDone {
  /** The latest of what they did, ISO. */
  at: string
  by: string
  /** `decided`: the decision that stands is theirs. `fixed`: it isn't, and
   *  they changed the listing after it. `deleted`: the item is gone.
   *  `undone`: they took a listing someone else published off the site. */
  did: 'decided' | 'fixed' | 'deleted' | 'undone'
  /** The fields they changed on the listing after its decision. */
  fields: string[]
}

const DECIDES: readonly string[] = [
  'accept',
  'reject',
  'later',
  'undo',
  'delete',
  'reopen',
]

const fieldsOf = (entries: HistoryEntry[]): string[] => [
  ...new Set(
    entries.flatMap(e => (e.fields ?? []).map(f => pictureEditOf(f).field))
  ),
]

/** Pure: what someone other than `me` did to this item that still stands;
 *  null when nothing does. */
export function teamDone(row: HistoryRow, me: string | null): TeamDone | null {
  if (!me) return null
  const theirs = (e: HistoryEntry | null | undefined): e is HistoryEntry =>
    Boolean(e?.by) && e?.by !== me
  const one = (
    did: TeamDone['did'],
    e: HistoryEntry,
    at = e.at,
    fields: string[] = []
  ): TeamDone => ({ at, by: e.by as string, did, fields })

  // A row the Mac closed after the decision (a rule it wrote again as another
  // row, say) stands for nothing, so only a delete shows from a closed one.
  const decision = row.status === 'Closed' ? null : standing(row)
  if (decision) {
    const fixes = row.history.filter(
      e =>
        e.did === 'fix' &&
        theirs(e) &&
        Date.parse(e.at) > Date.parse(decision.at)
    )
    // A listing that isn't live has nothing on the site to have changed.
    const fixed =
      row.status === 'Applied' && !row.declined ? fixes.at(-1) : undefined
    const fields = fixed ? fieldsOf(fixes) : []
    if (theirs(decision)) {
      return one('decided', decision, fixed?.at ?? decision.at, fields)
    }
    return fixed ? one('fixed', fixed, fixed.at, fields) : null
  }
  const at = row.history.findLastIndex(e => DECIDES.includes(e.did))
  const last = row.history[at]
  if (!theirs(last)) return null
  if (last.did === 'delete') {
    return row.status === 'Closed' ? one('deleted', last) : null
  }
  if (last.did === 'undo' && last.undid === 'accept') {
    const undone = row.history
      .slice(0, at)
      .findLast(e => e.did === 'accept' || e.did === 'reject')
    // Their own, taken back: as if it never went out.
    return undone && undone.by !== last.by ? one('undone', last) : null
  }
  return null
}

/** An edit made straight on a listing the Queue's search found, which has no
 *  Queue item to keep it on (listing-edits.ts). */
export interface TeamEdit {
  table: string
  record: string
  name: string
  /** The page the listing is on ("/events"). */
  page: string
  at: string
  by: string
  fields: string[]
}

const text = (v: unknown): string => (typeof v === 'string' ? v : '')

/** Pure: a stored edit, or null for anything else. */
export function teamEditOf(v: unknown): TeamEdit | null {
  if (!v || typeof v !== 'object') return null
  const e = v as Record<string, unknown>
  const fields = Array.isArray(e.fields)
    ? e.fields.filter((f): f is string => typeof f === 'string')
    : []
  const record = text(e.record)
  const at = text(e.at)
  const by = text(e.by)
  if (!record || !by || !fields.length || !Number.isFinite(Date.parse(at))) {
    return null
  }
  return {
    table: text(e.table),
    record,
    name: text(e.name),
    page: text(e.page),
    at,
    by,
    fields,
  }
}

/** Pure: the edits as the list shows them: one line for each listing and
 *  person a day, with every field changed. `day` names an ISO time's day. */
export function mergedEdits(
  edits: TeamEdit[],
  day: (at: string) => string
): TeamEdit[] {
  const lines = new Map<string, TeamEdit>()
  const oldestFirst = [...edits].sort((a, b) => (a.at < b.at ? -1 : 1))
  for (const e of oldestFirst) {
    const key = `${e.record} ${e.by} ${day(e.at)}`
    const was = lines.get(key)
    lines.set(key, {
      ...e,
      fields: [...new Set([...(was?.fields ?? []), ...e.fields])],
    })
  }
  return [...lines.values()]
}

// ─── Which ones he has checked ──────────────────────────────────────────────

/** What he has checked: everything up to a moment ("Mark all as checked"),
 *  and single ones by key, each with the moment it was at when he opened it:
 *  one they change again after that is new again. */
export interface Checked {
  upTo: string | null
  ones: Record<string, string>
}

export const NONE_CHECKED: Checked = { upTo: null, ones: {} }

export interface Checkable {
  key: string
  at: string
}

export function isChecked(checked: Checked, one: Checkable): boolean {
  const at = Date.parse(one.at)
  const upTo = Date.parse(checked.upTo ?? '')
  const own = Date.parse(checked.ones[one.key] ?? '')
  return at <= upTo || at <= own
}

export function withChecked(checked: Checked, one: Checkable): Checked {
  if (isChecked(checked, one)) return checked
  return { ...checked, ones: { ...checked.ones, [one.key]: one.at } }
}

/** Every one on the list: what is done after this moment is new. */
export function allChecked(checked: Checked, list: Checkable[]): Checked {
  const latest = list.reduce(
    (max, one) => Math.max(max, Date.parse(one.at) || 0),
    Date.parse(checked.upTo ?? '') || 0
  )
  return { upTo: latest ? new Date(latest).toISOString() : null, ones: {} }
}

/** What the browser kept, as Checked, less the ones too old to be listed. */
export function checkedOf(raw: string | null, now: number): Checked {
  try {
    const v = JSON.parse(raw ?? 'null') as Partial<Checked> | null
    if (!v || typeof v !== 'object') return NONE_CHECKED
    const since = now - TEAM_DONE_DAYS * DAY_MS
    const ones = Object.entries(v.ones ?? {}).filter(
      ([, at]) => typeof at === 'string' && Date.parse(at) >= since
    )
    return {
      upTo: Number.isFinite(Date.parse(text(v.upTo))) ? text(v.upTo) : null,
      ones: Object.fromEntries(ones),
    }
  } catch {
    return NONE_CHECKED
  }
}

/** Pure: whether it is recent enough to be listed. */
export function withinDays(at: string, now: number): boolean {
  return Date.parse(at) >= now - TEAM_DONE_DAYS * DAY_MS
}

/** Whose the list is, for its link and its heading: "Rob", or "Team" when
 *  more than one person is on it. */
export function teamWord(by: string[]): string {
  const names = [...new Set(by)]
  return names.length === 1 ? firstName(names[0]) : 'Team'
}

/** "changed Location and Cost". */
export function changedWord(fields: string[]): string {
  return `changed ${nameList(fields)}`
}
