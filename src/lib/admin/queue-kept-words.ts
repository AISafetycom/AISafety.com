// Words typed in a Queue box and not sent yet, kept per box in this browser
// (Bryce, 22 Dec 2026: "I had written something in the box to reply to Rob,
// and then went to another listing and came back and it was gone"). These
// are the pure parts, kept apart for the tests; the store the page uses is
// src/app/admin/queue/keptWords.ts.

/** Words nobody touched for this long drop out. */
export const KEPT_DAYS = 30

export interface Kept {
  text: string
  /** When they were last typed at (ms). */
  at: number
}
export type KeptWords = Record<string, Kept>

/** What the browser holds, or nothing when it is empty or garbled. */
export function parseKept(raw: string | null): KeptWords {
  let saved: unknown = null
  try {
    saved = JSON.parse(raw ?? '{}')
  } catch {
    // Garbled: nothing kept.
  }
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return {}
  const out: KeptWords = {}
  for (const [key, k] of Object.entries(saved)) {
    if (k && typeof k.text === 'string' && typeof k.at === 'number') {
      out[key] = { text: k.text, at: k.at }
    }
  }
  return out
}

/** `all` with `key`'s words set to `text` (nothing but spaces: dropped),
 *  and without the ones too old to matter. */
export function withKept(
  all: KeptWords,
  key: string,
  text: string,
  now: number
): KeptWords {
  const cutoff = now - KEPT_DAYS * 86_400_000
  const out: KeptWords = {}
  for (const [k, v] of Object.entries(all)) {
    if (k !== key && v.at > cutoff) out[k] = v
  }
  if (text.trim()) out[key] = { text, at: now }
  return out
}

/** The key of the box a question, an answer or a note for someone is
 *  written in. One per item: only one of them is ever open on it, and words
 *  begun in one are still there when the item turns to another (Rob asks
 *  while a note for him is half written). */
export function boxKey(itemId: string): string {
  return `${itemId}:box`
}

/** The key of the note that goes with a decision or a suggestion. */
export function decisionNoteKey(itemId: string): string {
  return `${itemId}:note`
}

/** The key of the "Bryce checks first" tick on an item (queue-check.ts,
 *  tickToKeep): kept like words, so an item somebody was unsure about is
 *  still ticked after a reload, not published by the next A. */
export function checkKey(itemId: string): string {
  return `${itemId}:check`
}
