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
  picturesThatFit,
  sitePagesFileName,
  sitePagesMarkdown,
  sitePagesMessage,
  sitePictureFileName,
  type AttachedPicture,
  type SitePages,
  type SitePicture,
} from '@/lib/admin/queue-site-pages'
import { TEAM_FILES_MAX_BYTES } from '@/lib/admin/queue-team-chat'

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

/** A message with the pages, ready for an item's chat: the pages file
 *  first, then the site's pictures. */
export interface PagesMessage {
  text: string
  files: File[]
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

function bytesOf(base64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(base64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

/** Fable sees PNG, JPEG, GIF and WebP pictures; a drawing (svg), an icon
 *  file or an AVIF is drawn here as a PNG, its long side 800 pixels for a
 *  drawing. Null when the browser cannot draw it: the file then goes as
 *  it came. */
async function asPng(blob: Blob, drawing: boolean): Promise<Blob | null> {
  const url = URL.createObjectURL(blob)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const w = img.naturalWidth || 300
    const h = img.naturalHeight || 150
    const scale = drawing
      ? Math.min(800 / Math.max(w, h), 8)
      : Math.min(1024 / Math.max(w, h), 1)
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(w * scale))
    canvas.height = Math.max(1, Math.round(h * scale))
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    return await new Promise<Blob | null>(done =>
      canvas.toBlob(done, 'image/png')
    )
  } catch (e) {
    console.warn('Send to Fable: a picture could not be drawn as a PNG', e)
    return null
  } finally {
    URL.revokeObjectURL(url)
  }
}

const SEEN_AS_IS = new Set([
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
])

/** A picture as the file that goes to the chat. */
async function pictureBlob(p: SitePicture): Promise<Blob> {
  const raw = new Blob([bytesOf(p.data)], { type: p.type })
  if (SEEN_AS_IS.has(p.type)) return raw
  return (await asPng(raw, p.type === 'image/svg+xml')) ?? raw
}

async function toMessage(pages: SitePages): Promise<PagesMessage> {
  const blobs = await Promise.all(pages.pictures.map(pictureBlob))
  // The pages file without the picture list, plus room for that list.
  const pagesBytes = new Blob([sitePagesMarkdown(pages)]).size + 4000
  const n = picturesThatFit(
    pagesBytes,
    blobs.map(b => b.size),
    TEAM_FILES_MAX_BYTES
  )
  const attached: AttachedPicture[] = []
  const files: File[] = []
  for (let i = 0; i < n; i++) {
    const name = sitePictureFileName(i, pages.pictures[i].kind, blobs[i].type)
    attached.push({ name, picture: pages.pictures[i] })
    files.push(new File([blobs[i]], name, { type: blobs[i].type }))
  }
  const md = new File(
    [sitePagesMarkdown(pages, attached, pages.pictures.slice(n))],
    sitePagesFileName(pages),
    { type: 'text/markdown' }
  )
  return {
    text: sitePagesMessage(pages, attached.length),
    files: [md, ...files],
    pages,
  }
}

/** The pages arrived: to the item's open chat, else open the item and let
 *  its chat take them; if it never does, into the item's box. */
async function deliver(id: string, raw: unknown) {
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
  let m: PagesMessage
  try {
    m = await toMessage(pages)
  } catch (e) {
    console.warn('Send to Fable: the pages could not be made into a message', e)
    reply({ ok: false, error: 'The Queue could not read what came.' })
    return
  }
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
        if (typeof msg.id === 'string') void deliver(msg.id, msg.payload)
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
