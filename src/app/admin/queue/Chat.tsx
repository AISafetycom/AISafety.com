'use client'

import {
  createContext,
  Fragment,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import {
  fableChangesOf,
  wentOut,
  wentOutNote,
  type FableChange,
} from '@/lib/admin/queue-fable'
import {
  flagShown,
  parseFlag,
  verdictWords,
  type FlagUpdate,
} from '@/lib/admin/queue-flag'
import { answeredReview, type ShownReview } from '@/lib/admin/queue-asked'
import Icon from '@/components/Icon'
import type { AgentInfo, QueueItem } from '@/lib/admin/queue'
import { panelReplying } from '@/lib/admin/queue-chat-replying'
import { notesLast } from '@/lib/admin/queue-fields'
import { queueLinkOf } from '@/lib/admin/queue-listing'
import { reviewNewerThanChat } from '@/lib/admin/queue-reopen'
import { insertDictated, isDictationKey } from '@/lib/admin/queue-dictation'
import { notSentNote, withUnsent } from '@/lib/admin/queue-chat-unsent'
import {
  oneAtATime,
  opensInTab,
  ownFileLink,
  TEAM_FILES_MAX_BYTES,
  TEAM_OFFLINE,
  TEAM_OPEN_MS,
  threadPollMs,
} from '@/lib/admin/queue-team-chat'
import { teamChatFetch } from '@/lib/admin/queue-team-chat-transport'
import {
  cleanTeamOthers,
  cleanThreads,
  firstName,
  interleave,
  otherMessages,
  othersSince,
  type OtherMsg,
  type OtherThread,
} from '@/lib/admin/queue-chat-shared'
import {
  markdownOf,
  parseInline,
  parseMarkdown,
  plainText,
  type Block,
  type DomNode,
  type Inline,
} from '@/lib/admin/queue-markdown'
import styles from './queue.module.css'
import { useDictation } from './useDictation'
import { ModKey, isMac, useMac, withMod } from './keys'
import { usePhone } from './phone'
import {
  recordSite,
  sendRecording,
  stopRecording,
  takePages,
  useSendToFable,
  whenNoChat,
  type PagesMessage,
} from './send-to-fable'

// A conversation with Fable about the open item, beside the verdict. Each
// message goes to the agent on the owner's Mac (~/Queue/agent.py, POST
// /chat), which runs one headless Claude Code call from the home folder –
// so Fable has the same memory every session on that Mac has, the Airtable
// tools (reading and writing, since 15 Sept 2026), the web and the rulebooks
// – and streams the reply back as it is written. The thread continues across
// messages (the CLI resumes its own session) and is stored on the Mac, so it
// is there again when the item is reopened. Changes to OTHER records Fable
// makes itself and says so; wording for this item's own record arrives in an
// ```edits block, applied on the page, and reaches Airtable with Accept.
// Files go with a message too (the clip, a paste or a drop – 20 Sept 2026,
// Bryce: "I want to be able to attach things (e.g. images) to the Fable
// chat"): they are saved on the Mac beside the thread and Fable opens them.
//
// Everyone else who works the Queue gets the same panel on the team's chat
// (27 Nov 2026; no `agent`, a `team` instead): the same chat program, run
// on a server the site relays to (queue-team-chat.ts). Only the call that
// carries a request differs (`call` below): the Mac's is the fetch it
// always was, the team's goes through the site and comes back as the same
// kind of Response, so everything after it is one code path. The team
// panel has no dictation (that is the Mac's), takes smaller files, and
// says so when its server is offline.

// A reply's parts: its prose, what it was doing at that point (shown only
// while it is still answering – one line that changes; Bryce, 14 Sept 2026:
// "I don't really care what it's doing, I just want to know it's doing
// stuff"), and notes worth keeping ("Saved a memory: …"). Of the prose only
// the answer shows, not the lines written between lookups (answerPart).
type Part =
  | { t: 'text'; text: string }
  | { t: 'tool'; label: string }
  | { t: 'note'; label: string }

/** A file sent with a message. Saved on the Mac under the item's thread;
 *  the page fetches it back (POST /chat/file) for the thumbnail. `url` is
 *  set only on the page that sent it, until the history is re-read. */
interface Attachment {
  name: string
  type: string
  size: number
  file: string
  url?: string
}

/** A file picked, pasted or dropped, waiting to go with the next message. */
interface Pending {
  file: File
  name: string
  type: string
  size: number
  /** An object URL for the thumbnail (pictures only). */
  url?: string
}

/** A message the Mac is holding until the replies before it are done. */
interface Held {
  text: string
  at: string
  attachments?: Attachment[]
}

const MAX_FILES = 8
const MAX_FILE_BYTES = 15 * 1024 * 1024

// A message half typed when Bryce moves to another item waits in the box
// for him when he comes back (13 Oct 2026: "when I start typing then switch
// listings, please make it save my text"). The words and a picked quote are
// kept in this browser per item, so a reload keeps them too; files can't
// be, so those wait only while the page stays open. Drafts untouched for a
// month drop out.
const DRAFTS_KEY = 'aisafety-admin-queue:chat-drafts'
const DRAFT_DAYS = 30

interface Draft {
  text: string
  quote: string | null
  at: number
  /** The text is a message that did not go: the line saying so, shown
   *  once when the item next opens. */
  note?: string
}

function readDrafts(): Record<string, Draft> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(DRAFTS_KEY) ?? '{}')
    if (saved && typeof saved === 'object' && !Array.isArray(saved)) {
      return saved as Record<string, Draft>
    }
  } catch {
    // storage refused or garbled: no drafts
  }
  return {}
}

function draftOf(id: string): Draft | null {
  const d = readDrafts()[id]
  return d && typeof d.text === 'string' ? d : null
}

function saveDraft(
  id: string,
  text: string,
  quote: string | null,
  note?: string
) {
  const drafts = readDrafts()
  const cutoff = Date.now() - DRAFT_DAYS * 86_400_000
  for (const [k, d] of Object.entries(drafts)) {
    if (!(d?.at > cutoff)) delete drafts[k]
  }
  if (text.trim() || quote) {
    drafts[id] = { text, quote, at: Date.now(), ...(note ? { note } : {}) }
  } else delete drafts[id]
  try {
    localStorage.setItem(DRAFTS_KEY, JSON.stringify(drafts))
  } catch {
    // storage refused: the draft lasts only while the item stays open
  }
}

// Files waiting to go, per item, while the page stays open.
const draftFiles = new Map<string, Pending[]>()

/** A change to an item's box from a panel that may have closed since:
 *  what the box holds now → what it should hold, files to add in front,
 *  and a line to show under it. */
interface BoxChange {
  text: (box: string) => string
  files?: Pending[]
  note?: string
}

// The panel open on each item now, by item id: a closed panel (Bryce moved
// on while a message was going, or while dictated words were coming back)
// changes the box of the panel open on the same item again, when there is
// one, rather than a draft that panel has already read.
const openBoxes = new Map<string, (change: BoxChange) => void>()

/** Change an item's box: in the panel open on it, else in its draft. */
function changeBox(id: string, change: BoxChange) {
  const open = openBoxes.get(id)
  if (open) {
    open(change)
    return
  }
  const d = draftOf(id)
  saveDraft(id, change.text(d?.text ?? ''), d?.quote ?? null, change.note)
  if (change.files?.length) {
    draftFiles.set(id, [...change.files, ...(draftFiles.get(id) ?? [])])
  }
}

/** A file made here (the pages from Send to Fable), as the box holds it. */
function pendingOf(file: File): Pending {
  return { file, name: file.name, type: file.type, size: file.size }
}

// Pages from Send to Fable for an item whose chat never opened (the Mac is
// off, or the item is not in the list): they wait in its box.
whenNoChat((item, m) =>
  changeBox(item, {
    text: box => withUnsent(box, [m.text]),
    files: m.files.map(pendingOf),
    note: 'The pages from Send to Fable are in the box: press Enter to send them.',
  })
)

/** A typed message with its picked quote, as it is sent: the quote first,
 *  as a markdown quote. */
function asMessage(typed: string, quote: string | null): string {
  return quote
    ? '> ' + quote.replace(/\n+/g, '\n> ') + (typed ? '\n\n' + typed : '')
    : typed
}

// Fable's edits and reply drafts go on the page by themselves, with a
// small Undo (Bryce, 16 Oct 2026: "let's make edits apply automatically,
// and instead have a small Undo Edit button"). They used to apply only
// when the reply finished while its item was open, so one that finished
// after Bryce had moved on waited behind an Apply button (Guidelight AI's
// link, 13–16 Oct 2026). The page now keeps, per item in this browser, the
// time of the newest message it has looked at – anything newer is applied
// when the item next opens – and what each applied reply replaced, so Undo
// works after moving away and back, and after a reload.
const APPLIED_KEY = 'aisafety-admin-queue:chat-applied'

interface Applied {
  /** The newest message looked at ('' for a thread that was empty). */
  seen: string
  /** Per reply (by its time stamp): what applying it replaced. */
  undo: Record<string, Undo>
  at: number
}

function readApplied(): Record<string, Applied> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(APPLIED_KEY) ?? '{}')
    if (saved && typeof saved === 'object' && !Array.isArray(saved)) {
      return saved as Record<string, Applied>
    }
  } catch {
    // storage refused or garbled: nothing kept
  }
  return {}
}

function appliedOf(id: string): Applied | null {
  const a = readApplied()[id]
  return a && typeof a.seen === 'string' ? a : null
}

function saveApplied(id: string, seen: string, undo: Record<string, Undo>) {
  const all = readApplied()
  const cutoff = Date.now() - DRAFT_DAYS * 86_400_000
  for (const [k, a] of Object.entries(all)) {
    if (!(a?.at > cutoff)) delete all[k]
  }
  all[id] = { seen, undo, at: Date.now() }
  try {
    localStorage.setItem(APPLIED_KEY, JSON.stringify(all))
  } catch {
    // storage refused: only replies that land while the item is open apply
  }
}

interface Msg {
  role: 'you' | 'fable' | 'error'
  text?: string
  parts?: Part[]
  attachments?: Attachment[]
  at: string
  /** e.g. "Fable is at its usage limit until … – this reply is from Opus" */
  note?: string
  /** Fable wrote to Airtable while answering: the page re-reads the record. */
  wrote?: boolean
  /** What that reply changed on this item's own listing, read by the Mac
   *  before and after it. */
  changed?: FableChange[]
  /** A new verdict and reasons for the item, when the reply found the flag
   *  out of date (the ```flag block, taken off the text on the Mac;
   *  queue-flag.ts). Written onto the row when the reply lands, and shown
   *  as a card with Undo. */
  flag?: unknown
  /** The reply's ```waiting or ```answer block moved the item into
   *  Waiting on them ("waiting") or brought their answer ("answered"),
   *  written on the Mac (queue-asked.ts): the page reads the row again. */
  waiting?: string
}

/** A flag write that a landed reply started by itself. */
interface AutoFlag {
  /** The reply's time stamp. */
  at: string
  busy: boolean
  error: string | null
}

interface Event {
  type:
    | 'start'
    | 'text'
    | 'tool'
    | 'note'
    | 'switch'
    | 'reset'
    | 'done'
    | 'error'
  text?: string
  label?: string
  message?: Msg
  error?: string
}

/** Shown when a reply's stream stops before it says it is done: the Mac
 *  agent stopped mid-answer, usually a restart. The Mac leaves the same
 *  note in the thread when it starts again (7 Oct 2026: a question about
 *  Athena Mentorship Program, sent a second before a restart, sat there
 *  with nothing under it). */
const CUT_OFF =
  "Fable's reply was cut off – the Queue helper on the Mac stopped. Send your message again."
/** The same for the team's chat, whose helper is on a server. */
const CUT_OFF_TEAM =
  "Fable's reply was cut off – the chat's server stopped answering. Send your message again."

/** How a reply's cards read for this person: whether what they apply goes
 *  with a suggestion Bryce confirms (queue-suggest.ts) rather than their
 *  own Publish or Reject, and whether a suggestion of theirs is waiting on
 *  the item, which holds everything on it still until it is taken back. */
const CardMode = createContext<{ checkFirst: boolean; locked: boolean }>({
  checkFirst: false,
  locked: false,
})

const EDITS_RE = /```edits\s*\n([\s\S]*?)```/g
const REPLY_RE = /```reply\s*\n([\s\S]*?)```/g
const DECLINE_RE = /```decline\s*\n([\s\S]*?)```/g
const BLOCK_RE = /```(edits|reply|decline)\s*\n([\s\S]*?)```/g

/** The fenced blocks Fable's reply may carry: new field values, a new
 *  reply draft (the "Reply if you publish" box) and a new decline (the
 *  "Reply if you reject" box; 23 Nov 2026, UN autonomous weapons talk: the
 *  chat could fill only the publish box, so a decline landed there). All
 *  are applied to the page the moment the reply lands (nothing reaches
 *  Airtable's live records before Accept, and a reply is never sent), so
 *  asking for a change makes the change – Bryce, 14 Sept 2026: "It should
 *  update the actual draft". */
function blocksOf(text: string): {
  edits: Record<string, string> | null
  reply: string | null
  decline: string | null
} {
  let edits: Record<string, string> | null = null
  let reply: string | null = null
  let decline: string | null = null
  for (const m of text.matchAll(EDITS_RE)) edits = parseEdits(m[1]) ?? edits
  for (const m of text.matchAll(REPLY_RE)) reply = m[1].trim() || reply
  for (const m of text.matchAll(DECLINE_RE)) decline = m[1].trim() || decline
  return { edits, reply, decline }
}

/** Values as the page's editors hold them: text, and a list (a
 *  multiple-select) as one comma-separated string. */
