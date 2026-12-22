'use client'

import { useContext, useImperativeHandle, useRef } from 'react'
import styles from './queue.module.css'
import {
  DictateContext,
  DictationMic,
  DictationNote,
  dictationPlaceholder,
  useBoxDictation,
} from './useBoxDictation'
import { usePhone } from './phone'

// The reject panel's "Other reason…" box, with dictation (Bryce, 16 Nov
// 2026: "Let's add dictation to this"). It works as the Fable chat's does:
// the mic in the box, or Cmd+D while the panel is open, starts it; Cmd+D
// again puts the words in the box, Enter puts them in and rejects, Esc
// throws the recording away. The Mac turns the recording into words
// (~/Queue/dictate.py), so nothing goes to another service. Since 17 Nov
// 2026 the words show in the box as he speaks (only words that have stopped
// changing, since 19 Nov 2026), and holding ⌘ after ⌘D is hold-to-talk.
//
// The box grows with what is in it (Bryce, 18 Nov 2026: "the text field
// should expand if the text is too long"): wider first, up to the panel's
// width, then onto more lines. So it is a one-row textarea laid over a
// hidden copy of its own text, which is what gives the box its size
// (`.otherBox::after` in queue.module.css). A reason stays one paragraph:
// Enter rejects, and a pasted line break becomes a space.

export interface RejectReasonControl {
  /** Confirm reject: with the words first when it is listening. */
  reject: () => void
}

export default function RejectReason({
  value,
  onChange,
  chips,
  busy,
  onPick,
  onReject,
  onCancel,
  control,
}: {
  value: string
  onChange: (text: string) => void
  /** The reasons on offer: 1–9 picks one while the box is empty. */
  chips: string[]
  busy: boolean
  onPick: (chip: string) => void
  /** Reject; `typed` is the box's text when the words just went in, before
   *  the page has them. */
  onReject: (typed?: string) => void
  onCancel: () => void
  control?: React.Ref<RejectReasonControl>
}) {
  const phone = usePhone()
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const from = useContext(DictateContext)
  // Closed while it listens, or while the Mac was still writing the words:
  // they go nowhere. ⌘D while the panel is open is this box's, ahead of the
  // chat's, unless the cursor is in another text box.
  const { micRef, ...d } = useBoxDictation({
    from,
    boxRef: inputRef,
    text: value,
    write: onChange,
    takesKey: 'open',
  })

  /** Enter or Confirm reject: while it listens, the words go in first. */
  const reject = () => {
    if (busy) return
    d.withWords((text, dictated) => onReject(dictated ? text : undefined))
  }
  useImperativeHandle(control, () => ({ reject }))

  const placeholder = dictationPlaceholder(d, 'Other reason…') ?? ''

  return (
    <>
      <span
        className={`${styles.otherBox}${d.canDictate ? ` ${styles.otherBoxMic}` : ''}`}
        // The hidden copy that sizes the box.
        data-value={value || placeholder}
      >
        {/* Focused as the panel opens, so a reason can be typed straight
            away (Bryce, 24 Sept 2026). While it is still empty the number
            keys keep picking a chip, and Esc cancels the reject as it does
            outside the box. Not on a phone, where the keyboard would cover
            the reasons to pick from. */}
        <textarea
          ref={inputRef}
          autoFocus={!phone}
          rows={1}
          className={`${styles.input} ${styles.other}`}
          placeholder={placeholder}
          value={value}
          // The words show here as he speaks; typing would land in the
          // middle of them.
          readOnly={d.state !== 'off'}
          onChange={e =>
            onChange(e.target.value.replace(/\s*[\r\n]+\s*/g, ' '))
          }
          onKeyDown={e => {
            // Enter never starts a new line here, whatever is held with it.
            if (e.key === 'Enter') e.preventDefault()
            if (e.key === 'Enter' && d.state !== 'off') {
              e.preventDefault()
              reject()
              return
            }
            if (e.key === 'Escape' && d.listening) {
              // Esc while it listens throws the recording away; the panel
              // stays open.
              e.preventDefault()
              e.stopPropagation()
              d.cancel()
              return
            }
            if (e.metaKey || e.ctrlKey || e.altKey) return
            const chip = value ? undefined : chips[Number(e.key) - 1]
            if (/^[1-9]$/.test(e.key) && chip && !busy) {
              e.preventDefault()
              onPick(chip)
            } else if (e.key === 'Enter' && !busy) {
              e.preventDefault()
              reject()
            } else if (e.key === 'Escape' && !busy) {
              e.stopPropagation()
              onCancel()
            }
          }}
        />
        <DictationMic
          d={d}
          micRef={micRef}
          label="Dictate a reason"
          disabled={busy}
        />
      </span>
      <DictationNote
        d={d}
        done={
          <>
            <kbd>Enter</kbd> rejects
          </>
        }
        className={styles.otherNote}
      />
    </>
  )
}
