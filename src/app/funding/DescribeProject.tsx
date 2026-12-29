'use client'

import { useRef, useState, useSyncExternalStore, type DragEvent } from 'react'
import AttachmentChip from '@/components/AttachmentChip'
import Button from '@/components/Button'
import TextField from '@/components/TextField'
import { trackDescribeProject } from '@/lib/analytics'
import { QUESTION_LIMIT, askChatbot, chatbotQuestion } from '@/lib/ask-chatbot'
import {
  ACCEPTED_FILE_TYPES,
  documentKind,
  type Attachment,
} from '@/lib/assistant/attachments'
import {
  DocumentError,
  documentErrorMessage,
  extractDocument,
} from '@/lib/assistant/extract-document'
import { hasFile, useRefuseStrayFiles } from '@/lib/use-refuse-stray-files'

const PHONE_QUERY = '(max-width: 991px)'

function onPhoneChange(update: () => void) {
  const query = window.matchMedia(PHONE_QUERY)
  query.addEventListener('change', update)
  return () => query.removeEventListener('change', update)
}

/* "Describe your project": opens the chatbot with what someone types, a
   document they drop or attach (such as a proposal), or both. Like the
   chatbot's own message box, it empties once that is sent. */
export default function DescribeProject() {
  const [project, setProject] = useState('')
  const [document, setDocument] = useState<Attachment>()
  const [reading, setReading] = useState(false)
  const [fileError, setFileError] = useState('')
  const [dropping, setDropping] = useState(false)
  // The box is too narrow on a phone for the longer example.
  const isPhone = useSyncExternalStore(
    onPhoneChange,
    () => window.matchMedia(PHONE_QUERY).matches,
    () => false
  )
  const opened = useRef(false)
  const box = useRef<HTMLTextAreaElement>(null)
  const picker = useRef<HTMLInputElement>(null)
  // Entering and leaving fire for everything inside the form too, so only a
  // count tells when a file has really left it.
  const dragDepth = useRef(0)
  useRefuseStrayFiles()

  const canAsk = !reading && Boolean(project.trim() || document)

  const ask = () => {
    if (!canAsk) return
    setFileError('')
    askChatbot(chatbotQuestion(project, document))
    trackDescribeProject('asked', document && 'document')
    setProject('')
    setDocument(undefined)
  }

  const attach = async (files: File[]) => {
    if (files.length === 0) return
    if (reading || files.length > 1) {
      setFileError('Only one document can be added.')
      trackDescribeProject('file-error', 'too-many')
      return
    }
    setReading(true)
    setFileError('')
    try {
      setDocument(await extractDocument(files[0]))
      trackDescribeProject(
        'attached',
        documentKind(files[0].name, files[0].type) ?? undefined
      )
    } catch (err) {
      const code = err instanceof DocumentError ? err.code : 'unreadable'
      if (!(err instanceof DocumentError)) {
        console.warn('[describe-project] could not read a file', err)
      }
      setFileError(documentErrorMessage(code))
      trackDescribeProject('file-error', code)
    } finally {
      setReading(false)
    }
  }

  const onFileDrag =
    (handle: (e: DragEvent) => void) => (e: DragEvent<HTMLFormElement>) => {
      if (!hasFile(e)) return
      e.preventDefault()
      handle(e)
    }

  const focusBox = () => {
    // Clearing with the keyboard would otherwise leave the cursor nowhere. Not
    // on a touch screen, where it would bring the keyboard back up.
    if (window.matchMedia('(pointer: fine)').matches) box.current?.focus()
  }

  return (
    <form
      className="width-9-col padding-bottom-24px"
      onDragEnter={onFileDrag(() => {
        dragDepth.current++
        setDropping(true)
      })}
      onDragOver={onFileDrag(e => {
        e.dataTransfer.dropEffect = 'copy'
      })}
      onDragLeave={onFileDrag(() => {
        dragDepth.current--
        if (dragDepth.current === 0) setDropping(false)
      })}
      onDrop={onFileDrag(e => {
        dragDepth.current = 0
        setDropping(false)
        void attach(Array.from(e.dataTransfer.files))
      })}
      onSubmit={e => {
        e.preventDefault()
        ask()
      }}
    >
      <TextField
        as="textarea"
        dropping={dropping}
        inputRef={box}
        label="Describe your project to find funders that fit"
        // Examples of what the filters can't ask, so no amount or country.
        placeholder={
          dropping
            ? 'Drop a PDF, a Word document, or a text file'
            : isPhone
              ? 'e.g. stipend to study interpretability'
              : 'e.g. six-month stipend to move from software engineering into interpretability research'
        }
        maxLength={QUESTION_LIMIT}
        value={project}
        onChange={e => {
          setProject(e.target.value)
          setFileError('')
        }}
        onFocus={() => {
          if (opened.current) return
          opened.current = true
          trackDescribeProject('open')
        }}
        onKeyDown={e => {
          // Enter sends, Shift+Enter starts a new line, as in the chatbot.
          // Not while an input method is still composing a word.
          if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing)
            return
          e.preventDefault()
          ask()
        }}
        error={fileError}
        helper={
          document?.truncated &&
          'That document is long, so only its first part is read.'
        }
        clear={{
          label: 'Clear',
          onClick: () => {
            setProject('')
            setFileError('')
            focusBox()
          },
        }}
        actions={
          <>
            <input
              ref={picker}
              type="file"
              accept={ACCEPTED_FILE_TYPES}
              hidden
              onChange={e => {
                void attach(Array.from(e.target.files ?? []))
                // So picking the same file again still counts as a change.
                e.target.value = ''
              }}
            />
            <Button
              variant="clear"
              size="xs"
              icon="/images/icons/paperclip.svg"
              iconPosition="only"
              aria-label="Attach or drop a document"
              loading={reading}
              onClick={() => {
                if (!reading) picker.current?.click()
              }}
            />
            <Button
              type="submit"
              variant="teal-alt"
              size="fill"
              icon="/images/icons/arrow-right-large.svg"
              iconPosition="only"
              aria-label="Ask the chatbot"
              disabled={!canAsk}
            />
          </>
        }
      />
      {document && (
        <ul role="list" className="flex padding-top-8px">
          <AttachmentChip
            name={document.name}
            onRemove={() => {
              setDocument(undefined)
              setFileError('')
              focusBox()
            }}
          />
        </ul>
      )}
    </form>
  )
}
