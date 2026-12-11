// Everyone's Fable chats on a Queue item, seen by everyone who works it
// (30 November 2026). Bryce: "It turns out that Rob can't see Fable review
// chats that I've made, and probably vice versa. Please fix that so that
// our chats stay in sync, but make sure it says who sent each one."
//
// Each person still has a chat of their own with Fable: the owner's runs
// on his Mac, the team's on a server, one thread per person. What the page
// gets of the OTHER people's threads is a slim copy (~/Queue/chat_copy.py):
// each person's words and Fable's written answers, nothing else.
//
// - The owner's threads come from the Airtable table "Queue chat copies",
//   which the Mac keeps (GET /api/admin/queue/chat/shared).
// - The teammates' come with the team agent's /chat/history, as `others`.
//
// The panel shows them between its own messages by time, each with who
// sent it, and sends what the others wrote since the sender's last message
// along with the next one (`others` in the /chat body), so Fable in that
// chat knows. Dependency-free: the page and the server share it.

export interface SharedMsg {
  role: 'you' | 'fable'
  /** Who wrote it, on a person's message. */
  by?: string
  at: string
  text: string
  /** How many files came with a person's message (not the files). */
  files?: number
}

/** One other person's chat on the item. */
export interface OtherThread {
  /** Stable per person: the copy's address, or the team agent's id. */
  id: string
  /** Who it belongs to, the name beside their messages. */
  name: string
  messages: SharedMsg[]
}

/** One message of another person's chat, as the panel draws it. */
export interface OtherMsg extends SharedMsg {
  key: string
  /** Whose chat it is (the heading over their messages: "Rob’s chat with Fable"). */
  owner: string
}

/** What may be one message's text, and one thread's messages. */
const MAX_TEXT = 6000
const MAX_MESSAGES = 400
/** What goes to Fable with one message: the Mac and the server cut the same. */
export const OTHERS_SENT_MAX = 40
const NAME_MAX = 60

function isRecord(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === 'object' && !Array.isArray(v)
}

/** A name as a label: letters, marks, spaces and . ' - only. */
export function cleanName(raw: unknown): string {
  if (typeof raw !== 'string') return ''
  return raw
    .normalize('NFC')
    .replace(/[^\p{L}\p{M} .'’-]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, NAME_MAX)
    .trim()
}

/** "Rob" for "Rob Grayson". */
export function firstName(name: string): string {
  return name.split(' ')[0] || name
}

/** The messages of a slim copy, checked: anything else is dropped. */
export function cleanMessages(raw: unknown): SharedMsg[] {
  if (!Array.isArray(raw)) return []
  const out: SharedMsg[] = []
  for (const m of raw.slice(-MAX_MESSAGES)) {
    if (!isRecord(m) || (m.role !== 'you' && m.role !== 'fable')) continue
    if (typeof m.text !== 'string' || typeof m.at !== 'string') continue
    const one: SharedMsg = {
      role: m.role,
      at: m.at.slice(0, 40),
      text: m.text.slice(0, MAX_TEXT),
    }
    const by = cleanName(m.by)
    if (m.role === 'you' && by) one.by = by
    if (
      m.role === 'you' &&
      typeof m.files === 'number' &&
      Number.isInteger(m.files) &&
      m.files > 0
    ) {
      one.files = Math.min(m.files, 99)
    }
    if (one.text.trim() || one.files) out.push(one)
  }
  return out
}

/** The team agent's `others` ([{id, messages}]): each a thread, named by
 *  its own messages. */
export function cleanTeamOthers(raw: unknown): OtherThread[] {
  if (!Array.isArray(raw)) return []
  const out: OtherThread[] = []
  for (const t of raw.slice(0, 50)) {
    if (!isRecord(t) || typeof t.id !== 'string') continue
    const messages = cleanMessages(t.messages)
    if (!messages.length) continue
    const name =
      messages.find(m => m.role === 'you' && m.by)?.by ?? 'A teammate'
    out.push({ id: `team:${t.id.slice(0, 200)}`, name, messages })
  }
  return out
}

/** The shared route's threads, checked again on the page. */
export function cleanThreads(raw: unknown): OtherThread[] {
  if (!Array.isArray(raw)) return []
  const out: OtherThread[] = []
  for (const t of raw.slice(0, 20)) {
    if (!isRecord(t) || typeof t.id !== 'string') continue
    const messages = cleanMessages(t.messages)
    if (messages.length)
      out.push({
        id: t.id.slice(0, 200),
        name: cleanName(t.name) || 'Bryce',
        messages,
      })
  }
  return out
}

/** Every other person's message, oldest first. */
export function otherMessages(threads: readonly OtherThread[]): OtherMsg[] {
  const out: OtherMsg[] = []
  for (const t of threads) {
    t.messages.forEach((m, i) =>
      out.push({ ...m, key: `${t.id}#${i}`, owner: t.name })
    )
  }
  return out.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0))
}