function parseEdits(json: string): Record<string, string> | null {
  try {
    const obj = JSON.parse(json) as unknown
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null
    return Object.fromEntries(
      Object.entries(obj as Record<string, unknown>).map(([k, v]) => [
        k,
        typeof v === 'string'
          ? v
          : Array.isArray(v)
            ? v.map(x => String(x)).join(', ')
            : JSON.stringify(v),
      ])
    )
  } catch {
    return null
  }
}

function textOf(msg: Msg): string {
  return (msg.parts ?? []).map(p => (p.t === 'text' ? p.text : '')).join('')
}

/** What an applied reply changed, so Undo can put it back. */
interface Undo {
  /** Each field's edit before (null: the field had none). */
  edits?: Record<string, string | null>
  /** The reply draft before. */
  reply?: string
  /** The "Reply if you reject" box's edit before (null: it showed the
   *  decline written for the reason). */
  decline?: string | null
}

/** What a reply's cards can do once it has landed: put its edits or
 *  drafts on the page (again), or take them back off. */
interface CardActs {
  applyEdits: (usable: Record<string, string>) => void
  applyReply: (text: string) => void
  applyDecline: (text: string) => void
  undoEdits?: () => void
  undoReply?: () => void
  undoDecline?: () => void
}

/** The "Reply if you reject" box as the page shows it now. */
export interface DeclineBox {
  /** What it reads. */
  text: string
  /** The edit on the page (null: the decline written for the reason). */
  edited: string | null
}

/** A decided item, opened from Done today: its cards are read-only and
 *  say what became of them, with no Apply or Undo. */
export interface Decided {
  /** The button the decision was made with: "Publish", "Apply change". */
  label: string
  /** The row's saved edits as the page's editors hold them, when the
   *  decision wrote them to the listing; empty when it wrote nothing (a
   *  rejection). */
  sent: Record<string, string>
  /** The reply draft that went with the decision; null when none did. */
  reply: string | null
  /** The decline that went with a Reject; null when none did. */
  decline: string | null
}

/** The Description length cap for the item's page – the numbers in
 *  ~/Comb/description-rules.md section 1 (events and training 150–220,
 *  every other page at most 180), shown on the edits card so an
 *  over-long proposal is visible at once (16 Sept 2026: a /funding
 *  description arrived at 244 characters and Bryce had to ask). The
 *  Projects table calls the field "Description (short)". */
interface DescCap {
  field: string
  cap: number
}
const PROJECTS_TABLE = 'tblHT29QNgMYKB8iW'
export function descriptionCap(
  item: Pick<QueueItem, 'targetTable' | 'page'>
): DescCap {
  return {
    field:
      item.targetTable === PROJECTS_TABLE
        ? 'Description (short)'
        : 'Description',
    cap: item.page === '/events' || item.page === '/training' ? 220 : 180,
  }
}

/** A description's length against its page's cap, in red once over. */
export function CharCount({ n, cap }: { n: number; cap: number }) {
  return (
    <span className={n > cap ? styles.chatCountOver : styles.chatCount}>
      {n > cap
        ? `${n} characters – over the ${cap} cap`
        : `${n} / ${cap} characters`}
    </span>
  )
}

