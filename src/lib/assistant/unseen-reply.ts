/*
  The chatbot reply that arrived while the chat was closed or the tab was in
  the background, kept until the visitor brings it into view and the browser
  reports it seen.

  It lives in the tab's session storage, next to the conversation itself. Held
  only in memory it was lost on every full page load, while the reply was still
  there to be read, so a visitor who moved to another page and reopened the
  chat was logged as never having seen it.
*/

const UNSEEN_KEY = 'aisafety-assistant-unseen-v1'

export interface UnseenReply {
  /** The reply's position in the visitor's message list. */
  turnIndex: number
  /** When they sent the message it answers (Date.now()). */
  sentAt: number
  /** The conversation the reply belongs to. */
  sessionId: string
}

/** Used only while the browser refuses storage (blocked, or full). */
let memoryFallback: UnseenReply | null = null

function isUnseenReply(value: unknown): value is UnseenReply {
  if (!value || typeof value !== 'object') return false
  const v = value as Record<string, unknown>
  return (
    typeof v.turnIndex === 'number' &&
    typeof v.sentAt === 'number' &&
    typeof v.sessionId === 'string'
  )
}

/** Remembers the reply waiting to be seen; null once it has been. */
export function storeUnseenReply(reply: UnseenReply | null): void {
  memoryFallback = null
  try {
    if (reply) sessionStorage.setItem(UNSEEN_KEY, JSON.stringify(reply))
    else sessionStorage.removeItem(UNSEEN_KEY)
  } catch (err) {
    // Chatbot logging is best-effort and must never break the chat.
    console.warn('[assistant] unseen reply not stored', err)
    memoryFallback = reply
  }
}

export function loadUnseenReply(): UnseenReply | null {
  if (memoryFallback) return memoryFallback
  try {
    const raw = sessionStorage.getItem(UNSEEN_KEY)
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    return isUnseenReply(parsed) ? parsed : null
  } catch (err) {
    // Same as above: a report we can't make, never an error for the visitor.
    console.warn('[assistant] unseen reply not read', err)
    return null
  }
}