/** The others' messages to draw before each of this chat's own messages
 *  (by its index), and the ones newer than all of them. A message's place
 *  is by time; own messages keep their order. */
export function interleave(
  own: readonly { at: string }[],
  others: readonly OtherMsg[]
): { before: OtherMsg[][]; after: OtherMsg[] } {
  const before: OtherMsg[][] = own.map(() => [])
  const after: OtherMsg[] = []
  for (const o of others) {
    const i = own.findIndex(m => m.at !== '' && m.at > o.at)
    if (i < 0) after.push(o)
    else before[i].push(o)
  }
  return { before, after }
}

/** What goes to Fable with a message: the others' messages newer than
 *  `since` (the time of this chat's last message; '' for a first one), a
 *  Fable answer naming whose chat it was in. The newest OTHERS_SENT_MAX. */
export function othersSince(
  others: readonly OtherMsg[],
  since: string
): {
  role: 'you' | 'fable'
  by?: string
  to?: string
  at: string
  text: string
}[] {
  return others
    .filter(o => o.at > since)
    .slice(-OTHERS_SENT_MAX)
    .map(o => {
      const text = o.files
        ? `${o.text}${o.text ? '\n' : ''}(sent ${o.files === 1 ? 'a file' : `${o.files} files`})`
        : o.text
      return o.role === 'you'
        ? { role: o.role, by: o.by ?? o.owner, at: o.at, text }
        : { role: o.role, to: o.owner, at: o.at, text }
    })
}

/** The table the Mac keeps the owner's copies in ("Queue chat copies"),
 *  one record per item, and its fields by id (~/Queue/chat_copy.py F). */
export const COPY_TABLE = 'tblUGMxxOAcfdGBWj'
export const COPY_FIELD = {
  row: 'fldshNq8aIUQgIzxC', // Row: the Queue row id
  email: 'fldOfmw3EYpTuD5Jc', // Email: whose chat it is
  name: 'fld7pirM0ktJd2bMT', // Name: shown beside their messages
  messages: 'fldhFHjQRdToSVjov', // Messages: JSON, the slim copy
  last: 'fldnuNvopWU7vSgBu', // Last reply: Fable's newest reply in it
} as const

/** One copy record's fields (by id) as a thread; null when it holds
 *  nothing to show or its messages can't be read. */
export function copyThread(
  fields: Record<string, unknown>
): OtherThread | null {
  const raw = fields[COPY_FIELD.messages]
  let parsed: unknown = null
  try {
    parsed = typeof raw === 'string' ? JSON.parse(raw) : null
  } catch {
    return null
  }
  const messages = cleanMessages(parsed)
  if (!messages.length) return null
  const mail = fields[COPY_FIELD.email]
  const email = typeof mail === 'string' ? mail.trim().toLowerCase() : ''
  const name = cleanName(fields[COPY_FIELD.name]) || 'Bryce'
  return { id: `copy:${email || name}`, name, messages }
}

/** Whose copy it is: the address in its id, '' when it names none. */
export function copyEmail(t: OtherThread): string {
  return t.id.startsWith('copy:') && t.id.includes('@') ? t.id.slice(5) : ''
}

// ─── Which items have a chat, for the list ──────────────────────────────────

/** Per Queue row: the newest Fable reply's time, and whether Fable is
 *  answering on it now. What the Mac's /chat/status and the team agent's
 *  answer. */