export default function Chat({
  item,
  agent,
  edits,
  reply,
  decline,
  canEditField,
  decided,
  onSetEdits,
  onSetReply,
  onSetDecline,
  onWrote,
  onRowChanged,
  onReplying,
  onFlag,
  onFableChanges,
  focusTick,
  say = null,
  dictate = false,
  team = null,
  teammates = false,
  checkFirst = false,
  locked = false,
}: {
  item: QueueItem
  /** The agent on the owner's Mac. Null: the team's chat (`team`). */
  agent: AgentInfo | null
  /** The page's pending edits, so an applied change shows as applied. */
  edits: Record<string, string>
  /** The reply draft as the page shows it now (null: the item has none). */
  reply: string | null
  /** The "Reply if you reject" box (null: the item has none – nobody to
   *  reply to, or they already have a decline). */
  decline: DeclineBox | null
  /** Whether the page lets this field be edited (no formulas, no
   *  housekeeping); a change to any other field is left out. */
  canEditField: (field: string) => boolean
  /** Set once the item is decided: nothing applies any more. */
  decided: Decided | null
  /** Replace the page's pending edits. */
  onSetEdits: (edits: Record<string, string>) => void
  /** Set the reply draft as edited on the page (null: as it came). */
  onSetReply: (text: string | null) => void
  /** Set the "Reply if you reject" box as edited on the page (null: the
   *  decline written for the reason). */
  onSetDecline: (text: string | null) => void
  /** A reply that changed Airtable has landed: re-read the live record. */
  onWrote?: () => void
  /** A reply moved the item into or out of Waiting on them on the Mac:
   *  read the row again. */
  onRowChanged?: () => void
  /** Whether a reply is under way in this panel, said each time that
   *  changes and never before the thread is read: the page holds the
   *  item's decisions meanwhile, and reads the item again when the reply
   *  ends (queue-chat-replying.ts). Null as the panel closes with nothing
   *  under way: its word no longer stands. */
  onReplying?: (on: boolean | null) => void
  /** Write a flag update onto the row, or undo it; resolves to an error
   *  to show, or null. */
  onFlag: (
    body: { flag: FlagUpdate } | { undo: true }
  ) => Promise<string | null>
  /** The fields Fable has changed on the listing so far in this thread. */
  onFableChanges?: (changes: FableChange[]) => void
  /** Bumped by the F key: focus the box. */
  focusTick: number
  /** A message a button on the page sends here, as if typed: a new `tick`
   *  is a new press (the note card's "Ask Fable to carry on"). */
  say?: { text: string; tick: number } | null
  /** The Mac can turn speech into text: Cmd+D and the mic dictate. */
  dictate?: boolean
  /** With no `agent`: the team's chat, whether its server is online, and
   *  a count that moves with each read of the list. */
  team?: { online: boolean; tick: number } | null
  /** The owner's chat, with the team's server online: the teammates'
   *  chats on this item are read through it and shown beside his own. */
  teammates?: boolean
  /** Their decisions are suggestions Bryce confirms: what the chat puts
   *  on the page goes with the suggestion. */
  checkFirst?: boolean
  /** A suggestion of theirs waits on the item: nothing on it changes until
   *  it is taken back. */
  locked?: boolean
}) {
  // The team's chat, not the Mac's.
  const isTeam = agent === null
  const noAnswer = isTeam
    ? "The chat's server did not answer."
    : 'The Mac agent did not answer.'
  const lockedRef = useRef(locked)
  lockedRef.current = locked
  // null while the history is loading
  const [messages, setMessages] = useState<Msg[] | null>(null)
  // The other people's chats on this item (queue-chat-shared.ts): the
  // teammates' from the team's agent, the owner's from the Mac's copy.
  // Shown beside this chat's own messages, never applied.
  const [teamOthers, setTeamOthers] = useState<OtherThread[]>([])
  const [copies, setCopies] = useState<OtherThread[]>([])
  const others = useMemo(
    () => otherMessages([...copies, ...teamOthers]),
    [copies, teamOthers]
  )
  // The Mac is still answering a message sent earlier (page reloaded), or
  // is holding messages it has yet to answer.
  const [pending, setPending] = useState(false)
  // The reply being streamed now.
  const [live, setLive] = useState<Part[] | null>(null)
  const [note, setNote] = useState<string | null>(null)
  // What was typed here before, if Bryce left this item mid-message.
  const [text, setText] = useState(() => draftOf(item.id)?.text ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // A message that did not go is back in the box: the line saying so
  // (queue-chat-unsent.ts). Kept apart from `error`, which the thread's
  // load clears.
  const [unsent, setUnsent] = useState<string | null>(
    () => draftOf(item.id)?.note ?? null
  )
  // Text picked out of the panel to answer to: the Reply button that
  // appears over a selection, and the quote it leaves on the message.
  const [pick, setPick] = useState<{
    text: string
    x: number
    y: number
  } | null>(null)
  const [quote, setQuote] = useState<string | null>(
    () => draftOf(item.id)?.quote ?? null
  )
  // Messages typed while Fable was still answering wait their turn: the
  // reply being written is finished first, and each waiting message goes
  // as soon as the one before it has been answered, in order – like the
  // Claude Code app (Bryce, 18 Nov 2026: "sending another message should
  // behave just like in Claude Code, where the previous message gets
  // answered first"). From 15 Sept 2026 until then a new message stopped
  // the reply being written. Only Stop stops a reply now.
  const [queued, setQueued] = useState<{ text: string; files: Pending[] }[]>([])
  // Waiting messages the Mac is holding: sent to it while it was still
  // answering (the panel closed with messages waiting, or another window
  // sent one). It answers them by itself, in order, and they come before
  // the ones still waiting on this page.
  const [held, setHeld] = useState<Held[]>([])
  // Files waiting to go with the next message, and whether one is being
  // dragged over the panel right now.
  const [files, setFiles] = useState<Pending[]>(
    () => draftFiles.get(item.id) ?? []
  )
  const [dragging, setDragging] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const dragDepth = useRef(0)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const endRef = useRef<HTMLDivElement>(null)
  const rowRef = useRef<HTMLDivElement>(null)
  const phone = usePhone()
  const mac = useMac()
  // The page's current values, readable from inside stream handlers.
  const editsRef = useRef(edits)
  editsRef.current = edits
  const cap = descriptionCap(item)
  const replyRef = useRef(reply)
  replyRef.current = reply
  const declineRef = useRef(decline)
  declineRef.current = decline
  const itemRef = useRef(item)
  itemRef.current = item
  const onFlagRef = useRef(onFlag)
  onFlagRef.current = onFlag
  // The flag write a landed reply started by itself (putFlag): its card
  // says it is on its way, then shows any error.
  const [autoFlag, setAutoFlag] = useState<AutoFlag | null>(null)
  // What this browser kept for the item last time: the newest message it
  // looked at, and what each applied reply replaced (APPLIED_KEY).
  const [kept] = useState(() => appliedOf(item.id))
  // Per reply (by its time stamp): what applying it changed, for Undo.
  const undoRef = useRef<Record<string, Undo>>(kept?.undo ?? {})
  // The newest message looked at; null until the thread first loads in a
  // browser that had not seen it before.
  const seenAtRef = useRef<string | null>(kept?.seen ?? null)
  const keep = useCallback(() => {
    if (seenAtRef.current !== null) {
      saveApplied(item.id, seenAtRef.current, undoRef.current)
    }
  }, [item.id])
  // Whether this item is still the open one. A reply's stream outlives the
  // panel when Bryce moves on mid-answer; what lands after that is left
  // for the next time the item opens (it is newer than seenAtRef), rather
  // than applied on top of the edits as they stood when he left.
  const mountedRef = useRef(false)
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])
  /** Note a message as looked at, once its blocks are applied. */
  const markSeen = useCallback(
    (at: string) => {
      if (!mountedRef.current) return
      if (seenAtRef.current === null || at > seenAtRef.current) {
        seenAtRef.current = at
        keep()
      }
    },
    [keep]
  )
  // How many messages the page has already looked at for blocks to apply.
  const seenRef = useRef<number | null>(null)
  // Whether the thread has loaded from the Mac yet.
  const loadedRef = useRef(false)

  // The page's changed fields list what Fable changed on the listing.
  const onChangesRef = useRef(onFableChanges)
  onChangesRef.current = onFableChanges
  useEffect(() => {
    if (messages) onChangesRef.current?.(fableChangesOf(messages))
  }, [messages])

  /** Put a reply's field values on the page, keeping what they replace
   *  for its Undo. The refs move at once, so a second reply applied in the
   *  same breath builds on this one rather than on what came before. */
  const putEdits = useCallback(
    (at: string, usable: Record<string, string>) => {
      const before = editsRef.current
      const moved = Object.keys(usable).filter(k => before[k] !== usable[k])
      if (!moved.length) return
      undoRef.current[at] = {
        ...undoRef.current[at],
        edits: Object.fromEntries(moved.map(k => [k, before[k] ?? null])),
      }
      const next = { ...before, ...usable }
      editsRef.current = next
      onSetEdits(next)
      keep()
    },
    [keep, onSetEdits]
  )
  /** The same for a reply's new reply draft. */
  const putReply = useCallback(
    (at: string, text: string) => {
      const before = replyRef.current
      if (before === null || before === text) return
      undoRef.current[at] = { ...undoRef.current[at], reply: before }
      replyRef.current = text
      onSetReply(text)
      keep()
    },
    [keep, onSetReply]
  )
  /** The same for a reply's new decline, into the "Reply if you reject"
   *  box. */
  const putDecline = useCallback(
    (at: string, text: string) => {
      const before = declineRef.current
      if (before === null || before.text === text) return
      undoRef.current[at] = { ...undoRef.current[at], decline: before.edited }
      declineRef.current = { text, edited: text }
      onSetDecline(text)
      keep()
    },
    [keep, onSetDecline]
  )
  /** A reply's new flag onto the Queue row, as the card's button does it,
   *  unless the row already says it. Undo is the row's own (flag_before),
   *  so it lasts past a reload without anything kept here. */
  const putFlag = useCallback((msg: Msg) => {
    const parsed = parseFlag(msg.flag, itemRef.current.type)
    if ('error' in parsed || flagShown(itemRef.current, parsed.flag)) return
    setAutoFlag({ at: msg.at, busy: true, error: null })
    void onFlagRef.current({ flag: parsed.flag }).then(failed => {
      if (mountedRef.current) {
        setAutoFlag({ at: msg.at, busy: false, error: failed })
      }
    })
  }, [])

  /** Apply the blocks in a reply that has just arrived. `withFlag` is off
   *  for all but the newest of several replies applied at once: each flag
   *  write replaces the one before, and two sent together would race. */
  const applyFrom = useCallback(
    (msg: Msg, withFlag = true) => {
      if (msg.role !== 'fable' || !mountedRef.current) return
      if (msg.wrote) onWrote?.()
      if (msg.waiting) onRowChanged?.()
      // A decided item keeps what went with its decision: a reply that
      // lands after it changes nothing on the page. Nor does one that lands
      // while their own suggestion holds the item (its cards say so).
      if (decided || lockedRef.current) return
      const {
        edits: proposed,
        reply: draft,
        decline: no,
      } = blocksOf(textOf(msg))
      if (proposed) {
        const usable = Object.fromEntries(
          Object.entries(proposed).filter(([k]) => canEditField(k))
        )
        if (Object.keys(usable).length) putEdits(msg.at, usable)
      }
      if (draft) putReply(msg.at, draft)
      if (no) putDecline(msg.at, no)
      if (withFlag && msg.flag !== undefined) putFlag(msg)
    },
    [
      canEditField,
      decided,
      onWrote,
      onRowChanged,
      putDecline,
      putEdits,
      putFlag,
      putReply,
    ]
  )
  // Read through a ref by loadHistory, so that it changes only with the
  // item. The page hands down new callbacks on every render, and each
  // loaded history re-renders the page (the changed fields above): with
  // applyFrom as a dependency the history reloaded the
  // moment it landed, thousands of times a minute, and an expired token
  // turned that into 2.4 million refusals in the Mac agent's log (7 Oct 2026).
  const applyFromRef = useRef(applyFrom)
  applyFromRef.current = applyFrom

  /** Forget one part of a reply's Undo once it has been used. */
  const dropUndo = (at: string, part: keyof Undo) => {
    const rest = { ...undoRef.current[at] }
    delete rest[part]
    if (rest.edits || rest.reply !== undefined || rest.decline !== undefined)
      undoRef.current[at] = rest
    else delete undoRef.current[at]
    keep()
  }

  /** What a landed reply's cards can do: its edits and its drafts each
   *  have their own Undo, and their own Apply once taken back off. */
  const actsFor = (msg: Msg): CardActs => {
    const u = undoRef.current[msg.at]
    const edits = u?.edits
    const draft = u?.reply
    const no = u?.decline
    return {
      applyEdits: usable => putEdits(msg.at, usable),
      applyReply: text => putReply(msg.at, text),
      applyDecline: text => putDecline(msg.at, text),
      undoEdits: edits
        ? () => {
            const next = { ...editsRef.current }
            for (const [k, v] of Object.entries(edits)) {
              if (v === null) delete next[k]
              else next[k] = v
            }
            editsRef.current = next
            onSetEdits(next)
            dropUndo(msg.at, 'edits')
          }
        : undefined,
      undoReply:
        draft !== undefined
          ? () => {
              replyRef.current = draft
              onSetReply(draft)
              dropUndo(msg.at, 'reply')
            }
          : undefined,
      undoDecline:
        no !== undefined
          ? () => {
              const box = declineRef.current
              if (box) declineRef.current = { ...box, edited: no }
              onSetDecline(no)
              dropUndo(msg.at, 'decline')
            }
          : undefined,
    }
  }

  // The page gets a fresh token with every list refresh (each minute, and
  // on coming back to the tab), so it is read through a ref: a new token
  // must not reload the thread. It did, and a reload that landed before the
  // Mac had saved the message just sent took it off the screen while Fable
  // answered (15 Oct 2026, "Didn't we get contacted about this?" on
  // Organization Builders Program).
  const tokenRef = useRef(agent?.token)
  tokenRef.current = agent?.token
  const port = agent?.port
  const macCall = useCallback(
    (path: string, body: Record<string, unknown>) =>
      fetch(`http://127.0.0.1:${port}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...body, id: item.id, token: tokenRef.current }),
        cache: 'no-store',
      }),
    [port, item.id]
  )
  // The team's chat: the same request, left with the site for the server's
  // agent, and its answer read back as the same kind of Response
  // (queue-team-chat-transport.ts). The site says who is asking, so no
  // token goes with it.
  const teamCall = useCallback(
    (path: string, body: Record<string, unknown>) =>
      teamChatFetch(path, { ...body, id: item.id }),
    [item.id]
  )
  const call = isTeam ? teamCall : macCall

  /** A file from an earlier message, back from the Mac. */
  const fetchFile = useCallback(
    async (file: string) => {
      const res = await call('/chat/file', { file })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      return res.blob()
    },
    [call]
  )

  const loadHistory = useCallback(async () => {
    const res = await call('/chat/history', {})
    const data = (await res.json()) as {
      ok?: boolean
      error?: string
      messages?: Msg[]
      pending?: boolean
      waiting?: Held[]
      others?: unknown
    }
    if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`)
    // The team's agent sends the other teammates' chats on the item along.
    if (isTeam) setTeamOthers(cleanTeamOthers(data.others))
    const list = data.messages ?? []
    // A reply that landed since the page last looked applies its blocks:
    // one that came while this item stayed open (the pending poll), and
    // one that came while Bryce was on another item or the page was shut
    // (newer than the last message this browser looked at). Older ones
    // were applied when they came, and are on the row. Of several new
    // flags only the newest is written.
    const since = seenAtRef.current
    const fresh =
      seenRef.current !== null
        ? list.slice(seenRef.current)
        : since !== null
          ? list.filter(m => m.at > since)
          : []
    const newestFlag = fresh.findLast(
      m => m.role === 'fable' && m.flag !== undefined
    )
    for (const msg of fresh) applyFromRef.current(msg, msg === newestFlag)
    seenRef.current = list.length
    markSeen(list.reduce((a, m) => (m.at > a ? m.at : a), ''))
    loadedRef.current = true
    setMessages(list)
    setPending(Boolean(data.pending))
    // An older helper on the Mac sends no waiting list.
    setHeld(
      Array.isArray(data.waiting)
        ? data.waiting.filter(
            w => w && typeof w.text === 'string' && typeof w.at === 'string'
          )
        : []
    )
    return { list, pending: Boolean(data.pending) }
  }, [call, markSeen, isTeam])

  // The thread loads once per item. One that could not load (the Mac was
  // down, or the token had run out) tries again with the page's next token.
  const triedRef = useRef(false)
  useEffect(() => {
    if (loadedRef.current) return
    // The team's chat, with its server offline: one try (the page's word
    // on it can be a minute old), then none until it is back.
    if (isTeam && team && !team.online && triedRef.current) return
    let alive = true
    // The team's try outlives a new read of the list (which only moves
    // `tick`): with its server offline there is no next try to report.
    const stillWanted = () => alive || (isTeam && mountedRef.current)
    const go = () => {
      triedRef.current = true
      loadHistory().then(
        () => {
          if (stillWanted()) setError(null)
        },
        e => {
          if (!stillWanted()) return
          setMessages([])
          setError(e instanceof Error ? e.message : noAnswer)
        }
      )
    }
    // The team's thread is asked for through the site, a request each: an
    // item only passed on the way to another is not asked about at all.
    // The Mac's is read at once, as it always was.
    const wait = isTeam ? setTimeout(go, TEAM_OPEN_MS) : null
    if (!isTeam) go()
    return () => {
      alive = false
      if (wait) clearTimeout(wait)
    }
    // The team's chat has no token: it tries again with each read of the
    // list (once a minute) while its server is online.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadHistory, agent?.token, team?.online, team?.tick])

  // A reply still being written on the Mac lands in the history when done.
  // Never a second read while one is still out: through the site a read
  // can wait half a minute for a server that is not there, and they would
  // pile up. While the page knows the team's server is offline it looks
  // less often.
  const readThread = useMemo(() => oneAtATime(loadHistory), [loadHistory])
  const teamOffline = isTeam && team !== null && !team.online
  useEffect(() => {
    if (!pending) return
    const t = setInterval(readThread, threadPollMs(teamOffline))
    return () => clearInterval(t)
  }, [pending, readThread, teamOffline])

  // The other people's chats on this item, read when it opens and again
  // each minute while it stays open and the tab is in view. For the team:
  // the owner's copy from the site (the teammates' come with their own
  // thread, read again here). For the owner: the teammates', through the
  // team's relay. A failed read leaves the last ones shown; this chat works
  // without them.
  useEffect(() => {
    if (!isTeam && !teammates) return
    let alive = true
    const read = async (first: boolean) => {
      if (!first && document.hidden) return
      try {
        if (isTeam) {
          const res = await fetch(
            `/api/admin/queue/chat/shared?id=${encodeURIComponent(item.id)}`,
            { cache: 'no-store' }
          )
          const data = (await res.json()) as {
            threads?: unknown
            error?: string
          }
          if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`)
          if (alive) setCopies(cleanThreads(data.threads))
          if (!first && !teamOffline) void readThread()
        } else {
          const res = await teamChatFetch('/chat/history', { id: item.id })
          const data = (await res.json()) as {
            others?: unknown
            error?: string
          }
          if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`)
          if (alive) setTeamOthers(cleanTeamOthers(data.others))
        }
      } catch (e) {
        console.warn(
          "[queue-chat] the others' chats on this item could not be read:",
          e instanceof Error ? e.message : e
        )
      }
    }
    void read(true)
    const t = setInterval(() => void read(false), OTHERS_POLL_MS)
    return () => {
      alive = false
      clearInterval(t)
    }
  }, [isTeam, teammates, item.id, readThread, teamOffline])

  // Only a fresh press of F focuses the box. The count lives on the page and
  // outlives this component (it remounts per item), so a mount that sees an
  // old count must not focus: that put the cursor in the box on every switch
  // of item, and the letter shortcuts stopped working (Bryce, 15 Sept 2026).
  const focusSeen = useRef(focusTick)
  useEffect(() => {
    if (focusTick === focusSeen.current) return
    focusSeen.current = focusTick
    inputRef.current?.focus()
  }, [focusTick])

  // Keep the newest words in view – the panel is its own scroll box – but
  // after the thread first opens, only while the panel is already at its
  // foot. Scrolled up to read something, the view stays put when a message
  // goes, Fable starts thinking, writes or finishes (Bryce, 30 Sept 2026:
  // "it jumps the viewer to the bottom"). An item that came back or was
  // reviewed again since the chat's last word opens at the panel's top
  // instead, on Fable's verdict (reviewNewerThanChat). The panel stays on
  // the page from one item to the next, so it is put there, not left.
  const atFootRef = useRef(true)
  const openedRef = useRef(false)
  useEffect(() => {
    const box = inputRef.current?.closest<HTMLElement>('[data-chat-scroll]')
    if (!box) return
    const onScroll = () => {
      atFootRef.current =
        box.scrollHeight - box.scrollTop - box.clientHeight < 40
    }
    box.addEventListener('scroll', onScroll)
    return () => box.removeEventListener('scroll', onScroll)
  }, [])
  useEffect(() => {
    const opening = messages !== null && !openedRef.current
    if (opening) openedRef.current = true
    if (phone) {
      // There the panel is part of the page, which scrolls as one: opening
      // an item leaves it at its top, and the page follows an answer only
      // while the box to type in is on screen or just under its foot.
      const row = rowRef.current
      const at = row?.getBoundingClientRect()
      if (!opening && live && row && at) {
        if (at.bottom > 0 && at.top < window.innerHeight + 240) {
          row.scrollIntoView({ block: 'nearest' })
        }
      }
      return
    }
    if (!opening && !atFootRef.current) return
    const box = endRef.current?.closest<HTMLElement>('[data-chat-scroll]')
    if (!box) return
    const newest = (messages ?? []).reduce((a, m) => (m.at > a ? m.at : a), '')
    if (opening && reviewNewerThanChat(item, newest || null)) {
      box.scrollTop = 0
      atFootRef.current = box.scrollHeight - box.clientHeight < 40
      return
    }
    box.scrollTop = box.scrollHeight
    // Only the opening reads the item: a list refresh must not scroll.
    // Nor does turning a phone on its side.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages, live, note, queued, held])

  // Select words anywhere in the panel (Fable's verdict included) and a
  // Reply button appears by them; it quotes them into the next message,
  // the way the Claude desktop app does (Bryce, 14 Sept 2026). The panel
  // is found from the box to type in, which is always on the page.
  /** The words selected in the panel right now, if any. */
  const selectedInPanel = () => {
    const box = inputRef.current?.closest<HTMLElement>('[data-chat-scroll]')
    const sel = window.getSelection()
    // As Markdown, so a quoted link keeps its address (quoteOf).
    const picked = sel ? quoteOf(sel) : ''
    if (
      !box ||
      !sel ||
      sel.isCollapsed ||
      !picked ||
      !sel.anchorNode ||
      !box.contains(sel.anchorNode) ||
      document.activeElement === inputRef.current
    ) {
      return null
    }
    return { text: picked, rect: sel.getRangeAt(0).getBoundingClientRect() }
  }
  const selectedRef = useRef(selectedInPanel)
  selectedRef.current = selectedInPanel
  useEffect(() => {
    const read = () => {
      const got = selectedRef.current()
      setPick(got && { text: got.text, x: got.rect.left, y: got.rect.bottom })
    }
    const onUp = () => setTimeout(read, 0)
    const onChange = () => {
      if (window.getSelection()?.isCollapsed) setPick(null)
    }
    document.addEventListener('mouseup', onUp)
    document.addEventListener('selectionchange', onChange)
    document.addEventListener('scroll', onChange, true)
    return () => {
      document.removeEventListener('mouseup', onUp)
      document.removeEventListener('selectionchange', onChange)
      document.removeEventListener('scroll', onChange, true)
    }
  }, [])

  const takeQuote = () => {
    if (!pick) return
    setQuote(pick.text)
    setPick(null)
    window.getSelection()?.removeAllRanges()
    inputRef.current?.focus()
  }

  /** Files picked with the clip, pasted into the box or dropped on the
   *  panel: shown as chips until the next message takes them. */
  const addFiles = (list: Iterable<File>) => {
    const next = [...files]
    const problems: string[] = []
    // The team's chat goes through the site, which takes far less at once
    // than the Mac does: its files are counted together.
    let total = next.reduce((n, f) => n + f.size, 0)
    for (const f of Array.from(list)) {
      if (next.length >= MAX_FILES) {
        problems.push(`Up to ${MAX_FILES} files per message.`)
        break
      }
      if (isTeam && total + f.size > TEAM_FILES_MAX_BYTES) {
        problems.push(
          `${f.name || 'That file'} is too big to send here: the files in one message can add up to 2.5 MB.`
        )
        continue
      }
      if (f.size > MAX_FILE_BYTES) {
        problems.push(`${f.name} is over 15 MB.`)
        continue
      }
      total += f.size
      next.push({
        file: f,
        name: f.name || 'image.png',
        type: f.type,
        size: f.size,
        url: f.type.startsWith('image/') ? URL.createObjectURL(f) : undefined,
      })
    }
    setFiles(next)
    setError(problems.length ? problems.join(' ') : null)
    inputRef.current?.focus()
  }

  const dropFile = (i: number) => {
    setFiles(cur => {
      const f = cur[i]
      if (f?.url) URL.revokeObjectURL(f.url)
      return cur.filter((_, j) => j !== i)
    })
  }

  // A file dragged over the panel: a dashed frame says it can be dropped.
  // Enter/leave fire for every child, so a depth count tells the real leave.
  const hasFiles = (e: React.DragEvent) =>
    Array.from(e.dataTransfer.types).includes('Files')
  const onDragEnter = (e: React.DragEvent) => {
    if (!hasFiles(e)) return
    e.preventDefault()
    dragDepth.current++
    setDragging(true)
  }
  const onDragOver = (e: React.DragEvent) => {
    if (!hasFiles(e)) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'copy'
  }
  const onDragLeave = (e: React.DragEvent) => {
    if (!hasFiles(e)) return
    dragDepth.current = Math.max(0, dragDepth.current - 1)
    if (dragDepth.current === 0) setDragging(false)
  }
  const onDrop = (e: React.DragEvent) => {
    if (!hasFiles(e)) return
    e.preventDefault()
    dragDepth.current = 0
    setDragging(false)
    addFiles(e.dataTransfer.files)
  }

  const handle = (ev: Event) => {
    switch (ev.type) {
      case 'text':
        setLive(p => {
          const parts = p ? [...p] : []
          const last = parts[parts.length - 1]
          if (last && last.t === 'text') {
            parts[parts.length - 1] = {
              t: 'text',
              text: last.text + (ev.text ?? ''),
            }
          } else {
            parts.push({ t: 'text', text: ev.text ?? '' })
          }
          return parts
        })
        break
      case 'tool':
        setLive(p => [...(p ?? []), { t: 'tool', label: ev.label ?? '' }])
        break
      case 'note':
        setLive(p => [...(p ?? []), { t: 'note', label: ev.label ?? '' }])
        break
      case 'switch':
        setNote(ev.text ?? null)
        setLive([])
        break
      case 'reset':
        setLive([])
        break
      case 'done':
        if (ev.message) {
          const msg = ev.message
          applyFrom(msg)
          setMessages(m => [...(m ?? []), msg])
          seenRef.current = (seenRef.current ?? 0) + 1
          markSeen(msg.at)
        }
        setLive(null)
        setNote(null)
        break
      case 'error':
        seenRef.current = (seenRef.current ?? 0) + 1
        setMessages(m => [
          ...(m ?? []),
          {
            role: 'error',
            text: ev.error ?? 'Fable could not answer.',
            at: '',
          },
        ])
        setLive(null)
        setNote(null)
        break
      default:
        break
    }
  }

  /** Enter: what was typed goes now; while Fable is still answering it
   *  waits its turn and goes when that reply is done (the Mac takes one
   *  message per item at a time). */
  const submit = (typedText: string = text) => {
    const typed = typedText.trim()
    if (!typed && !quote && files.length === 0) return
    // The quote goes first, as a markdown quote, then what was typed.
    const msg = asMessage(typed, quote)
    const going = files
    setText('')
    setQuote(null)
    setFiles([])
    setUnsent(null)
    if (inputRef.current) inputRef.current.style.height = 'auto'
    if (busy || pending) {
      // The reply being written carries on; the effect below sends this
      // one when it ends.
      setQueued(q => [...q, { text: msg, files: going }])
      return
    }
    void deliver(msg, going)
  }

  /** The reply's stream stopped without ending. Re-read the thread: a Mac
   *  that is still answering lands the reply through the pending poll, and
   *  one that restarted has put the note in the thread itself. A Mac that
   *  is down (or left the message unanswered) gets the note here. */
  const cutOff = async () => {
    setLive(null)
    setNote(null)
    try {
      const { list, pending } = await loadHistory()
      if (pending || list[list.length - 1]?.role !== 'you') return
    } catch {
      // The Mac is not answering yet (a restart takes a few seconds).
    }
    seenRef.current = (seenRef.current ?? 0) + 1
    setMessages(m => [
      ...(m ?? []),
      { role: 'error', text: isTeam ? CUT_OFF_TEAM : CUT_OFF, at: '' },
    ])
  }

  const deliver = async (msg: string, going: Pending[]) => {
    setError(null)
    setBusy(true)
    const sent = asSent(going)
    const mine: Msg = {
      role: 'you',
      text: msg,
      at: new Date().toISOString(),
      ...(sent.length ? { attachments: sent } : {}),
    }
    setMessages(m => [...(m ?? []), mine])
    seenRef.current = (seenRef.current ?? 0) + 1
    setLive([])
    // Every reply ends with a done or error event; a stream that stops
    // without one was cut off.
    let streaming = false
    let ended = false
    try {
      // The files go as base64 beside the words; the Mac saves them and
      // lists their paths under the message for Fable.
      const attachments = await Promise.all(
        going.map(async f => ({
          name: f.name,
          type: f.type,
          data: await base64Of(f.file),
        }))
      )
      // What the others wrote on the item since this chat's last message,
      // so Fable here knows (~/Queue/chat.py, others_section).
      const last = (messages ?? []).reduce((a, m) => (m.at > a ? m.at : a), '')
      const told = othersSince(others, last)
      const res = await call('/chat', {
        message: msg,
        ...(attachments.length ? { attachments } : {}),
        ...(told.length ? { others: told } : {}),
      })
      if (res.status === 202) {
        // The Mac was still answering, or holds earlier messages: it keeps
        // this one and answers it in turn. It is on the Mac's waiting list
        // now, not in the thread, so the copy put there above comes back
        // out and the thread is read again (the pending poll then lands
        // the replies as they finish).
        const data = (await res.json().catch(() => ({}))) as { at?: string }
        setMessages(m => (m ?? []).filter(x => x !== mine))
        seenRef.current = Math.max(0, (seenRef.current ?? 1) - 1)
        setLive(null)
        setNote(null)
        try {
          await loadHistory()
        } catch {
          setHeld(h => [
            ...h,
            {
              text: msg,
              at: data.at ?? mine.at,
              ...(sent.length ? { attachments: sent } : {}),
            },
          ])
          setPending(true)
        }
        return
      }
      if (!res.ok || !res.body) {
        const data = (await res.json().catch(() => ({}))) as { error?: string }
        throw new Error(data.error ?? `HTTP ${res.status}`)
      }
      const reader = res.body.getReader()
      streaming = true
      const decoder = new TextDecoder()
      let buf = ''
      for (;;) {
        const { value, done } = await reader.read()
        if (done) break
        buf += decoder.decode(value, { stream: true })
        let cut = buf.indexOf('\n\n')
        while (cut >= 0) {
          const chunk = buf.slice(0, cut)
          buf = buf.slice(cut + 2)
          for (const line of chunk.split('\n')) {
            if (!line.startsWith('data: ')) continue
            try {
              const ev = JSON.parse(line.slice(6)) as Event
              if (ev.type === 'done' || ev.type === 'error') ended = true
              handle(ev)
            } catch {
              // a half line; the next chunk completes it
            }
          }
          cut = buf.indexOf('\n\n')
        }
      }
      if (!ended) await cutOff()
    } catch (e) {
      if (streaming && !ended) {
        await cutOff()
      } else if (!streaming) {
        // The Mac never took it (it said no, or did not answer): the
        // message comes out of the thread and goes back in the box, so
        // moving to another item and back can't lose it. In this panel,
        // or, if Bryce has moved on since, the panel open on the item now
        // or its draft (changeBox).
        setMessages(m => (m ?? []).filter(x => x !== mine))
        seenRef.current = Math.max(0, (seenRef.current ?? 1) - 1)
        setLive(null)
        setNote(null)
        const why =
          e instanceof Error && !(e instanceof TypeError) ? e.message : noAnswer
        changeBox(item.id, {
          text: box => withUnsent(box, [msg]),
          files: going,
          note: notSentNote(why),
        })
      } else {
        setError(e instanceof Error ? e.message : noAnswer)
        setLive(null)
        setNote(null)
      }
    } finally {
      setBusy(false)
    }
  }

  // The next waiting message goes the moment the reply before it ends –
  // finished or stopped with Stop – and the Mac has none of its own left
  // to answer (one it was still writing after a reload, or ones it holds).
  const deliverRef = useRef(deliver)
  deliverRef.current = deliver

  // "Show Fable the site" (send-to-fable.ts, 10 Dec 2026): the pages of
  // the listing's site that Bryce or Rob opened in their own Chrome arrive
  // as a file, in a message of their own. They wait for the thread to be
  // read, then go like a message typed while Fable answers (after any reply
  // under way), so nothing typed in the box is touched.
  const fableSite = useSendToFable()
  const [pagesIn, setPagesIn] = useState<PagesMessage[]>([])
  const [siteBusy, setSiteBusy] = useState(false)
  useEffect(
    () => takePages(item.id, m => setPagesIn(p => [...p, m])),
    [item.id]
  )
  useEffect(() => {
    if (messages === null || pagesIn.length === 0) return
    setQueued(q => [
      ...q,
      ...pagesIn.map(m => ({ text: m.text, files: m.files.map(pendingOf) })),
    ])
    setPagesIn([])
  }, [messages, pagesIn])
  const siteUrl = /^https?:\/\//i.test(item.url ?? '') ? item.url : null
  const recording = fableSite.recording
  const recordingHere =
    recording !== null &&
    (recording.item === item.id || recording.item === null)
  const siteAction = async (
    run: () => Promise<{ ok: boolean; error: string | null }>
  ) => {
    setSiteBusy(true)
    const r = await run()
    setSiteBusy(false)
    if (!r.ok) setError(r.error ?? 'Send to Fable did not answer.')
  }
  const queuedRef = useRef(queued)
  queuedRef.current = queued
  useEffect(() => {
    if (busy || pending || queued.length === 0) return
    const [next, ...rest] = queued
    queuedRef.current = rest
    setQueued(rest)
    void deliverRef.current(next.text, next.files)
  }, [busy, pending, queued])

  // A button on the page sends a message: it goes through the same line, so
  // what is typed in the box stays. As with the F key, a mount that sees an
  // old press sends nothing.
  const saySeen = useRef(say?.tick ?? 0)
  useEffect(() => {
    if (!say || say.tick === saySeen.current) return
    saySeen.current = say.tick
    setQueued(q => [...q, { text: say.text, files: [] }])
  }, [say])

  // The page is told whether a reply is under way here, so it can hold the
  // item's decisions until it ends and read the item again then
  // (queue-chat-replying.ts). Nothing is said before the thread is read:
  // the panel does not know yet whether the server is still answering.
  // Nor when the panel closes mid-reply (he moved to another item): the
  // reply carries on, and the panel says again when he is back.
  const replyingNow = panelReplying({
    loaded: messages !== null,
    busy,
    pending,
    queued: queued.length,
  })
  const onReplyingRef = useRef(onReplying)
  onReplyingRef.current = onReplying
  const saidReplying = useRef<boolean | null>(null)
  useEffect(() => {
    if (replyingNow === null) return
    saidReplying.current = replyingNow
    onReplyingRef.current?.(replyingNow)
  }, [replyingNow])
  // Closing with nothing under way, the panel takes its word back; closing
  // mid-reply it leaves its "yes" standing.
  useEffect(
    () => () => {
      if (saidReplying.current === false) onReplyingRef.current?.(null)
    },
    []
  )

  // Messages still waiting when the panel closes – Bryce moved to another
  // item before the reply ahead of them ended – go to the Mac anyway, each
  // as its own message and in order. The Mac holds them (202) until that
  // reply is done, answers them in the background, and the item shows
  // under "Fable chats". Before 8 Oct 2026 they were thrown away (Mexico
  // Tech Policy Panel); until 18 Nov 2026 they went as one joined message.
  // One the Mac doesn't take goes back in the item's box, with the ones
  // after it (10 Dec 2026): before, it was only written to the console.
  const callRef = useRef(call)
  callRef.current = call
  const sendAnyway = async (list: { text: string; files: Pending[] }[]) => {
    for (const [i, q] of list.entries()) {
      let why: string
      try {
        const attachments = await Promise.all(
          q.files.map(async f => ({
            name: f.name,
            type: f.type,
            data: await base64Of(f.file),
          }))
        )
        const body = attachments.length
          ? { message: q.text, attachments }
          : { message: q.text }
        let res = await callRef.current('/chat', body)
        if (res.status === 409) {
          // A helper on the Mac from before 18 Nov 2026 takes no message
          // while it answers: it stops that reply and answers both, as
          // it always did.
          await callRef.current('/chat/interrupt', {}).catch(() => {})
          res = await callRef.current('/chat', body)
        }
        if (res.ok) {
          // A 200 is the reply's stream: the Mac keeps answering after the
          // page lets go of it. A 202 is the Mac holding the message.
          await res.body?.cancel().catch(() => {})
          continue
        }
        const data = (await res.json().catch(() => ({}))) as {
          error?: string
        }
        why = data.error ?? `HTTP ${res.status}`
      } catch (e) {
        why =
          e instanceof Error && !(e instanceof TypeError) ? e.message : noAnswer
      }
      console.warn(
        `Queue chat: a message was not taken (${why}); it is back in the box`
      )
      const back = list.slice(i)
      changeBox(item.id, {
        text: box =>
          withUnsent(
            box,
            back.map(b => b.text)
          ),
        files: back.flatMap(b => b.files),
        note: notSentNote(why),
      })
      return
    }
  }
  const sendAnywayRef = useRef(sendAnyway)
  sendAnywayRef.current = sendAnyway
  useEffect(
    () => () => {
      const waiting = queuedRef.current
      if (waiting.length) void sendAnywayRef.current(waiting)
    },
    []
  )

  // Dictation (Bryce, 5 Nov 2026: "For Queue Fable chat, can we add
  // dictation using Command D, just like in the normal Claude Code app?").
  // Cmd+D anywhere on the page, or the mic, starts it; Cmd+D again puts the
  // words in the box, Enter puts them in and sends, Esc throws them away.
  // The Mac turns the recording into words (~/Queue/dictate.py), so they
  // are as good as its Whisper model and nothing goes to another service.
  // Since 17 Nov 2026 the words show in the box as he speaks (the box is
  // read-only meanwhile), and holding ⌘ after ⌘D is hold-to-talk. Since 19
  // Nov 2026 only words that have stopped changing show (see useDictation).
  const textRef = useRef(text)
  textRef.current = text
  const submitRef = useRef(submit)
  submitRef.current = submit
  const micRef = useRef<HTMLButtonElement>(null)
  const [heard, setHeard] = useState<{
    text: string
    retry?: () => void
  } | null>(null)
  // The box as it was when dictation started, and where the words go.
  const liveAt = useRef<{ text: string; from: number; to: number } | null>(null)
  const markStart = () => {
    const el = inputRef.current
    const now = textRef.current
    liveAt.current =
      el && document.activeElement === el
        ? { text: now, from: el.selectionStart, to: el.selectionEnd }
        : { text: now, from: now.length, to: now.length }
  }
  const dictation = useDictation({
    meterRef: micRef,
    transcribe: async (audio, { context, partial }) => {
      const res = await call('/chat/dictate', {
        audio: await base64Of(audio),
        type: audio.type,
        context,
        partial,
      })
      const data = (await res.json().catch(() => ({}))) as {
        text?: string
        error?: string
      }
      if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`)
      return data.text ?? ''
    },
    warm: () => {
      call('/chat/dictate', { warm: true }).catch(e =>
        console.warn('Queue chat: the Mac did not get dictation ready', e)
      )
    },
    onMic: async (on, dictation) => {
      try {
        const res = await call('/chat/dictate', {
          mic: on ? 'on' : 'off',
          dictation,
        })
        const data = (await res.json()) as { quiet?: boolean }
        return data.quiet === true
      } catch (e) {
        console.warn('Queue chat: the Mac did not change its sound', e)
        return false
      }
    },
    onLive: words => {
      const at = liveAt.current
      if (!at) return
      if (!words) liveAt.current = null
      if (!mountedRef.current) {
        // Gone to another item: its draft (or the panel open on it again)
        // may hold the words so far.
        if (!words) changeBox(item.id, { text: () => at.text })
        return
      }
      const next = words
        ? insertDictated(at.text, at.from, at.to, words)
        : { text: at.text, caret: at.to }
      setText(next.text)
      requestAnimationFrame(() => {
        const box = inputRef.current
        if (!box) return
        box.setSelectionRange(next.caret, next.caret)
        grow(box)
      })
    },
    onWords: (words, send) => {
      setHeard(null)
      const at = liveAt.current
      liveAt.current = null
      if (!mountedRef.current) {
        // Bryce moved to another item while it listened, or pressed Enter
        // and moved on before the words came back.
        const d = draftOf(item.id)
        const was = at?.text ?? d?.text ?? ''
        const [from, to] = at ? [at.from, at.to] : [was.length, was.length]
        const full = insertDictated(was, from, to, words).text
        if (send && !openBoxes.has(item.id)) {
          // He pressed Enter, so it goes, as it would have had he stayed
          // (until 10 Dec 2026 it stayed behind in the draft, unsent).
          // One the Mac doesn't take comes back to the box (sendAnyway).
          const quote = d?.quote ?? null
          const going = draftFiles.get(item.id) ?? []
          draftFiles.delete(item.id)
          saveDraft(item.id, '', null)
          void sendAnywayRef.current([
            { text: asMessage(full.trim(), quote), files: going },
          ])
          return
        }
        // The words wait in the box, in place of the words so far: in the
        // panel open on the item again, else in its draft.
        changeBox(item.id, { text: () => full })
        return
      }
      const el = inputRef.current
      const now = at?.text ?? textRef.current
      const [from, to] = at
        ? [at.from, at.to]
        : el && document.activeElement === el
          ? [el.selectionStart, el.selectionEnd]
          : [now.length, now.length]
      const next = insertDictated(now, from, to, words)
      if (send) {
        submitRef.current(next.text)
        return
      }
      setText(next.text)
      requestAnimationFrame(() => {
        const box = inputRef.current
        if (!box) return
        box.focus()
        box.setSelectionRange(next.caret, next.caret)
        grow(box)
      })
    },
    onProblem: (message, retry) => setHeard({ text: message, retry }),
  })
  const listening =
    dictation.state === 'listening' || dictation.state === 'starting'
  /** The mic (`key` false) or ⌘D (`key` true, which can be held to talk).
   *  Words selected in the panel when it starts become the quote, as if
   *  Reply had been pressed first (Bryce, 22 Nov 2026: select text, ⌘D
   *  "should start dictating as a reply, just like Claude Code does"). */
  const toggleDictation = (key = false) => {
    setHeard(null)
    if (dictation.state === 'off') {
      const picked = selectedInPanel()
      if (picked) {
        setQuote(picked.text)
        setPick(null)
        window.getSelection()?.removeAllRanges()
      }
      inputRef.current?.focus()
      markStart()
    }
    if (key) dictation.press()
    else dictation.toggle()
  }
  const toggleRef = useRef(toggleDictation)
  toggleRef.current = toggleDictation
  useEffect(() => {
    if (!dictate) return
    const mac = isMac()
    const onKey = (e: KeyboardEvent) => {
      // Taken already: the reject panel's reason box has it.
      if (e.defaultPrevented || !isDictationKey(e, mac)) return
      // Not the browser's bookmark (Cmd+D).
      e.preventDefault()
      if (!e.repeat) toggleRef.current(true)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [dictate])

  // Stop: the Mac kills the reply being written and keeps what it wrote,
  // with "You stopped this reply" under it, and does not answer the stopped
  // message later either (Bryce, 24 Oct 2026: "The fable chat should have
  // a stop button"). It is the only thing that stops a reply: a new message
  // waits its turn. Messages waiting to go still go, in order – each has
  // its own Remove.
  const [stopping, setStopping] = useState(false)
  useEffect(() => {
    if (!busy && !pending) setStopping(false)
  }, [busy, pending])
  const stop = async () => {
    setStopping(true)
    let why = isTeam
      ? "the chat's server did not answer."
      : 'the Mac agent did not answer.'
    try {
      const res = await call('/chat/interrupt', { stop: true })
      if (res.ok) return
      why = `HTTP ${res.status}`
    } catch {
      // why stays: the Mac agent is down or restarting.
    }
    setStopping(false)
    setError(`Could not stop Fable – ${why}`)
  }

  /** Remove on a message the Mac is holding: it comes off the Mac's list.
   *  One the Mac has just started answering is in the thread by then, and
   *  the re-read shows it there. */
  const unqueue = async (at: string) => {
    try {
      const res = await call('/chat/unqueue', { at })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      setHeld(h => h.filter(x => x.at !== at))
      setError(null)
    } catch (e) {
      const why =
        e instanceof Error && e.message.startsWith('HTTP')
          ? e.message
          : isTeam
            ? "the chat's server did not answer."
            : 'the Mac agent did not answer.'
      setError(`Could not remove it – ${why}`)
    }
    await loadHistory().catch(() => {})
  }

  const startOver = async () => {
    if (busy || pending) return
    try {
      const res = await call('/chat/clear', {})
      if (res.ok) {
        setMessages([])
        setQueued([])
        setHeld([])
      }
    } catch {
      setError(noAnswer)
    }
  }

  const grow = (el: HTMLTextAreaElement) => {
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`
  }

  // Keep the half-typed message for this item; sending it clears the box
  // and so the draft.
  const itemId = item.id
  useEffect(() => saveDraft(itemId, text, quote), [itemId, text, quote])
  // An emptied box has nothing left to be "back in the box".
  useEffect(() => {
    if (!text.trim() && !quote) setUnsent(null)
  }, [text, quote])
  // This panel is the one open on the item: a closed panel's message that
  // did not go, or its dictated words, come here (changeBox).
  useEffect(() => {
    const take = (change: BoxChange) => {
      setText(change.text)
      const more = change.files ?? []
      if (more.length) setFiles(f => [...more, ...f])
      if (change.note) setUnsent(change.note)
    }
    openBoxes.set(itemId, take)
    return () => {
      if (openBoxes.get(itemId) === take) openBoxes.delete(itemId)
    }
  }, [itemId])
  useEffect(() => {
    if (files.length) draftFiles.set(itemId, files)
    else draftFiles.delete(itemId)
  }, [itemId, files])
  // A draft brought back is as tall as it was.
  useEffect(() => {
    if (inputRef.current?.value) grow(inputRef.current)
  }, [])

  const thread = messages ?? []
  // Fable's review with their answer, after the messages that came before
  // it (at the end when its time was not kept).
  const answered = answeredReview(item)
  const answeredAt = Date.parse(answered?.at ?? '')
  const firstAfter = Number.isFinite(answeredAt)
    ? thread.findIndex(m => Date.parse(m.at) > answeredAt)
    : -1
  const cut = firstAfter < 0 ? thread.length : firstAfter
  const answeredCard = answered && (
    <AnsweredReviewCard
      key="answered"
      review={answered.after}
      item={item}
      decided={decided}
      onFlag={onFlag}
    />
  )
  const hasThread =
    thread.length > 0 || live !== null || answered !== null || others.length > 0
  // The others' messages, each where it falls in time among this chat's.
  const placed = interleave(thread, others)
  // Something in the box to send: while Fable answers, the round button is
  // then Send rather than Stop.
  const hasDraft = text.trim() !== '' || quote !== null || files.length > 0
  /** Enter, or the Send button. While it listens the words go in first,
   *  then it sends; still asking for the microphone, what is typed goes. */
  const send = () => {
    if (dictation.state === 'off') submit()
    else if (dictation.state === 'starting') {
      dictation.finish('cancel')
      submit()
    } else if (!dictation.finish('send')) submit()
  }

  // Show Fable the site, under the box (only where the extension is):
  // beside "Start over" once there is a thread, on its own line before.
  const siteLine =
    fableSite.installed && (siteUrl || recording) ? (
      <span className={styles.chatSite}>
        {recording && recordingHere ? (
          <>
            <span className={styles.chatRecDot} />
            Recording {recording.hosts.join(', ')}: {recording.count} page
            {recording.count === 1 ? '' : 's'}
            {' · '}
            <button
              type="button"
              className={styles.chatLink}
              disabled={siteBusy || recording.count === 0}
              title={
                recording.count === 0
                  ? 'Open the pages Fable should read first'
                  : 'Send the pages to Fable, here'
              }
              onClick={() => void siteAction(sendRecording)}
            >
              Send to Fable
            </button>
            {' · '}
            <button
              type="button"
              className={styles.chatLink}
              disabled={siteBusy}
              onClick={() => void siteAction(stopRecording)}
            >
              Stop
            </button>
          </>
        ) : recording ? (
          <>
            Recording {recording.hosts.join(', ')} for{' '}
            {recording.name ?? 'another listing'}
          </>
        ) : (
          siteUrl && (
            <button
              type="button"
              className={styles.chatLink}
              disabled={siteBusy}
              title="The site blocks Fable? Open it in your own Chrome, click through the pages Fable should read, then send them here"
              onClick={() =>
                void siteAction(() =>
                  recordSite(siteUrl, itemId, item.name ?? item.title)
                )
              }
            >
              Show Fable the site
            </button>
          )
        )}
      </span>
    ) : null

  const cardMode = useMemo(() => ({ checkFirst, locked }), [checkFirst, locked])
  const panel = (
    <div
      className={`${styles.chat}${dragging ? ` ${styles.chatDropping}` : ''}`}
      onDragEnter={onDragEnter}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      {hasThread && (
        <div className={styles.chatThread}>
          {thread.map((m, i) => (
            <Fragment key={i}>
              <OtherRuns msgs={placed.before[i]} />
              {i === cut && answeredCard}
              {m.role === 'you' ? (
                <div key={i} className={styles.chatMsg}>
                  <span className={styles.chatWho}>You</span>
                  <YouText
                    text={m.text ?? ''}
                    attachments={m.attachments}
                    fetchFile={fetchFile}
                    careful={isTeam}
                  />
                </div>
              ) : m.role === 'error' ? (
                <p key={i} className={styles.chatError}>
                  {m.text}
                </p>
              ) : (
                <div key={i} className={styles.chatMsg}>
                  <span className={styles.chatWho}>Fable</span>
                  {m.note && <p className={styles.chatTool}>{m.note}</p>}
                  <Parts
                    parts={m.parts ?? []}
                    edits={edits}
                    reply={reply}
                    decline={decline}
                    canEditField={canEditField}
                    decided={decided}
                    acts={actsFor(m)}
                    cap={cap}
                  />
                  {m.flag !== undefined && (
                    <FlagCard
                      raw={m.flag}
                      item={item}
                      decided={decided}
                      onFlag={onFlag}
                      auto={autoFlag?.at === m.at ? autoFlag : null}
                    />
                  )}
                </div>
              )}
            </Fragment>
          ))}
          {cut === thread.length && answeredCard}
          <OtherRuns msgs={placed.after} />
          {live !== null && (
            <div className={styles.chatMsg}>
              <span className={styles.chatWho}>Fable</span>
              {note && <p className={styles.chatTool}>{note}</p>}
              <Parts
                parts={live}
                edits={edits}
                reply={reply}
                decline={decline}
                canEditField={canEditField}
                decided={decided}
                streaming
                cap={cap}
              />
              <p className={styles.chatStatus}>{statusLine(live)}</p>
            </div>
          )}
          {pending && live === null && (
            <p className={styles.chatTool}>
              Fable is still answering an earlier message…
            </p>
          )}
          {held.map(h => (
            <div
              key={`h${h.at}`}
              className={`${styles.chatMsg} ${styles.chatQueued}`}
            >
              <span className={styles.chatWho}>You · waiting</span>
              <YouText
                text={h.text}
                attachments={h.attachments}
                fetchFile={fetchFile}
                careful={isTeam}
              />
              <button
                type="button"
                className={styles.chatLink}
                onClick={() => void unqueue(h.at)}
              >
                Remove
              </button>
            </div>
          ))}
          {queued.map((q, i) => (
            <div
              key={`q${i}`}
              className={`${styles.chatMsg} ${styles.chatQueued}`}
            >
              <span className={styles.chatWho}>You · waiting</span>
              <YouText
                text={q.text}
                attachments={asSent(q.files)}
                careful={isTeam}
              />
              <button
                type="button"
                className={styles.chatLink}
                onClick={() => setQueued(qs => qs.filter((_, j) => j !== i))}
              >
                Remove
              </button>
            </div>
          ))}
          <div ref={endRef} />
        </div>
      )}
      {isTeam && team && !team.online && (
        <p className={styles.chatError}>{TEAM_OFFLINE}</p>
      )}
      {error && <p className={styles.chatError}>{error}</p>}
      {unsent && <p className={styles.chatError}>{unsent}</p>}
      {pick && (
        <button
          type="button"
          className={styles.chatReplyBtn}
          style={{ left: pick.x, top: pick.y + 6 }}
          onMouseDown={e => e.preventDefault()}
          onClick={takeQuote}
        >
          Reply
        </button>
      )}
      <div className={styles.chatInputRow} ref={rowRef}>
        {quote && (
          <div className={styles.chatQuoteChip}>
            <span className={styles.chatQuoteText}>
              {drawInline(parseInline(quote))}
            </span>
            <button
              type="button"
              className={styles.chatQuoteX}
              aria-label="Drop the quote"
              onClick={() => setQuote(null)}
            >
              ×
            </button>
          </div>
        )}
        {files.length > 0 && (
          <div className={styles.chatFiles}>
            {files.map((f, i) => (
              <span key={i} className={styles.chatFileChip} title={f.name}>
                {f.url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={f.url} alt="" className={styles.chatFileThumb} />
                ) : (
                  <Icon src="/images/icons/paper.svg" size={16} />
                )}
                <span className={styles.chatFileName}>{f.name}</span>
                <button
                  type="button"
                  className={styles.chatQuoteX}
                  aria-label={`Remove ${f.name}`}
                  onClick={() => dropFile(i)}
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        )}
        <div
          className={`${styles.chatBox} ${busy || pending ? styles.chatBoxAnswering : styles.chatBoxKeyed}${dictate ? ` ${styles.chatBoxMic}` : ''}`}
        >
          <textarea
            ref={inputRef}
            // Tab here moves to the next listing (QueueAdmin's keys).
            data-tab-moves=""
            className={styles.chatInput}
            rows={1}
            // Each of these fits one line at the panel's narrowest (300px,
            // where the mic, the paperclip and F leave 152px): a longer one
            // wraps, and the one-line box cuts it off (30 Dec 2026).
            placeholder={
              dictation.state === 'transcribing'
                ? 'Turning into text…'
                : listening
                  ? 'Listening…'
                  : quote
                    ? 'Your reply to that…'
                    : files.length
                      ? 'Enter sends…'
                      : thread.length
                        ? 'Reply…'
                        : 'Message Fable…'
            }
            value={text}
            // The words show here as he speaks; typing would land in the
            // middle of them.
            readOnly={dictate && dictation.state !== 'off'}
            onChange={e => setText(e.target.value)}
            onInput={e => grow(e.currentTarget)}
            onPaste={e => {
              // A screenshot on the clipboard lands as a file.
              const pasted = e.clipboardData?.files
              if (pasted && pasted.length > 0) {
                e.preventDefault()
                addFiles(pasted)
              }
            }}
            onKeyDown={e => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                send()
              } else if (e.key === 'Escape' && listening) {
                e.preventDefault()
                e.stopPropagation()
                dictation.finish('cancel')
              } else if (e.key === 'Escape' && quote) {
                e.preventDefault()
                setQuote(null)
              }
            }}
          />
          {/* The key that puts the cursor here, while the box is empty and
              not in use (the stylesheet hides it then). */}
          {!busy && !pending && <kbd className={styles.chatKey}>F</kbd>}
          <input
            ref={fileRef}
            type="file"
            multiple
            hidden
            onChange={e => {
              if (e.target.files) addFiles(e.target.files)
              e.target.value = ''
            }}
          />
          {dictate && (
            <button
              ref={micRef}
              type="button"
              className={`${styles.chatMic}${listening ? ` ${styles.chatMicOn}` : ''}`}
              aria-label={listening ? 'Stop dictating' : 'Dictate'}
              aria-pressed={listening}
              title={
                dictation.state === 'transcribing'
                  ? 'Turning your words into text…'
                  : listening
                    ? `Stop dictating (${withMod(mac, 'D')})`
                    : `Dictate (${withMod(mac, 'D')})`
              }
              disabled={dictation.state === 'transcribing'}
              // The box keeps the cursor, so the words go where it is.
              onMouseDown={e => e.preventDefault()}
              onClick={() => toggleDictation()}
            >
              {dictation.state === 'transcribing' ? (
                <span className={styles.chatMicBusy} />
              ) : listening ? (
                <span className={styles.chatMicDot} />
              ) : (
                <Icon src="/images/icons/microphone.svg" size={16} />
              )}
            </button>
          )}
          <button
            type="button"
            className={styles.chatAttach}
            aria-label="Attach a file"
            title="Attach a file – or paste or drop one here"
            onClick={() => fileRef.current?.click()}
          >
            <Icon src="/images/icons/paperclip.svg" size={16} />
          </button>
          {/* While Fable answers: Send when there is something to send
              (it waits its turn), Stop when the box is empty – as in the
              Claude Code app. Until 18 Nov 2026 it was always Stop, and a
              click meant to send a typed message stopped the reply. */}
          {(busy || pending) &&
            (hasDraft ? (
              <button
                type="button"
                className={styles.chatSend}
                aria-label="Send"
                title="Send – Fable answers it after this reply"
                // The box keeps the cursor for the next message.
                onMouseDown={e => e.preventDefault()}
                onClick={send}
              >
                <Icon src="/images/icons/arrow-up.svg" size={16} />
              </button>
            ) : (
              <button
                type="button"
                className={styles.chatStop}
                aria-label="Stop Fable"
                title={stopping ? 'Stopping…' : 'Stop Fable'}
                disabled={stopping}
                onClick={() => void stop()}
              >
                <span className={styles.chatStopSquare} />
              </button>
            ))}
        </div>
        {dictation.state === 'listening' && (
          <p className={styles.chatDictating}>
            {dictation.holding ? (
              <>
                Let go of <ModKey /> to put the words in · <kbd>Esc</kbd>{' '}
                cancels
              </>
            ) : (
              <>
                <kbd>{withMod(mac, 'D')}</kbd> puts the words in ·{' '}
                <kbd>Enter</kbd> sends · <kbd>Esc</kbd> cancels
              </>
            )}
          </p>
        )}
        {heard && (
          <p className={styles.chatError}>
            {heard.text}
            {heard.retry && (
              <>
                {' '}
                <button
                  type="button"
                  className={styles.chatLink}
                  onClick={() => {
                    const again = heard.retry
                    setHeard(null)
                    again?.()
                  }}
                >
                  Try again
                </button>
              </>
            )}
          </p>
        )}
        {siteLine && thread.length === 0 && (
          <div className={styles.chatHint}>{siteLine}</div>
        )}
        {thread.length > 0 && (
          // Always there once a thread exists, so the panel's foot keeps
          // its height while Fable answers (the box looked cut off at the
          // bottom edge without it – Bryce, 15 Sept 2026).
          <div className={styles.chatHint}>
            <span>
              {held.length + queued.length > 0
                ? `${held.length + queued.length} waiting`
                : ''}
              {held.length + queued.length > 0 && siteLine ? ' · ' : ''}
              {siteLine}
            </span>
            {!busy && !pending && (
              <button
                type="button"
                className={styles.chatLink}
                onClick={() => void startOver()}
              >
                Start over
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  )
  return <CardMode.Provider value={cardMode}>{panel}</CardMode.Provider>
}

/** A message of Bryce's: a quoted passage (lines starting "> ") as a
 *  quote block, then his words, then the files that went with it. */
/** How often an open item reads the others' chats on it again. */
const OTHERS_POLL_MS = 60_000

/** Someone else's chat on the item, set apart from this one: each run of
 *  their messages in a box with a rule down its left and a heading naming
 *  whose chat it is (Bryce, 30 Nov 2026: "put some other signal somewhere
 *  that makes it a bit more obvious that the other user was chatting to
 *  Fable, not me"). */
function OtherRuns({ msgs }: { msgs: OtherMsg[] }) {
  const runs: OtherMsg[][] = []
  for (const m of msgs) {
    const last = runs[runs.length - 1]
    if (last && last[0].owner === m.owner) last.push(m)
    else runs.push([m])
  }
  return (
    <>
      {runs.map(run => (
        <div key={run[0].key} className={styles.chatOther}>
          <span className={styles.chatOtherHead}>
            <Icon src="/images/icons/person-small.svg" size={12} />
            {firstName(run[0].owner)}&rsquo;s chat with Fable
          </span>
          {run.map(o => (
            <OtherMessage key={o.key} m={o} />
          ))}
        </div>
      ))}
    </>
  )
}

/** A message from someone else's chat on the item: who sent it, or Fable's
 *  answer to them. Words only, nothing to apply. */
function OtherMessage({ m }: { m: OtherMsg }) {
  if (m.role === 'you') {
    return (
      <div className={styles.chatMsg}>
        <span className={styles.chatWho}>{firstName(m.by ?? m.owner)}</span>
        <YouText text={m.text} />
        {m.files ? (
          <p className={styles.chatTool}>
            Sent {m.files === 1 ? 'a file' : `${m.files} files`}
          </p>
        ) : null}
      </div>
    )
  }
  return (
    <div className={styles.chatMsg}>
      <span className={styles.chatWho}>Fable</span>
      {/* The same text colour as Fable's replies here, not the verdict
          panel's teal (Bryce, 30 Nov 2026: "I want it to be white, even if
          it was responding to a different user"). */}
      <div className={styles.chatFable}>
        <Markdown text={m.text} />
      </div>
    </div>
  )
}

function YouText({
  text,
  attachments,
  fetchFile,
  careful = false,
}: {
  text: string
  attachments?: Attachment[]
  fetchFile?: (file: string) => Promise<Blob>
  /** The team's chat: see Sent. */
  careful?: boolean
}) {
  const lines = text.split('\n')
  const quoted: string[] = []
  let i = 0
  while (i < lines.length && lines[i].startsWith('> ')) {
    quoted.push(lines[i].slice(2))
    i++
  }
  const rest = lines.slice(i).join('\n').trim()
  return (
    <div className={styles.chatYou}>
      {quoted.length > 0 && (
        // His quote of the panel is Markdown (quoteOf): its links, bold
        // and code show as they did where he picked them.
        <blockquote className={styles.chatQuoteBlock}>
          {drawInline(parseInline(quoted.join('\n')))}
        </blockquote>
      )}
      {rest}
      {attachments && attachments.length > 0 && (
        <div className={styles.chatSent}>
          {attachments.map((a, i) => (
            <Sent key={i} att={a} fetchFile={fetchFile} careful={careful} />
          ))}
        </div>
      )}
    </div>
  )
}

/** One file in the thread: a picture as a thumbnail that opens full size
 *  in a new tab, anything else as a chip with its name that opens the
 *  file. A file from an earlier visit is fetched back from the Mac. */
function Sent({
  att,
  fetchFile,
  careful = false,
}: {
  att: Attachment
  fetchFile?: (file: string) => Promise<Blob>
  /** The team's chat, where a file may be one a teammate sent and the
   *  thread comes from a server: only a plain picture, a PDF or text opens
   *  in a tab, judged by the file as fetched, never by what the thread
   *  says it is. Anything else (a picture drawn as code can carry script,
   *  which would run signed in as this person) is handed over as a
   *  download. And the only link ever used is one this page made itself. */
  careful?: boolean
}) {
  const isImage = att.type.startsWith('image/')
  // A file just sent shows from the link this page made for it. One that
  // came with the thread is used only on the Mac's chat, which never
  // sends any.
  const own = ownFileLink(att.url, careful)
  const [src, setSrc] = useState<string | null>(own || null)
  const madeRef = useRef<string | null>(null)
  // The file itself, once fetched.
  const blobRef = useRef<Blob | null>(null)
  useEffect(() => {
    if (own || !isImage || !att.file || !fetchFile) return
    let alive = true
    fetchFile(att.file)
      .then(b => {
        if (!alive) return
        blobRef.current = b
        madeRef.current = URL.createObjectURL(b)
        setSrc(madeRef.current)
      })
      .catch(() => {})
    return () => {
      alive = false
      if (madeRef.current) URL.revokeObjectURL(madeRef.current)
      madeRef.current = null
      blobRef.current = null
    }
  }, [own, att.file, fetchFile, isImage])
  /** The team's chat: open the file by what it is. */
  const openCarefully = async () => {
    try {
      const blob =
        blobRef.current ??
        (src?.startsWith('blob:')
          ? await (await fetch(src)).blob()
          : att.file && fetchFile
            ? await fetchFile(att.file)
            : null)
      if (!blob) return
      const url = src?.startsWith('blob:') ? src : URL.createObjectURL(blob)
      if (opensInTab(blob.type)) {
        window.open(url, '_blank', 'noopener')
        return
      }
      const a = document.createElement('a')
      a.href = url
      a.download = att.name || 'file'
      a.click()
    } catch {
      // the chat's server did not answer; nothing to open
    }
  }
  const open = async () => {
    if (careful) return openCarefully()
    if (src) {
      window.open(src, '_blank', 'noopener')
      return
    }
    if (!att.file || !fetchFile) return
    try {
      const b = await fetchFile(att.file)
      window.open(URL.createObjectURL(b), '_blank', 'noopener')
    } catch {
      // the Mac did not answer; nothing to open
    }
  }
  if (isImage && src) {
    return (
      <button
        type="button"
        className={styles.chatSentPic}
        onClick={() => void open()}
        title={att.name}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={att.name} />
      </button>
    )
  }
  return (
    <button
      type="button"
      className={styles.chatFileChip}
      onClick={() => void open()}
      title={att.name}
    >
      <Icon src="/images/icons/paper.svg" size={16} />
      <span className={styles.chatFileName}>{att.name}</span>
    </button>
  )
}

/** Pending files as the thread shows them (their own object URLs). */
function asSent(files: Pending[]): Attachment[] {
  return files.map(f => ({
    name: f.name,
    type: f.type,
    size: f.size,
    file: '',
    url: f.url,
  }))
}

/** A file's bytes as base64, the way the Mac agent takes them. */
export function base64Of(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => {
      const s = String(r.result)
      resolve(s.slice(s.indexOf(',') + 1))
    }
    r.onerror = () =>
      reject(
        new Error(
          `${file instanceof File ? file.name : 'The recording'} could not be read.`
        )
      )
    r.readAsDataURL(file)
  })
}

/** What Fable is doing right now, for the one line under a reply in
 *  progress: its latest lookup, or "Thinking…" before anything has come. */
function statusLine(live: Part[]): string {
  for (let i = live.length - 1; i >= 0; i--) {
    const p = live[i]
    if (p.t === 'tool') return p.label + '…'
    if (p.t === 'text') return 'Writing…'
  }
  return 'Thinking…'
}

function isCommand(label: string): boolean {
  return label.startsWith('Ran: ')
}

/** The one piece of prose a reply shows: its answer. Text written between
 *  lookups is Fable thinking out loud ("I'll read the record…", "Next I
 *  need…") and is hidden (Bryce, 24 Sept 2026: "I don't want to see the
 *  thinking process"). A finished reply shows its last piece of text; one
 *  still coming shows text only once nothing has followed it, so a line
 *  written before a lookup goes when the lookup starts. */
function answerPart(parts: Part[], streaming: boolean): number {
  if (streaming)
    return parts.length && parts[parts.length - 1].t === 'text'
      ? parts.length - 1
      : -1
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i]
    if (p.t === 'text' && p.text.trim()) return i
  }
  return -1
}

/** Fable's reply: its answer, with any ```edits blocks turned into Apply
 *  cards, and the notes worth keeping ("Saved a memory: …"). */
function Parts({
  parts,
  edits,
  reply,
  decline,
  canEditField,
  decided,
  acts,
  streaming,
  cap,
}: {
  parts: Part[]
  edits: Record<string, string>
  reply: string | null
  decline: DeclineBox | null
  canEditField: (field: string) => boolean
  decided: Decided | null
  /** Missing while the reply is still being written. */
  acts?: CardActs
  streaming?: boolean
  cap: DescCap
}) {
  const answer = answerPart(parts, Boolean(streaming))
  return (
    <div className={styles.chatFable}>
      {parts.map((p, i) =>
        // The "Ran: <command>" lines stay in the thread saved on the Mac but
        // are not shown here (Bryce, 23 Sept 2026: "I don't want to see all
        // this ugly grey text").
        p.t === 'tool' ||
        (p.t === 'note' && isCommand(p.label)) ? null : p.t === 'note' ? (
          <p key={i} className={styles.chatTool}>
            {p.label}
          </p>
        ) : (
          <Prose
            key={i}
            text={p.text}
            edits={edits}
            reply={reply}
            decline={decline}
            canEditField={canEditField}
            decided={decided}
            acts={acts}
            caret={Boolean(streaming) && i === answer}
            blocksOnly={i !== answer}
            cap={cap}
          />
        )
      )}
    </div>
  )
}

function Prose({
  text,
  edits,
  reply,
  decline,
  canEditField,
  decided,
  acts,
  caret,
  blocksOnly,
  cap,
}: {
  text: string
  edits: Record<string, string>
  reply: string | null
  decline: DeclineBox | null
  canEditField: (field: string) => boolean
  decided: Decided | null
  acts?: CardActs
  caret: boolean
  /** Text that isn't the answer: only its edits and reply cards show, so a
   *  change Fable proposed before its last lookup still has its Undo. */
  blocksOnly: boolean
  cap: DescCap
}) {
  const out: React.ReactNode[] = []
  let last = 0
  let n = 0
  for (const m of text.matchAll(BLOCK_RE)) {
    const i = m.index ?? 0
    if (i > last && !blocksOnly)
      out.push(<Markdown key={`t${n}`} text={text.slice(last, i)} />)
    if (m[1] === 'reply') {
      out.push(
        <ReplyCard
          key={`r${n}`}
          proposed={m[2].trim()}
          current={reply}
          decided={decided}
          acts={acts}
        />
      )
    } else if (m[1] === 'decline') {
      out.push(
        <DeclineCard
          key={`d${n}`}
          proposed={m[2].trim()}
          current={decline}
          decided={decided}
          acts={acts}
        />
      )
    } else {
      const parsed = parseEdits(m[2])
      out.push(
        parsed ? (
          <EditsCard
            key={`e${n}`}
            proposed={parsed}
            edits={edits}
            canEditField={canEditField}
            decided={decided}
            acts={acts}
            cap={cap}
          />
        ) : (
          <pre key={`e${n}`} className={styles.chatPre}>
            {m[2]}
          </pre>
        )
      )
    }
    last = i + m[0].length
    n++
  }
  if (last < text.length && !blocksOnly)
    out.push(<Markdown key={`t${n}`} text={text.slice(last)} />)
  return (
    <>
      {out}
      {caret && <span className={styles.chatCaret} />}
    </>
  )
}

/** Field values from a reply. They go on the page by themselves once the
 *  reply has landed (into the item's edits – the listing itself changes
 *  only with Accept); the card shows what changed with a small Undo, and
 *  a small Apply once they are off the page again (undone, or edited away
 *  by hand). On a decided item it only says whether they went out with
 *  the decision. */
function EditsCard({
  proposed,
  edits,
  canEditField,
  decided,
  acts,
  cap,
}: {
  proposed: Record<string, string>
  edits: Record<string, string>
  canEditField: (field: string) => boolean
  decided: Decided | null
  acts?: CardActs
  cap: DescCap
}) {
  // Only what the page can take: a formula or housekeeping field Fable
  // named is dropped rather than shown and silently skipped.
  const usable = Object.fromEntries(
    Object.entries(proposed).filter(([k]) => canEditField(k))
  )
  const keys = notesLast(Object.keys(usable), k => k)
  const went = decided ? wentOut(usable, decided.sent) : []
  const applied = decided
    ? keys.length > 0 && went.length === keys.length
    : keys.length > 0 && keys.every(k => edits[k] === usable[k])
  const { checkFirst } = useContext(CardMode)
  if (keys.length === 0) {
    return (
      <p className={styles.chatTool}>
        The suggested edits name fields the page cannot change.
      </p>
    )
  }
  return (
    <div className={styles.chatEdits}>
      <span className={styles.chatWho}>
        {applied ? 'Changed on the listing' : 'Suggested edits'}
      </span>
      {keys.map(k => {
        const n = k === cap.field ? usable[k].trim().length : null
        return (
          <div key={k} className={styles.chatEditRow}>
            <span className={styles.label}>{k}</span>
            <span>
              {usable[k]}
              {n !== null && <CharCount n={n} cap={cap.cap} />}
            </span>
          </div>
        )
      })}
      {decided ? (
        <DecidedFoot
          done={applied}
          text={wentOutNote(keys, went, decided.label)}
        />
      ) : (
        <CardFoot
          applied={applied}
          appliedText={
            checkFirst
              ? 'Applied – goes with your suggestion'
              : 'Applied – goes with Accept'
          }
          offText="Not applied"
          waitText="Applies when Fable finishes"
          applyText="Apply"
          onApply={acts ? () => acts.applyEdits(usable) : undefined}
          undoText={keys.length > 1 ? 'Undo edits' : 'Undo edit'}
          undo={acts?.undoEdits}
        />
      )}
    </div>
  )
}

/** A new reply draft from a reply: put on the page's draft once the reply
 *  has landed (it is a draft – nothing is sent), with a small Undo. */
function ReplyCard({
  proposed,
  current,
  decided,
  acts,
}: {
  proposed: string
  current: string | null
  decided: Decided | null
  acts?: CardActs
}) {
  if (current === null) {
    return (
      <p className={styles.chatTool}>This item has no reply draft to update.</p>
    )
  }
  const applied = decided
    ? decided.reply?.trim() === proposed
    : current === proposed
  return (
    <div className={styles.chatEdits}>
      <span className={styles.chatWho}>
        {applied ? 'Reply draft, updated' : 'New reply draft'}
      </span>
      <pre className={styles.chatPre}>{proposed}</pre>
      {decided ? (
        <DecidedFoot
          done={applied}
          text={applied ? `Went with ${decided.label}` : 'Not used'}
        />
      ) : (
        <CardFoot
          applied={applied}
          appliedText="The draft on the page is updated"
          offText="Not the draft on the page"
          waitText="Goes on the draft when Fable finishes"
          applyText="Use it"
          onApply={acts ? () => acts.applyReply(proposed) : undefined}
          undoText="Undo"
          undo={acts?.undoReply}
        />
      )}
    </div>
  )
}

/** A new decline from a reply: put in the page's "Reply if you reject" box
 *  once the reply has landed, with a small Undo. Reject then saves it as it
 *  reads, whatever the reason; nothing is sent. */
function DeclineCard({
  proposed,
  current,
  decided,
  acts,
}: {
  proposed: string
  current: DeclineBox | null
  decided: Decided | null
  acts?: CardActs
}) {
  const { checkFirst } = useContext(CardMode)
  if (current === null && !decided) {
    return (
      <p className={styles.chatTool}>
        This item has no &ldquo;Reply if you reject&rdquo; box to put a decline
        in.
      </p>
    )
  }
  const applied = decided
    ? decided.decline?.trim() === proposed
    : current?.text === proposed
  return (
    <div className={styles.chatEdits}>
      <span className={styles.chatWho}>
        {applied ? 'Reply if you reject, updated' : 'New reply if you reject'}
      </span>
      <pre className={styles.chatPre}>{proposed}</pre>
      {decided ? (
        <DecidedFoot
          done={applied}
          text={applied ? 'Went with Reject' : 'Not used'}
        />
      ) : (
        <CardFoot
          applied={applied}
          appliedText={
            checkFirst
              ? 'In the box – goes with a suggested Reject'
              : 'In the box – goes with Reject'
          }
          offText="Not what the box says"
          waitText="Goes in the box when Fable finishes"
          applyText="Use it"
          onApply={acts ? () => acts.applyDecline(proposed) : undefined}
          undoText="Undo"
          undo={acts?.undoDecline}
        />
      )}
    </div>
  )
}

/** A field change's new value, as the card shows it. */
function shownValue(v: unknown): string {
  if (v === true) return 'ticked'
  if (v === false) return 'unticked'
  if (v === null || v === '') return 'empty'
  if (Array.isArray(v)) return v.map(x => String(x)).join(', ')
  return typeof v === 'string' ? v : JSON.stringify(v)
}

/** The flag as Fable now sees it (queue-flag.ts; Bryce, 13 Oct 2026: "the
 *  chat should end with an 'update flag' button"). Like edits it goes on
 *  by itself when the reply lands (Bryce, 14 Nov 2026: "Let's make the
 *  flag update automatically because I always just press the button"),
 *  and Undo puts back what the row said before; once taken off, a small
 *  link puts it back on. On a decided item it only says whether the
 *  decision was made on it.
 *
 *  One small line, not the verdict and its reasons again: "Fable says" at
 *  the panel's head has them (Bryce, 30 Dec 2026: "I never actually read
 *  it. I always just read it from the top"). When it is not on the item
 *  the head says something else, so Show opens them here. The whole box
 *  stays where the head keeps the review from before their answer
 *  (answeredReview): this verdict's reasons are nowhere else then. */
function FlagCard({
  raw,
  item,
  decided,
  onFlag,
  auto,
}: {
  raw: unknown
  item: QueueItem
  decided: Decided | null
  onFlag: (
    body: { flag: FlagUpdate } | { undo: true }
  ) => Promise<string | null>
  /** The write this reply started by itself, if it did. */
  auto: AutoFlag | null
}) {
  const [clickBusy, setBusy] = useState(false)
  const [clickError, setError] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const busy = clickBusy || Boolean(auto?.busy)
  const parsed = parseFlag(raw, item.type)
  if ('error' in parsed) {
    return (
      <p className={styles.chatTool}>
        Fable&apos;s new flag could not be used: {parsed.error}
      </p>
    )
  }
  const flag = parsed.flag
  const shown = flagShown(item, flag)
  const noun = item.type === 'Add' ? 'verdict' : 'flag'
  // A failed write the reply started by itself stays up until the flag
  // is on the item or the link is pressed.
  const error = clickError ?? (!busy && !shown ? (auto?.error ?? null) : null)
  const run = async (body: { flag: FlagUpdate } | { undo: true }) => {
    setBusy(true)
    setError(null)
    const failed = await onFlag(body)
    setBusy(false)
    if (failed) setError(failed)
  }
  const name = noun === 'flag' ? 'Flag' : 'Verdict'
  const headIsOlder = answeredReview(item) !== null
  const foot = decided ? (
    <DecidedFoot
      done={shown}
      text={
        shown
          ? `Decided on this ${noun}`
          : headIsOlder
            ? 'Not used'
            : `New ${noun}, not used`
      }
    />
  ) : (
    <CardFoot
      applied={shown}
      appliedText={
        headIsOlder ? `The item shows this ${noun}` : `${name} updated`
      }
      offText={`Not the ${noun} on the item`}
      waitText={`Updating the ${noun}…`}
      applyText={`Update ${noun}`}
      lockedText={`Take back your suggestion to use this ${noun}`}
      onApply={busy ? undefined : () => void run({ flag })}
      undo={item.flagUndo && !busy ? () => void run({ undo: true }) : undefined}
    />
  )
  const canShow = !headIsOlder && !shown && !busy
  const box = (headIsOlder || (canShow && open)) && (
    <div className={styles.chatEdits}>
      <span className={styles.chatWho}>
        {shown ? `${name} updated` : `New ${noun}`}
      </span>
      <div className={styles.chatEditRow}>
        <span className={styles.label}>Verdict</span>
        <span>{verdictWords(flag.verdict)}</span>
      </div>
      <div className={styles.chatEditRow}>
        <span className={styles.label}>Reasons</span>
        <ul className={styles.reasons}>
          {flag.reasons.map((r, i) => (
            <li key={i}>
              <Reason text={r} />
            </li>
          ))}
        </ul>
      </div>
      {flag.title && (
        <div className={styles.chatEditRow}>
          <span className={styles.label}>Title</span>
          <span>{flag.title}</span>
        </div>
      )}
      {flag.changes && (
        <div className={styles.chatEditRow}>
          <span className={styles.label}>Changes</span>
          {flag.changes.length ? (
            <ul className={styles.reasons}>
              {flag.changes.map((c, i) => (
                <li key={i}>
                  {c.field} → {shownValue(c.to)}
                </li>
              ))}
            </ul>
          ) : (
            <span>None</span>
          )}
        </div>
      )}
      {flag.chips && (
        <div className={styles.chatEditRow}>
          <span className={styles.label}>Reject reasons</span>
          <ul className={styles.reasons}>
            {flag.chips.map((c, i) => (
              <li key={i}>{c}</li>
            ))}
          </ul>
        </div>
      )}
      {headIsOlder && foot}
    </div>
  )
  return (
    <>
      {!headIsOlder && (
        <div className={styles.chatFlagLine}>
          {foot}
          {canShow && (
            <button
              type="button"
              className={styles.chatLink}
              aria-expanded={open}
              onClick={() => setOpen(on => !on)}
            >
              {open ? 'Hide' : 'Show'}
            </button>
          )}
        </div>
      )}
      {box}
      {error && <p className={styles.chatError}>{error}</p>}
    </>
  )
}

/** Fable's review with their answer to his question (queue-asked.ts
 *  answeredReview), in the chat where it happened, after the messages that
 *  came before it; the review the item showed before stays at the panel's
 *  head (Bryce, 25 Nov 2026, Fangcun AI: "Fable's new review after they
 *  replied should come at the bottom of the chat"). Laid out like a
 *  verdict the chat sets; when something later replaced it, Update verdict
 *  puts it back on. */
export function AnsweredReviewCard({
  review,
  item,
  decided,
  onFlag,
}: {
  review: ShownReview
  item: QueueItem
  decided: Decided | null
  onFlag: (body: { flag: FlagUpdate }) => Promise<string | null>
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const flag: FlagUpdate = {
    verdict: review.verdict,
    reasons: review.reasons,
    chips: review.chips,
    title: null,
    changes: null,
  }
  const shown = flagShown(item, flag)
  const apply = async () => {
    setBusy(true)
    setError(null)
    const failed = await onFlag({ flag })
    setBusy(false)
    if (failed) setError(failed)
  }
  return (
    <div className={styles.chatMsg}>
      <span className={styles.chatWho}>Fable</span>
      <div className={styles.chatEdits}>
        <span className={styles.chatWho}>Reviewed again with their answer</span>
        <div className={styles.chatEditRow}>
          <span className={styles.label}>Verdict</span>
          <span>{verdictWords(review.verdict)}</span>
        </div>
        <div className={styles.chatEditRow}>
          <span className={styles.label}>Reasons</span>
          <ul className={styles.reasons}>
            {review.reasons.map((r, i) => (
              <li key={i}>
                <Reason text={r} />
              </li>
            ))}
          </ul>
        </div>
        {decided ? (
          <DecidedFoot
            done={shown}
            text={shown ? 'Decided on this verdict' : 'Not used'}
          />
        ) : (
          <CardFoot
            applied={shown}
            appliedText="The item shows this verdict"
            offText="Not the verdict on the item"
            waitText="Updating the verdict…"
            applyText="Update verdict"
            onApply={busy ? undefined : () => void apply()}
          />
        )}
        {error && <p className={styles.chatError}>{error}</p>}
      </div>
    </div>
  )
}

/** A card's foot on a decided item: what became of it, nothing to click. */
function DecidedFoot({ done, text }: { done: boolean; text: string }) {
  return (
    <div className={styles.chatCardFoot}>
      <span
        className={`${styles.chatTool} ${done ? '' : styles.chatNotApplied}`}
      >
        {text}
      </span>
    </div>
  )
}

function CardFoot({
  applied,
  appliedText,
  offText,
  waitText,
  applyText,
  lockedText = 'Take back your suggestion to use this',
  onApply,
  undoText = 'Undo',
  undo,
}: {
  applied: boolean
  appliedText: string
  /** Every card applies by itself: once off the page its Apply is a small
   *  link beside these words, not a button. */
  offText: string
  /** What the card says while it cannot be applied yet (onApply missing):
   *  its reply is still being written, or its write is on the way. */
  waitText: string
  applyText: string
  /** What an unused card says while their own suggestion waits. */
  lockedText?: string
  onApply?: () => void
  undoText?: string
  undo?: () => void
}) {
  // Their own suggestion waits on the item (Bryce checks first): what it
  // carries is fixed until they take it back, so a card neither applies
  // nor undoes.
  const { locked } = useContext(CardMode)
  if (locked) {
    return (
      <div className={styles.chatCardFoot}>
        <span
          className={`${styles.chatTool}${applied ? '' : ` ${styles.chatNotApplied}`}`}
        >
          {applied ? appliedText : lockedText}
        </span>
      </div>
    )
  }
  if (applied) {
    return (
      <div className={styles.chatCardFoot}>
        <span className={styles.chatTool}>{appliedText}</span>
        {undo && (
          <button type="button" className={styles.chatLink} onClick={undo}>
            {undoText}
          </button>
        )}
      </div>
    )
  }
  return (
    <div className={styles.chatCardFoot}>
      <span className={`${styles.chatTool} ${styles.chatNotApplied}`}>
        {onApply ? offText : waitText}
      </span>
      {onApply && (
        <button type="button" className={styles.chatLink} onClick={onApply}>
          {applyText}
        </button>
      )}
    </div>
  )
}

/** Fable's Markdown, drawn. queue-markdown.ts reads it (and says what a
 *  link may be); this only turns its blocks into the panel's own lean
 *  elements: a heading is a bold line, a table is plain rows. Until 18 Nov
 *  2026 a link with a label, a numbered list, a quote or a table showed as
 *  typed (Bryce: "please make Markdown come through properly, like
 *  links"). */
function Markdown({ text }: { text: string }) {
  const blocks = useMemo(() => parseMarkdown(text), [text])
  return <>{drawBlocks(blocks)}</>
}

function drawBlocks(blocks: Block[]): React.ReactNode[] {
  return blocks.map((b, i) => {
    switch (b.t) {
      case 'p':
        return <p key={i}>{drawInline(b.kids)}</p>
      case 'head':
        return (
          <p key={i} className={styles.chatHead}>
            {drawInline(b.kids)}
          </p>
        )
      case 'code':
        return (
          <pre key={i} className={styles.chatPre}>
            {b.text}
          </pre>
        )
      case 'quote':
        return <blockquote key={i}>{drawBlocks(b.blocks)}</blockquote>
      case 'rule':
        return <hr key={i} />
      case 'list': {
        // An item's first paragraph sits on the bullet's own line; a list
        // or a paragraph under it follows.
        const items = b.items.map((item, j) => (
          <li key={j}>
            {item[0]?.t === 'p'
              ? drawInline(item[0].kids)
              : drawBlocks(item.slice(0, 1))}
            {drawBlocks(item.slice(1))}
          </li>
        ))
        return b.ordered ? (
          <ol key={i} start={b.start}>
            {items}
          </ol>
        ) : (
          <ul key={i}>{items}</ul>
        )
      }
      case 'table': {
        const at = (k: number) =>
          b.align[k] ? { textAlign: b.align[k] ?? undefined } : undefined
        return (
          <div key={i} className={styles.chatTableWrap}>
            <table className={styles.chatTable}>
              <thead>
                <tr>
                  {b.head.map((cell, k) => (
                    <th key={k} style={at(k)}>
                      {drawInline(cell)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {b.rows.map((row, r) => (
                  <tr key={r}>
                    {row.map((cell, k) => (
                      <td key={k} style={at(k)}>
                        {drawInline(cell)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      }
    }
  })
}

/** One of Fable's reasons, with the links it puts on what it names (Bryce,
 *  22 Dec 2026: "It would be good if the fable review added inline links to
 *  things"). */
export function Reason({ text }: { text: string }) {
  const kids = useMemo(() => parseInline(text), [text])
  return <>{drawInline(kids)}</>
}

/** The ids of the item on show, its own row and its listing: a link to
 *  either keeps Airtable (queueLinkOf). */
export const OwnRecords = createContext<readonly (string | null)[]>([])

/** A link in Fable's words, only ever an http(s) address (webAddress). One
 *  to another listing's Airtable record opens it in the Queue, except an
 *  address written bare, which goes where it says. `data-auto` marks one
 *  written bare and `data-href` keeps an address changed here, so a quote
 *  carries it as Fable wrote it. */
function InlineLink({
  href,
  auto,
  children,
}: {
  href: string
  auto?: boolean
  children: React.ReactNode
}) {
  const own = useContext(OwnRecords)
  const here = auto ? null : queueLinkOf(href, own)
  return (
    <a
      href={here ?? href}
      target="_blank"
      rel="noopener noreferrer"
      {...(auto ? { 'data-auto': '' } : {})}
      {...(here ? { 'data-href': href } : {})}
    >
      {children}
    </a>
  )
}

export function drawInline(kids: Inline[]): React.ReactNode[] {
  return kids.map((k, i) => {
    switch (k.t) {
      case 'text':
        return k.text
      case 'br':
        return <br key={i} />
      case 'code':
        return <code key={i}>{k.text}</code>
      case 'strong':
        return <strong key={i}>{drawInline(k.kids)}</strong>
      case 'em':
        return <em key={i}>{drawInline(k.kids)}</em>
      case 'del':
        return <del key={i}>{drawInline(k.kids)}</del>
      case 'link':
        return (
          <InlineLink key={i} href={k.href} auto={k.auto}>
            {drawInline(k.kids)}
          </InlineLink>
        )
      case 'file': {
        // A file on the Mac: a web page cannot open it, so it is its
        // label and where it is, never a link.
        const label = plainText(k.kids)
          .trim()
          .replace(/^\/(?:Users|home)\/[^/]+\//, '~/')
        return label === k.path ? (
          <code key={i}>{k.path}</code>
        ) : (
          <span key={i}>
            {drawInline(k.kids)} (<code>{k.path}</code>)
          </span>
        )
      }
    }
  })
}

/** What is selected in the panel, as Markdown for the Reply quote: a link
 *  goes with its label and whole address, so Fable still sees where it
 *  pointed (the selection's own text is the label alone). A selection
 *  inside one link is that link. */
function quoteOf(sel: Selection): string {
  if (sel.rangeCount === 0 || sel.isCollapsed) return ''
  const range = sel.getRangeAt(0)
  const text = markdownOf(range.cloneContents() as unknown as DomNode)
  if (!text) return sel.toString().trim()
  const within = range.commonAncestorContainer
  const a = (
    within.nodeType === 1 ? (within as Element) : within.parentElement
  )?.closest('a[href]')
  const href = a?.getAttribute('href') ?? ''
  if (a && /^https?:\/\//i.test(href)) {
    return a.hasAttribute('data-auto') ? href : `[${text}](${href})`
  }
  return text
}
