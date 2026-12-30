'use client'

import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react'
import AttachmentChip from '@/components/AttachmentChip'
import Button from '@/components/Button'
import TextField from '@/components/TextField'
import {
  ACCEPTED_FILE_TYPES,
  type Attachment,
} from '@/lib/assistant/attachments'
import {
  dictationShortcutLabel,
  isDictationShortcut,
} from '@/lib/assistant/dictation'
import { useDictation } from './useDictation'
import styles from './Assistant.module.css'

interface Props {
  value: string
  onChange: (v: string) => void
  onSubmit: () => void
  disabled?: boolean
  placeholder?: string
  isStreaming?: boolean
  onStop?: () => void
  /** Documents that will go with the next message. */
  attachments?: Attachment[]
  /** True while a picked file is being read. */
  readingFile?: boolean
  /** Why the last file couldn't be attached; shown under the message box. */
  attachError?: string | null
  /** The visitor picked files to attach. */
  onAttachFiles?: (files: File[]) => void
  onRemoveAttachment?: (index: number) => void
  /** False while the chat is out of sight (its panel is closed), which stops
   *  any dictation: the microphone is never left on behind a closed panel. */
  visible?: boolean
  /** Words from the microphone went into the box. */
  onDictatedText?: () => void
  /** Dictation started (`detail` 'button' or 'shortcut'), or stopped with
   *  an error (`detail` the browser's error code). For analytics. */
  onDictationEvent?: (outcome: 'start' | 'error', detail?: string) => void
}

const Composer = forwardRef<HTMLTextAreaElement, Props>(function Composer(
  {
    value,
    onChange,
    onSubmit,
    disabled,
    placeholder,
    isStreaming,
    onStop,
    attachments = [],
    readingFile = false,
    attachError = null,
    onAttachFiles,
    onRemoveAttachment,
    visible = true,
    onDictatedText,
    onDictationEvent,
  },
  forwardedRef
) {
  const ref = useRef<HTMLTextAreaElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const dictation = useDictation({
    onText: text => {
      onChange(text)
      onDictatedText?.()
    },
    onEvent: onDictationEvent,
  })
  const { cancel: cancelDictation } = dictation

  useImperativeHandle(
    forwardedRef,
    () => ref.current as HTMLTextAreaElement,
    []
  )

  useEffect(() => {
    if (!visible) cancelDictation()
  }, [visible, cancelDictation])

  // ⌘D (Ctrl+D off a Mac) starts and stops dictation while the chat is
  // open, wherever the focus is on the page. It replaces the browser's own
  // ⌘D (bookmark this page) only then: with the chat closed, ⌘D bookmarks as
  // usual. Read through refs so the listener is added once.
  const mac =
    typeof navigator !== 'undefined' &&
    /Mac|iPhone|iPad/.test(navigator.platform)
  const valueRef = useRef(value)
  const dictationRef = useRef(dictation)
  useEffect(() => {
    valueRef.current = value
    dictationRef.current = dictation
  })
  const shortcutOn = visible && dictation.supported
  useEffect(() => {
    if (!shortcutOn) return
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || !isDictationShortcut(e, mac)) return
      e.preventDefault()
      // Once per press: holding the keys down doesn't flick it on and off.
      if (e.repeat) return
      const d = dictationRef.current
      if (d.listening) {
        d.stop()
        return
      }
      // The words go into the box, so put the cursor there too: Enter then
      // sends them.
      ref.current?.focus()
      d.start(valueRef.current, 'shortcut')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [shortcutOn, mac])

  // A message can be words, documents, or both, but not while a file is
  // still being read.
  const canSend =
    !disabled &&
    !readingFile &&
    (value.trim().length > 0 || attachments.length > 0)

  // Sending ends dictation at once, so words still on their way from the
  // speech service can't land in the box after it has been emptied.
  const submit = () => {
    cancelDictation()
    onSubmit()
  }

  const handleKey = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      if (canSend && !isStreaming) submit()
    }
  }

  const handleFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? [])
    // Emptied so picking the same file again (after removing it) still
    // counts as a change.
    e.target.value = ''
    if (files.length > 0) onAttachFiles?.(files)
  }

  const notice = attachError ?? dictation.error
  const truncated = attachments.some(a => a.truncated)

  return (
    <div className={styles.composer}>
      {attachments.length > 0 && (
        <div className="flex flex-col gap-4px padding-bottom-8px">
          <ul role="list" className="flex flex-wrap gap-4px">
            {attachments.map((a, i) => (
              <AttachmentChip
                key={`${a.name}-${i}`}
                name={a.name}
                onRemove={() => onRemoveAttachment?.(i)}
              />
            ))}
          </ul>
          {truncated && (
            <p className="paragraph-xs color-teal-grey-300">
              That document is long, so only its first part will be read.
            </p>
          )}
        </div>
      )}
      <TextField
        as="textarea"
        variant="teal-alt"
        inputRef={ref}
        value={value}
        onChange={e => {
          // Typing takes over from dictation: what is typed stays as typed.
          cancelDictation()
          onChange(e.target.value)
        }}
        onKeyDown={handleKey}
        placeholder={
          dictation.listening
            ? 'Listening'
            : (placeholder ?? 'Ask in any language…')
        }
        maxLength={4000}
        aria-label="Message"
        actions={
          <>
            {onAttachFiles && (
              <>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept={ACCEPTED_FILE_TYPES}
                  multiple
                  hidden
                  onChange={handleFiles}
                />
                <Button
                  variant="clear"
                  size="xs"
                  icon="/images/icons/paperclip.svg"
                  iconPosition="only"
                  // Spins while a file is read; pressing it then does
                  // nothing.
                  loading={readingFile}
                  onClick={() => {
                    if (!readingFile) fileInputRef.current?.click()
                  }}
                  aria-label="Attach a document"
                  tooltipPosition="above"
                />
              </>
            )}
            {dictation.supported && (
              <Button
                variant={dictation.listening ? 'teal' : 'clear'}
                size="xs"
                icon="/images/icons/microphone.svg"
                iconPosition="only"
                onClick={() =>
                  dictation.listening
                    ? dictation.stop()
                    : dictation.start(value, 'button')
                }
                aria-label={dictation.listening ? 'Stop dictating' : 'Dictate'}
                aria-pressed={dictation.listening}
                aria-keyshortcuts={mac ? 'Meta+D' : 'Control+D'}
                tooltip={`${dictation.listening ? 'Stop dictating' : 'Dictate'} (${dictationShortcutLabel(mac)})`}
                tooltipPosition="above"
              />
            )}
            {isStreaming ? (
              <Button
                variant="teal"
                size="fill"
                icon="/images/icons/stop-large.svg"
                iconPosition="only"
                onClick={onStop}
                aria-label="Stop"
                tooltipPosition="above"
              />
            ) : (
              <Button
                size="fill"
                icon="/images/icons/arrow-up-large.svg"
                iconPosition="only"
                disabled={!canSend}
                onClick={submit}
                aria-label="Send"
                tooltipPosition="above"
              />
            )}
          </>
        }
      />
      {notice && (
        <p className="paragraph-xs color-red-300 padding-top-8px" role="alert">
          {notice}
        </p>
      )}
    </div>
  )
})

export default Composer
