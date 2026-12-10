'use client'

// The Queue page's side of the Send to Fable extension (tools/send-to-fable,
// 10 Dec 2026). When a listing's site blocks Fable, "Show Fable the site"
// in the item's chat opens the site in the person's own Chrome; they click
// through the pages, press Send, and the pages arrive here, as a file in a
// message to that item's chat.
//
// The extension's script in this page (queue-bridge.js) and this module
// talk with window.postMessage, each taking only messages from this very
// window. Nothing shows unless the extension has said hello, so a browser
// without it sees no change.

import { useSyncExternalStore } from 'react'
import {
  parseSitePages,
  sitePagesFileName,
  sitePagesMarkdown,
  sitePagesMessage,
  type SitePages,
} from '@/lib/admin/queue-site-pages'

const FROM_PAGE = 'aisafety-queue'
const FROM_EXTENSION = 'send-to-fable'

/** What the extension is recording now (null: nothing). */
export interface Recording {
  item: string | null
  name: string | null
  hosts: string[]
  count: number
  max: number
}

interface Snapshot {
  /** The extension is in this browser. */
  installed: boolean
  recording: Recording | null
}

/** A message with the pages, ready for an item's chat. */
export interface PagesMessage {
  text: string
  file: File
  pages: SitePages
}

/** An open chat that takes the pages for its item. */
type Taker = (m: PagesMessage) => void

let snapshot: Snapshot = { installed: false, recording: null }
const listeners = new Set<() => void>()
const takers = new Map<string, Taker>()
/** The items whose chats opened most recently, last last: pages recorded
 *  from the toolbar button (for no item) go to the newest. */
const opened: string[] = []
/** Pages for an item whose chat is not open yet: the page opens the item,
 *  and its chat takes them as it mounts. */
const waiting = new Map<string, { m: PagesMessage; settle: Settle }>()
type Settle = (r: { ok: boolean; error?: string; waiting?: boolean }) => void
const answers = new Map<
  string,
  (r: { ok: boolean; error: string | null }) => void
>()
let started = false
let fallback: ((id: string, m: PagesMessage) => void) | null = null

function set(next: Partial<Snapshot>) {
  snapshot = { ...snapshot, ...next }
  for (const l of listeners) l()
}

function post(msg: Record<string, unknown>) {
  window.postMessage({ source: FROM_PAGE, ...msg }, window.location.origin)
}

function readRecording(raw: unknown): Recording | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const hosts = Array.isArray(r.hosts)
    ? r.hosts.filter((h): h is string => typeof h === 'string').slice(0, 5)
    : []
  return {
    item: typeof r.item === 'string' && r.item ? r.item : null,
    name: typeof r.name === 'string' && r.name ? r.name : null,
    hosts,
    count: typeof r.count === 'number' ? r.count : 0,
    max: typeof r.max === 'number' ? r.max : 30,
  }
}

function toMessage(pages: SitePages): PagesMessage {
  const file = new File([sitePagesMarkdown(pages)], sitePagesFileName(pages), {
    type: 'text/markdown',
  })
  return { text: sitePagesMessage(pages), file, pages }
}

/** The pages arrived: to the item's open chat, else open the item and let
 *  its chat take them; if it never does, into the item's box. */
function deliver(id: string, raw: unknown) {
  const reply = (r: {
    ok: boolean
    error?: string
    name?: string | null
    waiting?: boolean
  }) => post({ type: 'delivered', id, ...r })
  const pages = parseSitePages(raw)
  if (!pages) {
    reply({ ok: false, error: 'No readable pages came.' })
    return
  }
  const target = pages.item ?? opened[opened.length - 1] ?? null
  if (!target) {
    reply({
      ok: false,
      error:
        "Open the listing's chat in the Queue, then press Send again: these pages were recorded for no listing in particular.",
    })
    return
  }
  const m = toMessage(pages)
  const take = takers.get(target)
  if (take) {
    take(m)
    reply({ ok: true, name: pages.name })
    return
  }
  // Open the item (the page follows the address's #id), then wait for its
  // chat to mount.
  const settle: Settle = r => reply({ ...r, name: pages.name })
  waiting.set(target, { m, settle })
  window.location.hash = `#${target}`
  window.setTimeout(() => {
    const left = waiting.get(target)
    if (!left || left.m !== m) return
    waiting.delete(target)
    // The chat never opened (the Mac is off, or the item is gone from the
    // list): the message waits in the item's box instead.
    if (fallback) {
      fallback(target, m)
      settle({ ok: true, waiting: true })
    } else {
      settle({ ok: false, error: "The listing's chat did not open." })
    }
  }, 8000)
}

function start() {
  if (started || typeof window === 'undefined') return
  started = true
  window.addEventListener('message', event => {
    if (event.source !== window || event.origin !== window.location.origin)
      return
    const msg = event.data as Record<string, unknown> | null
    if (!msg || msg.source !== FROM_EXTENSION || typeof msg.type !== 'string')
      return
    switch (msg.type) {
      case 'hello':
        if (!snapshot.installed) set({ installed: true })
        return
      case 'state':
        set({ installed: true, recording: readRecording(msg.state) })
        return
      case 'deliver':
        if (typeof msg.id === 'string') deliver(msg.id, msg.payload)
        return
      case 'record-result':
      case 'send-result':
      case 'stop-result': {
        const done = typeof msg.id === 'string' && answers.get(msg.id)
        if (!done) return
        answers.delete(msg.id as string)
        done({
          ok: msg.ok === true,
          error: typeof msg.error === 'string' ? msg.error : null,
        })
        return
      }
      default:
        return
    }
  })
  post({ type: 'hello' })
}

function subscribe(l: () => void) {
  start()
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

const SERVER: Snapshot = { installed: false, recording: null }

/** Whether the extension is here, and what it is recording. */
export function useSendToFable(): Snapshot {
  return useSyncExternalStore(
    subscribe,
    () => snapshot,
    () => SERVER
  )
}

function request(
  type: 'record' | 'send' | 'stop',
  extra: Record<string, unknown> = {}
): Promise<{ ok: boolean; error: string | null }> {
  start()
  const id = crypto.randomUUID()
  return new Promise(resolve => {
    const timer = window.setTimeout(() => {
      if (!answers.delete(id)) return
      resolve({
        ok: false,
        error: 'The Send to Fable extension did not answer. Reload the page.',
      })
      // Sending can take a while (the chat takes the pages first).
    }, 30_000)
    answers.set(id, r => {
      window.clearTimeout(timer)
      resolve(r)
    })
    post({ type, id, ...extra })
  })
}

/** "Show Fable the site": the extension opens a tab that asks Chrome for
 *  the site, then opens it, recording for this item. */
export function recordSite(url: string, item: string, name: string | null) {
  return request('record', { url, item, name: name ?? '' })
}

export const sendRecording = () => request('send')
export const stopRecording = () => request('stop')

/** An item's chat, open: it takes the pages recorded for its item. */
export function takePages(item: string, take: Taker): () => void {
  takers.set(item, take)
  const i = opened.indexOf(item)
  if (i >= 0) opened.splice(i, 1)
  opened.push(item)
  const left = waiting.get(item)
  if (left) {
    waiting.delete(item)
    take(left.m)
    left.settle({ ok: true })
  }
  return () => {
    if (takers.get(item) === take) takers.delete(item)
    const j = opened.indexOf(item)
    if (j >= 0) opened.splice(j, 1)
  }
}

/** Where pages go when the item's chat never opens: its box (Chat.tsx). */
export function whenNoChat(put: (item: string, m: PagesMessage) => void) {
  fallback = put
}
