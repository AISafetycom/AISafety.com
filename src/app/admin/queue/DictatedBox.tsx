'use client'

import {
  useContext,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { useMac } from './keys'
import styles from './queue.module.css'
import {
  DictateContext,
  DictationMic,
  DictationNote,
  dictationPlaceholder,
  useBoxDictation,
} from './useBoxDictation'

// Every big text box in the Queue, with dictation in it (Bryce, 22 Dec
// 2026: "let's always add dictation to big text boxes"). A new one uses
// this instead of a bare <textarea>. The mic in the corner starts it, or ⌘D
// with the cursor in the box; the words show as he speaks, as in the Fable
// chat. There is a mic only where the Mac answers (DictateContext).
//
// Two kinds:
//   a message (`onSubmit`): Enter starts a new line, ⌘Enter sends;
//   an editor (`onLeave`): Enter, or a click elsewhere, closes it and keeps
//   the words; Shift+Enter starts a new line; Esc drops them (`onCancel`).
//
// While it listens the cursor stays in the box, and pressing anything else
// on the page puts the words in first and then does what was pressed. So
// Publish never goes without the end of a sentence, and an editor never
// closes on half of one.

/** Sizes a text box to what is typed in it, so a long description is never
 *  hidden behind a scrollbar. */
function fitToText(el: HTMLTextAreaElement | null) {
  if (!el) return
  el.style.height = 'auto'
  // scrollHeight leaves out the border; offset - client is exactly that.
  el.style.height = `${el.scrollHeight + el.offsetHeight - el.clientHeight}px`
}

/** Enter finishes an editor the way clicking away does: the words are kept
 *  and the box closes. Shift+Enter starts a new line, as in the chat box
 *  (Bryce, 27 Oct 2026: "make ENTER save the field, no CMD necessary";
 *  Cmd+Enter, the 17 Sept 2026 key, still works). Enter that confirms an
 *  accented letter or a word being composed is left to the keyboard. */
function isDoneKey(e: React.KeyboardEvent): boolean {
  return e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing
}

/** What a click outside the box lands on, when it is something to press. */
const PRESSABLE =
  'a, button, input, select, textarea, label, summary, [role="button"], [tabindex="0"]'

type BoxProps = Omit<
  React.ComponentPropsWithoutRef<'textarea'>,
  | 'value'
  | 'defaultValue'
  | 'onChange'
  | 'onInput'
  | 'onBlur'
  | 'onSubmit'
  | 'readOnly'
> & {
  /** The words, held by the page; or `defaultValue`, held here. */
  value?: string
  defaultValue?: string
  /** Every change, typed or dictated. Dictated words may land after the box
   *  has closed. */
  onText?: (text: string) => void
  /** A message: ⌘Enter. */
  onSubmit?: (text: string) => void
  /** An editor: left with these words. */
  onLeave?: (text: string) => void
  /** Esc, while it does not listen. */
  onCancel?: () => void
  /** What finishing it does, under the box while it listens: "saves". */
  does?: string
  /** Beside the mic: the paperclip. */
  corner?: React.ReactNode
  wrapClass?: string
  boxRef?: React.Ref<HTMLTextAreaElement>
}

export default function DictatedBox({
  value,
  defaultValue = '',
  onText,
  onSubmit,
  onLeave,
  onCancel,
  does = 'saves',
  corner,
  wrapClass = '',
  boxRef,
  className = '',
  placeholder,
  disabled,
  onKeyDown,
  ...rest
}: BoxProps) {
  const from = useContext(DictateContext)
  const mac = useMac()
  const [own, setOwn] = useState(defaultValue)
  const text = value ?? own
  const ref = useRef<HTMLTextAreaElement>(null)
  const wrapRef = useRef<HTMLSpanElement>(null)
  useImperativeHandle(boxRef, () => ref.current!)
  // What waited for the words runs with the page as it is by then.
  const latest = useRef({ onSubmit, onLeave })
  useLayoutEffect(() => {
    latest.current = { onSubmit, onLeave }
  })
  // An editor is left once: by Esc, or with its words. One the page keeps
  // open (its words were refused) starts again when the cursor is back.
  const left = useRef(false)
  const leave = (words: string) => {
    if (left.current) return
    left.current = true
    latest.current.onLeave?.(words)
  }
  const write = (next: string) => {
    setOwn(next)
    onText?.(next)
  }
  const { micRef, ...d } = useBoxDictation({
    from,
    boxRef: ref,
    text,
    write,
    gone: next => {
      onText?.(next)
      leave(next)
    },
    takesKey: 'cursor',
  })
  const dictating = d.state !== 'off'
  useLayoutEffect(() => fitToText(ref.current), [text])
  // A message opens with the cursor after the words that waited in it: a
  // browser puts it before them, where dictated words would then go.
  const message = onSubmit !== undefined
  useLayoutEffect(() => {
    const el = ref.current
    if (message) el?.setSelectionRange(el.value.length, el.value.length)
  }, [message])

  /** Enter in an editor, ⌘Enter in a message: with the dictated words. */
  const finish = () =>
    d.withWords(words => {
      const send = latest.current.onSubmit
      if (send) send(words)
      else ref.current?.blur()
    }, !onSubmit)

  // Pressing something else while it listens (see above).
  const pressRef = useRef<(e: MouseEvent) => void>(() => {})
  useEffect(() => {
    pressRef.current = e => {
      const at = e.target
      if (!(at instanceof Element) || wrapRef.current?.contains(at)) return
      if (e.type === 'mousedown') {
        // The cursor stays in the box.
        e.preventDefault()
        return
      }
      // The press sent on below, or one made by the page itself.
      if (!e.isTrusted) return
      const pressed = at.closest<HTMLElement>(PRESSABLE)
      if (!pressed && !onLeave) return
      e.preventDefault()
      e.stopPropagation()
      d.withWords(() => {
        ref.current?.blur()
        // After the box has closed and the page has what was in it.
        requestAnimationFrame(() => {
          const to = pressed ?? at
          if (!to.isConnected || !(to instanceof HTMLElement)) return
          if (to.matches('input, select, textarea')) to.focus()
          to.click()
        })
      }, true)
    }
  })
  useEffect(() => {
    if (!dictating) return
    const onPress = (e: MouseEvent) => pressRef.current(e)
    window.addEventListener('mousedown', onPress, true)
    window.addEventListener('click', onPress, true)
    return () => {
      window.removeEventListener('mousedown', onPress, true)
      window.removeEventListener('click', onPress, true)
    }
  }, [dictating])

  return (
    <span
      ref={wrapRef}
      className={`${styles.wordBox}${d.canDictate ? ` ${styles.wordBoxMic}` : ''}${corner ? ` ${styles.wordBoxCorner}` : ''} ${wrapClass}`}
    >
      <span className={styles.wordBoxField}>
        <textarea
          {...rest}
          ref={ref}
          className={`${styles.input} ${className}`}
          value={text}
          disabled={disabled}
          placeholder={dictationPlaceholder(d, placeholder)}
          // The words show here as he speaks; typing would land in the
          // middle of them.
          readOnly={dictating}
          onChange={e => write(e.target.value)}
          onFocus={() => {
            left.current = false
          }}
          onKeyDown={e => {
            const done = onSubmit
              ? e.key === 'Enter' && (e.metaKey || e.ctrlKey)
              : isDoneKey(e)
            if (done) {
              e.preventDefault()
              if (!e.repeat) finish()
              return
            }
            if (dictating) {
              if (e.key === 'Escape') {
                // Throws the recording away; the box stays as it was.
                e.preventDefault()
                e.stopPropagation()
                if (d.listening) d.cancel()
              } else if (e.key === 'Enter' || e.key === 'Tab') {
                e.preventDefault()
                d.stop()
              }
              return
            }
            if (e.key === 'Escape' && onCancel) {
              // Not the page's Esc, which would blur the box (a save) or
              // close the pop-up it is in.
              e.preventDefault()
              e.stopPropagation()
              left.current = true
              onCancel()
              return
            }
            onKeyDown?.(e)
          }}
          onBlur={e => {
            // A switch to another tab or app is not leaving the box: it
            // stays open with what was typed (Bryce, 10 Dec 2026: "When I am
            // editing a field and switch tabs, it closes the field
            // editor"). It is then still the page's focused element.
            if (!onLeave || document.activeElement === e.currentTarget) return
            d.withWords(leave, true)
          }}
        />
        <DictationMic d={d} micRef={micRef} disabled={disabled} />
        {corner}
      </span>
      <DictationNote
        d={d}
        done={
          <>
            <kbd>{onSubmit ? (mac ? '⌘ Enter' : 'Ctrl+Enter') : 'Enter'}</kbd>{' '}
            {does}
          </>
        }
      />
    </span>
  )
}
