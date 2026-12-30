/*
  "Apply all" (Bryce, 29 Dec 2026, on Rob's question whether Fable can be
  told "apply this to all the other listings that will need the same
  update"). The team's chat files such a request as one Change row per
  listing (~/Queue attach_mcp.py, propose_change's `also`), so each listing
  keeps its own card, History and Undo. This module says which of those rows
  are the same change, so that the page can offer them as one press.

  The same change = proposed in the Queue chat, for the same person, to the
  same fields with the same new values. What the listings hold now may
  differ, and so may the item the person asked from. It is strict on
  purpose: a decision covers only what the page showed (queue-shown.ts), so
  a row that would do anything the others don't is not one of them. A /map
  listing's logo comes with a second file for the map's pin, for example, so
  /map listings are a group of their own beside /training's.

  A proposed logo is a separate file on each row, named after its listing.
  The same picture put through Logo Prep comes out the same to the byte
  (Rob's GovAI rows of 29 Dec 2026: 6,288 bytes, 250 × 68, under two names),
  so two files of one size, width, height and type are taken as one picture.
  One whose size isn't known is never grouped.

  Nothing here decides anything. The page sends each row its own decision,
  one after another, with that row's own fingerprint, exactly as if each had
  been opened and applied, and the site checks each one as it always does.

  Dependency-free, so the page and the server share it.
*/

import { CHAT_SOURCE } from './queue-chat-source'
import type { PreparedFile } from './queue-prepared'
import { PICTURE_FIELD_RE, preparedShown } from './queue-prepared'
import type { ForBryce } from './queue-suggest'
import {
  CHECKER_NAME,
  firstName,
  openSuggestion,
  stableJson,
} from './queue-suggest'

/** The two boxes that put a listing on the site or take it off: never part
 *  of a change that goes to several listings in one press. */
const SWITCHES = new Set(['Publish?', 'Hide?'])

function isRecord(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === 'object' && !Array.isArray(v)
}

/** What a proposed picture is, whatever its name and link: the size and
 *  shape of the row's own file it points at. Null when that isn't known. */
function pictureOf(to: unknown, files: PreparedFile[]): unknown {
  const file = preparedShown(to, files)
  if (!file || !file.size || !file.width || !file.height) return null
  return {
    picture: [file.size, file.width, file.height, file.type ?? ''],
  }
}

/** A row's change as one text that is equal for two rows proposing the
 *  same change, or null for a row that is never grouped. queue.ts hashes
 *  it (it holds the asker's address) into the item's `sameChange`. */
export function sameChangeText(row: {
  type: string
  source: string
  /** The proposal's `chat`: who asked. */
  chat: unknown
  /** The changes as the page shows them (withPreparedPictures). */
  changes: readonly { field: string; to: unknown }[]
  preparedLogos: PreparedFile[]
}): string | null {
  if (row.type !== 'Change' || row.source !== CHAT_SOURCE) return null
  if (!isRecord(row.chat) || row.changes.length === 0) return null
  const by =
    typeof row.chat.email === 'string'
      ? row.chat.email.trim().toLowerCase()
      : ''
  if (!by) return null
  const parts: [string, unknown][] = []
  for (const c of row.changes) {
    if (SWITCHES.has(c.field)) return null
    if (PICTURE_FIELD_RE.test(c.field)) {
      const picture = pictureOf(c.to, row.preparedLogos)
      if (!picture) return null
      parts.push([c.field, picture])
    } else parts.push([c.field, c.to ?? null])
  }
  parts.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
  return stableJson([by, parts])
}

/** What the page knows about one of them beyond its row. */
export interface OnPage {
  /** A field typed over or left out: it would go out differently. */
  edited: boolean
  /** Fable is still answering in its chat. */
  replying: boolean
  /** Fable has changed the listing itself from the chat. */
  byFable: boolean
  /** "Bryce checks first" is ticked on it and not on the item in view
   *  (queue-check.ts): it would go out past the check they asked for. */
  checked?: boolean
}

interface Same {
  id: string
  status: string
  verdict: string | null
  sameChange?: string | null
  forBryce?: ForBryce | null
}

/** Why an item can't go with the rest and needs a look of its own, in the
 *  few words the page puts beside it; null when it can. `first` is the item
 *  in view: what differs from it is what the page has not shown. `teammate`:
 *  someone whose own suggestions wait for a check (access.ts,
 *  isTeammateMode). */
export function needsOwnLook(
  item: Same,
  first: Same,
  page: OnPage,
  teammate: boolean
): string | null {
  if (item.status === 'Revising') return 'being revised'
  if (page.replying) return 'Fable is replying'
  if (page.byFable) return 'changed by Fable'
  if (page.edited) return 'edited'
  if (page.checked && !openSuggestion(item.forBryce)) {
    return `${CHECKER_NAME} checks it first`
  }
  if (item.verdict !== first.verdict) {
    return item.verdict ? `Fable says ${item.verdict}` : 'no verdict'
  }
  const fb = item.forBryce
  if (!fb) return null
  const suggestion = openSuggestion(fb)
  // It waits for Bryce, so a teammate has nothing left to do on it.
  if (suggestion && teammate) return 'already suggested'
  if (!suggestion)
    return fb.kind === 'ask' ? 'a question on it' : 'a note on it'
  const who = firstName(suggestion.by)
  if (suggestion.did !== 'accept') return `${who} suggested otherwise`
  // Their words on it must have been on screen, on the item in view.
  const why = suggestion.reason?.trim() ?? ''
  const shown = openSuggestion(first.forBryce)?.reason?.trim() ?? ''
  return why && why !== shown ? `a note from ${who}` : null
}

export interface GroupMember<T> {
  item: T
  /** Why it stays behind (needsOwnLook); null = it goes with the rest. */
  alone: string | null
}

/** The open items proposing the same change as `item`, itself first, the
 *  others in the order given. Empty when it is the only one. `open` leaves
 *  out what is decided, on its way, or set aside. */
export function sameChangeGroup<T extends Same>(
  item: T,
  items: readonly T[],
  open: (x: T) => boolean,
  page: (x: T) => OnPage,
  teammate: boolean
): GroupMember<T>[] {
  if (!item.sameChange || !open(item)) return []
  const others = items.filter(
    x => x.id !== item.id && x.sameChange === item.sameChange && open(x)
  )
  if (others.length === 0) return []
  return [item, ...others].map(x => ({
    item: x,
    alone: needsOwnLook(x, item, page(x), teammate),
  }))
}

/** The items one press would decide: none when the item in view can't go
 *  itself, or when it would go by itself. */
export function goesTogether<T>(group: readonly GroupMember<T>[]): T[] {
  if (!group.length || group[0].alone) return []
  const go = group.filter(m => !m.alone).map(m => m.item)
  return go.length > 1 ? go : []
}

/** "3 listings", for the notice while they go and once they have. */
export function listingsWord(n: number): string {
  return `${n} listing${n === 1 ? '' : 's'}`
}
