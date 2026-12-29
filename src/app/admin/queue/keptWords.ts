'use client'

import { useCallback, useSyncExternalStore } from 'react'
import {
  parseKept,
  withKept,
  type KeptWords,
} from '@/lib/admin/queue-kept-words'

// What is typed in a Queue box and not sent yet: kept in this browser per
// box, so it is still there after a look at another item or a reload (22
// Dec 2026). It works like React state that outlives the box, and it can be
// written after the box has gone (dictated words that land late). The Fable
// chat's own box keeps its words the same way (Chat.tsx, chat-drafts), with
// a quote and files beside them.
const KEY = 'aisafety-admin-queue:kept-words'

let cache: KeptWords | null = null
const listeners = new Set<() => void>()

function read(): KeptWords {
  try {
    return parseKept(localStorage.getItem(KEY))
  } catch {
    // Storage refused: the words last as long as the page does.
    return cache ?? {}
  }
}

/** The words kept under `key`, '' for none. */
export function keptWords(key: string): string {
  if (typeof window === 'undefined') return ''
  cache ??= read()
  return cache[key]?.text ?? ''
}

export function keepWords(key: string, text: string) {
  if (keptWords(key) === text) return
  // Read again first: another tab may have kept words of its own since.
  cache = withKept(read(), key, text, Date.now())
  try {
    localStorage.setItem(KEY, JSON.stringify(cache))
  } catch (e) {
    console.warn('[admin-queue] typed words are not kept past a reload', e)
  }
  for (const tell of listeners) tell()
}

function subscribe(tell: () => void) {
  // Another tab typed, or sent what was typed.
  const onStorage = (e: StorageEvent) => {
    if (e.key !== KEY && e.key !== null) return
    cache = null
    tell()
  }
  listeners.add(tell)
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(tell)
    window.removeEventListener('storage', onStorage)
  }
}

/** Like useState(''), kept under `key`. The setter goes on working once the
 *  box has closed. */
export function useKeptWords(key: string): [string, (text: string) => void] {
  const text = useSyncExternalStore(
    subscribe,
    () => keptWords(key),
    () => ''
  )
  const set = useCallback((next: string) => keepWords(key, next), [key])
  return [text, set]
}