export type ChatStatusRows = Record<
  string,
  { last?: string; answering?: boolean }
>

/** The team agent's /chat/status rows, made safe to use: row ids of the
 *  right shape, a string `last`, a true `answering`. {} for anything else. */
export function cleanStatusRows(raw: unknown): ChatStatusRows {
  const out: ChatStatusRows = {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out
  for (const [id, r] of Object.entries(raw as Record<string, unknown>)) {
    if (!/^rec[A-Za-z0-9]{14}$/.test(id)) continue
    if (!r || typeof r !== 'object' || Array.isArray(r)) continue
    const row = r as { last?: unknown; answering?: unknown }
    const one: { last?: string; answering?: boolean } = {}
    if (typeof row.last === 'string' && row.last) one.last = row.last
    if (row.answering === true) one.answering = true
    if (one.last || one.answering) out[id] = one
  }
  return out
}

/** The copies' rows for someone else's list (Bryce, 2 December 2026: Rob's
 *  list should show his chats too): per Queue row, when Fable last replied
 *  in the owner's chat there. The asker's own copy, if they have one, is
 *  left out (their page has the thread itself); so is a record whose row
 *  id or time isn't the right shape. */
export function copyStatusRows(
  records: { fields?: Record<string, unknown> }[],
  mine: string
): ChatStatusRows {
  const me = mine.trim().toLowerCase()
  const out: ChatStatusRows = {}
  for (const r of records) {
    const f = r.fields ?? {}
    const row = f[COPY_FIELD.row]
    const last = f[COPY_FIELD.last]
    const mail = f[COPY_FIELD.email]
    if (typeof row !== 'string' || !/^rec[A-Za-z0-9]{14}$/.test(row)) continue
    if (typeof last !== 'string' || !/^\d{4}-\d\d-\d\dT/.test(last)) continue
    if (typeof mail === 'string' && mail.trim().toLowerCase() === me) continue
    if ((out[row]?.last ?? '') < last) out[row] = { last }
  }
  return out
}

/** The owner's rows and the teammates' together, so an item Rob asked
 *  Fable about goes up under "Fable chats" too (Bryce, 30 November 2026:
 *  "it should go up in Fable chats"): the newer reply wins, and either one
 *  answering counts. */
export function mergeStatusRows(
  mine: ChatStatusRows,
  theirs: ChatStatusRows
): ChatStatusRows {
  const out: ChatStatusRows = { ...mine }
  for (const [id, t] of Object.entries(theirs)) {
    const m = out[id]
    if (!m) {
      out[id] = t
      continue
    }
    const last = (m.last ?? '') >= (t.last ?? '') ? m.last : t.last
    const answering = m.answering || t.answering
    out[id] = {
      ...(last ? { last } : {}),
      ...(answering ? { answering: true } : {}),
    }
  }
  return out
}

/** Where moving on goes first (Tab, the down arrow, auto-advance): of
 *  `walk`, an item that the person's OWN chat with Fable has a finished
 *  reply on, not read yet, the one whose reply came first (Bryce, 13 Oct
 *  2026: "when fable has finished replying, when I go to the next listing
 *  it should move to the one that has finished replying"). A teammate's
 *  chat on an item does not count: nobody here is waiting on that reply,
 *  so jumping to it took the walk to what looked like a random listing
 *  (Bryce, 11 Dec 2026: "sometimes it jumps to a random listing in the
 *  list instead of the very next one"). Its row keeps its bar and its
 *  place under Fable chats, and the walk reaches it in list order. A
 *  reply still being written waits its turn. */
export function ownReplyFirst<T extends { id: string }>(
  walk: readonly T[],
  own: ChatStatusRows,
  seen: Readonly<Record<string, string>>,
  ok: (item: T) => boolean
): T | undefined {
  const lastOf = (x: T) => own[x.id]?.last ?? ''
  const unread = (x: T) => {
    const r = own[x.id]
    return !!r?.last && !r.answering && r.last > (seen[x.id] ?? '')
  }
  return walk
    .filter(x => unread(x) && ok(x))
    .sort((a, b) => (lastOf(a) < lastOf(b) ? -1 : 1))[0]
}
