/*
 * Which section of /admin/queue an item sits in, by where it came from
 * (Rob, 11 Dec 2026: "A change filed with /change appears under Requests;
 * a listing added with /drop appears under Comb"). Both labels were wrong:
 * Requests is for outside requests (the site's form, email, Discord), and
 * Comb for what Comb's crawl found.
 *
 * What the team files itself goes in "Team finds", and each item says who
 * found it (Rob: "we should say who found it"). The page knows it from
 * what the row already carries; nothing extra is written:
 *
 * - A change from the Queue's Fable chat or Rob's /change: Source "Queue
 *   chat" (rowToItem also reads the Proposal's `chat` mark as that), whose
 *   `chat.by` names the teammate (queue-chat-source.ts).
 * - A listing added with /drop in the Claude app: Source "Comb", and the
 *   record comment's Source line, which becomes the row's Source excerpt,
 *   reads "Rob via /drop in the Claude app, posted …" (~/Comb/main.py
 *   drop_once). The Queue's Discord intake and the email Secretary also
 *   reuse /drop, but their line names the person who asked and the row's
 *   Source is theirs, so they stay Requests.
 * - A listing a Claude session made by hand: Source "Comb", and the line is
 *   the record's "Record created …" comment (~/Queue/queue_lib.py
 *   comb_source). It names no person.
 * - A change filed with "Change a listing", the card popup: Source "Form",
 *   like a visitor's correction, since it goes in through the same Site
 *   corrections table. Its words ("Filed by Rob with …") prove nothing, as
 *   anyone can type them into the public form. What does is a note only the
 *   popup's admin route writes, Site corrections row id → who filed it
 *   (change-filed.ts), matched against the row id the Mac's corrections
 *   duty puts on the item (the proposal's `submission.record`). The API sets
 *   `filedBy` from that match (markFiled); a visitor reaches neither.
 *
 * Pure: no React, no fetch. Tested in queue-section.test.ts.
 */

import { CHAT_SOURCE } from './queue-chat-source'

export type SourceSection =
  | 'rules'
  | 'teamFinds'
  | 'broom'
  | 'comb'
  | 'requests'

/** The fields of a Queue item the rule reads. */
export interface SectionItem {
  type: string
  source: string
  sourceExcerpt?: string | null
  /** Source "Queue chat": the teammate who asked, as the row names them. */
  chatBy?: string | null
  /** Source "Form": who filed it with "Change a listing" (markFiled). */
  filedBy?: string | null
}

// "Rob via /drop in the Claude app, posted 3 December 2026 12:08 UTC+09:00";
// before 14 Sept 2026 "Bryce via /drop (Claude app) …".
const DROP_LINE = /^\s*(\S[^\n]{0,60}?)\s+via \/drop\b/
const HAND_MADE = /^\s*Record created\b/

/** Who on the team filed the item, when the team did: `by` is their name
 *  as the row gives it, or null when the row names nobody (a listing a
 *  Claude session made by hand). Null for an item the team did not file. */
export function teamFinder(item: SectionItem): { by: string | null } | null {
  if (item.source === CHAT_SOURCE) return { by: item.chatBy?.trim() || null }
  const filedBy = item.filedBy?.trim()
  if (item.source === 'Form' && filedBy) return { by: filedBy }
  if (item.source !== 'Comb' || item.type !== 'Add') return null
  const line = (item.sourceExcerpt ?? '').split('\n')[0]
  const drop = DROP_LINE.exec(line)
  if (drop) return { by: drop[1].trim() }
  if (HAND_MADE.test(line)) return { by: null }
  return null
}

/** The section an item belongs to by its source. (The page puts an item in
 *  Urgent, Fable chats and the like ahead of this.) */
export function sourceSection(item: SectionItem): SourceSection {
  if (item.type === 'Rule' || item.source === 'Teach') return 'rules'
  if (teamFinder(item)) return 'teamFinds'
  if (item.source === 'Broom') return 'broom'
  if (item.source === 'Comb') return 'comb'
  return 'requests'
}

/** What a team find's row says about who found it: "by Rob", or "by hand"
 *  when the row names nobody. */
export function finderLabel(by: string | null): string {
  const first = (by ?? '').trim().split(/\s+/)[0]
  return first ? `by ${first}` : 'by hand'
}

/** The items with `filedBy` set on each Form item whose Site corrections
 *  row is in `names` (change-filed.ts filedChanges: row id → who filed it
 *  with "Change a listing"). Every other item comes back as it was. */
export function markFiled<
  T extends { source: string; correction?: string | null },
>(items: T[], names: Record<string, string>): (T & { filedBy?: string })[] {
  return items.map(item => {
    const by =
      item.correction && Object.hasOwn(names, item.correction)
        ? names[item.correction]
        : undefined
    return item.source === 'Form' && by ? { ...item, filedBy: by } : item
  })
}
