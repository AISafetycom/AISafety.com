'use client'

import {
  createContext,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { flushSync } from 'react-dom'
import Icon from '@/components/Icon'
import type { AgentInfo } from '@/lib/admin/queue'
import { insertDictated, isDictationKey } from '@/lib/admin/queue-dictation'
import { base64Of } from './Chat'
import { ModKey, isMac, useMac, withMod } from './keys'
import styles from './queue.module.css'
import { dictatingNow, useDictation } from './useDictation'

// Dictation in a text box of the Queue: what the reject panel's reason box
// (RejectReason.tsx) and every other big box (DictatedBox.tsx) share. The
// Mac turns the recording into words (~/Queue/dictate.py), so nothing goes
// to another service, and there is a mic only where the Mac answers. The
// Fable chat has its own (Chat.tsx), since its words can also become a
// message that is sent after the panel closed.

/** Where dictated words come from: the Mac's agent, asked about the item on
 *  show. Null where there is none (a teammate's page, or the Mac is off). */
export interface DictateFrom {
  agent: AgentInfo
  itemId: string
}
export const DictateContext = createContext<DictateFrom | null>(null)

/** Gives the text boxes inside it a mic, when there is an agent that can
 *  turn speech into text. */
export function DictateProvider({
  agent,
  itemId,
  children,
}: {
  agent: AgentInfo | null
  itemId: string
  children: React.ReactNode
}) {
  const from = useMemo(
    () => (agent ? { agent, itemId } : null),
    [agent, itemId]
  )
  return <DictateContext value={from}>{children}</DictateContext>
}

/** Runs once the dictated words are in the box: its whole text, and whether
 *  words just went in. */
type Then = (text: string, dictated: boolean) => void

export type BoxDictation = Omit<ReturnType<typeof useBoxDictation>, 'micRef'>

/** Where the cursor is: ⌘D in another text box (the Fable chat's) stays
 *  that box's. */
function inOtherField(el: Element | null, own: Element | null): boolean {
  if (!el || el === own) return false
  if (el instanceof HTMLTextAreaElement) return true
  if (el instanceof HTMLInputElement)
    return !['checkbox', 'radio', 'button', 'submit', 'reset'].includes(el.type)
  return el instanceof HTMLElement && el.isContentEditable
}

export function useBoxDictation({
  from,
  boxRef,
  text,
  write,
  gone,
  takesKey,
}: {
  from: DictateFrom | null
  boxRef: React.RefObject<HTMLTextAreaElement | null>
  /** What the box holds. */
  text: string
  /** Puts text in the box while it is open. */
  write: (text: string) => void
  /** The box closed before its words were in: its whole text with them.
   *  Absent: the recording is thrown away with the box. */
  gone?: (text: string) => void
  /** ⌘D starts it with the cursor in the box ('cursor'), or also with the
   *  cursor in no text box at all ('open'). */
  takesKey: 'cursor' | 'open'
}) {
  const micRef = useRef<HTMLButtonElement>(null)
  const textRef = useRef(text)
  const fromRef = useRef(from)
  const cb = useRef({ write, gone })
  useLayoutEffect(() => {
    textRef.current = text
    fromRef.current = from
    cb.current = { write, gone }
  })
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  const [heard, setHeard] = useState<{
    text: string
    retry?: () => void
  } | null>(null)
  // The box as it was when dictation started, and where the words go.
  const liveAt = useRef<{ text: string; from: number; to: number } | null>(null)
  // What waits for the words (withWords), and whether it goes ahead when
  // there were none.
  const after = useRef<{ then: Then; evenIfNone: boolean } | null>(null)

  const markStart = () => {
    const el = boxRef.current
    const now = textRef.current
    liveAt.current =
      el && document.activeElement === el
        ? { text: now, from: el.selectionStart, to: el.selectionEnd }
        : { text: now, from: now.length, to: now.length }
  }
  const put = (next: string) => {
    textRef.current = next
    cb.current.write(next)
  }
  const post = async (body: Record<string, unknown>) => {
    const f = fromRef.current
    if (!f) throw new Error('the Mac agent is not connected.')
    return fetch(`http://127.0.0.1:${f.agent.port}/chat/dictate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...body, id: f.itemId, token: f.agent.token }),
      cache: 'no-store',
    })
  }
  const dictation = useDictation({
    meterRef: micRef,
    leave: gone ? 'keep' : 'cancel',
    transcribe: async (audio, { context, partial }) => {
      const res = await post({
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
      post({ warm: true }).catch(e =>
        console.warn('Queue: the Mac did not get dictation ready', e)
      )
    },
    onMic: async (on, dictation) => {
      try {
        const res = await post({ mic: on ? 'on' : 'off', dictation })
        const data = (await res.json()) as { quiet?: boolean }
        return data.quiet === true
      } catch (e) {
        console.warn('Queue: the Mac did not change its sound', e)
        return false
      }
    },
    onLive: words => {
      const at = liveAt.current
      if (!at) return
      if (!words) liveAt.current = null
      if (!mounted.current) {
        // Thrown away after the box closed: it may hold the words so far.
        if (!words) cb.current.gone?.(at.text)
        return
      }
      const next = words
        ? insertDictated(at.text, at.from, at.to, words)
        : { text: at.text, caret: at.to }
      put(next.text)
      requestAnimationFrame(() =>
        boxRef.current?.setSelectionRange(next.caret, next.caret)
      )
    },
    onWords: words => {
      const at = liveAt.current
      liveAt.current = null
      const waiting = after.current
      after.current = null
      const el = boxRef.current
      const now = at?.text ?? textRef.current
      const [start, end] = at
        ? [at.from, at.to]
        : el && document.activeElement === el
          ? [el.selectionStart, el.selectionEnd]
          : [now.length, now.length]
      const next = insertDictated(now, start, end, words)
      if (!mounted.current) {
        if (!cb.current.gone) return
        cb.current.gone(next.text)
        waiting?.then(next.text, true)
        return
      }
      setHeard(null)
      if (waiting) {
        // On the page before what waited for them runs: it may press a
        // button that reads them there.
        flushSync(() => put(next.text))
        waiting.then(next.text, true)
        return
      }
      put(next.text)
      requestAnimationFrame(() => {
        const box = boxRef.current
        if (!box) return
        box.focus()
        box.setSelectionRange(next.caret, next.caret)
      })
    },
    onProblem: (message, retry) => {
      const waiting = after.current
      after.current = null
      if (!mounted.current) return
      // Nothing was said: leaving the box goes ahead. Words that were said
      // and did not come back keep it open, with Try again.
      if (waiting?.evenIfNone && !retry) {
        waiting.then(textRef.current, false)
        return
      }
      setHeard({ text: message, retry })
    },
  })
  const { state, holding, finish, press, toggle: tap } = dictation
  const listening = state === 'listening' || state === 'starting'

  /** Runs `then` once the words being dictated are in the box: at once when
   *  there are none. */
  const withWords = (then: Then, evenIfNone = false) => {
    if (state === 'starting') {
      // Still asking for the microphone: with what is typed.
      finish('cancel')
      then(textRef.current, false)
    } else if (state === 'off' || !finish('send')) {
      then(textRef.current, false)
    } else {
      after.current = { then, evenIfNone }
    }
  }

  /** The mic (`key` false) or ⌘D (`key` true, which can be held to talk). */
  const toggle = (key = false) => {
    setHeard(null)
    if (state === 'off') {
      boxRef.current?.focus()
      markStart()
    }
    if (key) press()
    else tap()
  }
  const keyRef = useRef({ toggle, state })
  useEffect(() => {
    keyRef.current = { toggle, state }
  })
  // This listens first, on the way down, ahead of the chat's. Once it
  // listens, ⌘D stops it wherever the cursor is; while another box listens,
  // ⌘D is that one's.
  const canDictate = from !== null
  useEffect(() => {
    if (!canDictate) return
    const mac = isMac()
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || !isDictationKey(e, mac)) return
      const { toggle, state } = keyRef.current
      if (state === 'off') {
        const at = document.activeElement
        const mine =
          takesKey === 'cursor'
            ? at !== null && at === boxRef.current
            : !inOtherField(at, boxRef.current)
        if (dictatingNow() || !mine) return
      }
      // Not the browser's bookmark, and not the chat's dictation.
      e.preventDefault()
      e.stopPropagation()
      if (!e.repeat) toggle(true)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [canDictate, takesKey, boxRef])

  return {
    canDictate,
    micRef,
    state,
    listening,
    holding,
    heard,
    clearHeard: useCallback(() => setHeard(null), []),
    toggle,
    withWords,
    /** Puts the words in, and stays in the box. */
    stop: () => finish('stop'),
    /** Throws the recording away. */
    cancel: () => finish('cancel'),
  }
}

/** The box's placeholder while it listens, or `idle`. */
export function dictationPlaceholder(d: BoxDictation, idle?: string) {
  return d.state === 'transcribing'
    ? 'Turning your words into text…'
    : d.listening
      ? 'Listening…'
      : idle
}

/** The mic, in the box's corner. */
export function DictationMic({
  d,
  micRef,
  label = 'Dictate',
  disabled = false,
}: {
  d: BoxDictation
  micRef: React.RefObject<HTMLButtonElement | null>
  label?: string
  disabled?: boolean
}) {
  const mac = useMac()
  if (!d.canDictate) return null
  return (
    <button
      ref={micRef}
      type="button"
      className={`${styles.chatMic}${d.listening ? ` ${styles.chatMicOn}` : ''}`}
      aria-label={d.listening ? 'Stop dictating' : label}
      aria-pressed={d.listening}
      title={
        d.state === 'transcribing'
          ? 'Turning your words into text…'
          : d.listening
            ? `Stop dictating (${withMod(mac, 'D')})`
            : `${label} (${withMod(mac, 'D')})`
      }
      disabled={disabled || d.state === 'transcribing'}
      // The box keeps the cursor, so the words go where it is.
      onMouseDown={e => e.preventDefault()}
      onClick={() => d.toggle()}
    >
      {d.state === 'transcribing' ? (
        <span className={styles.chatMicBusy} />
      ) : d.listening ? (
        <span className={styles.chatMicDot} />
      ) : (
        <Icon src="/images/icons/microphone.svg" size={16} />
      )}
    </button>
  )
}

/** Under the box: the keys while it listens, or why the words did not come. */
export function DictationNote({
  d,
  done,
  className = '',
}: {
  d: BoxDictation
  /** What finishing the box does, with its key: "Enter rejects". */
  done: React.ReactNode
  className?: string
}) {
  const { heard } = d
  const mac = useMac()
  return (
    <>
      {d.state === 'listening' && (
        <span className={`${styles.chatDictating} ${className}`}>
          {d.holding ? (
            <>
              Let go of <ModKey /> to put the words in · <kbd>Esc</kbd> cancels
            </>
          ) : (
            <>
              <kbd>{withMod(mac, 'D')}</kbd> puts the words in · {done} ·{' '}
              <kbd>Esc</kbd> cancels
            </>
          )}
        </span>
      )}
      {heard && (
        <span
          role="alert"
          className={`${styles.chatError} ${styles.dictationProblem} ${className}`}
        >
          {heard.text}
          {heard.retry && (
            <>
              {' '}
              <button
                type="button"
                className={styles.chatLink}
                // Before the box loses the cursor, which would close it.
                onMouseDown={e => e.preventDefault()}
                onClick={() => {
                  const again = heard.retry
                  d.clearHeard()
                  again?.()
                }}
              >
                Try again
              </button>
            </>
          )}
        </span>
      )}
    </>
  )
}
