'use client'

import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type DragEvent,
} from 'react'
import AttachmentChip from '@/components/AttachmentChip'
import Button from '@/components/Button'
import TextField from '@/components/TextField'
import { trackProjectFilter } from '@/lib/analytics'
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
import { PROJECT_LIMIT, type ProjectMatchResponse } from '@/lib/project-match'
import { hasFile, useRefuseStrayFiles } from '@/lib/use-refuse-stray-files'

const PHONE_QUERY = '(max-width: 991px)'

function onPhoneChange(update: () => void) {
  const query = window.matchMedia(PHONE_QUERY)
  query.addEventListener('change', update)
  return () => query.removeEventListener('change', update)
}

interface ProjectFilterProps {
  /** The ids of the funders to leave in the list, best fit first; null when
   *  the filter is off. */
  onChange: (funderIds: string[] | null) => void
}

type State = 'idle' | 'searching' | 'found' | 'none' | 'failed' | 'limit'

const ERRORS: Partial<Record<State, string>> = {
  failed: 'The search didn’t work. Try again in a moment.',
  limit: 'That’s the most searches for one day. Try again tomorrow.',
}

/* "Describe your project": a filter that takes words. It narrows the list to
   the funders that might fund what someone types, a document they drop or
   attach (such as a proposal), or both, and emptying it brings the rest back.
   The browser reads the document's text and the file stays with them. What
   they give goes to Claude through /api/project-match and isn't kept. */
export default function ProjectFilter({ onChange }: ProjectFilterProps) {
  const [project, setProject] = useState('')
  const [document, setDocument] = useState<Attachment>()
  const [reading, setReading] = useState(false)
  const [fileError, setFileError] = useState('')
  const [dropping, setDropping] = useState(false)
  const [state, setState] = useState<State>('idle')
  const request = useRef<AbortController | null>(null)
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

  useEffect(() => () => request.current?.abort(), [])

  const canSearch = !reading && Boolean(project.trim() || document)

  const search = async () => {
    if (!canSearch || state === 'searching') return
    setFileError('')
    const controller = new AbortController()
    request.current = controller
    setState('searching')
    try {
      const response = await fetch('/api/project-match', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ project, document }),
        signal: controller.signal,
      })
      if (response.status === 429) {
        onChange(null)
        setState('limit')
        trackProjectFilter('limit')
        return
      }
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const { funderIds } = (await response.json()) as ProjectMatchResponse
      // With no fit the whole list stays, beside a line that says so.
      onChange(funderIds.length > 0 ? funderIds : null)
      setState(funderIds.length > 0 ? 'found' : 'none')
      trackProjectFilter('searched', {
        results: funderIds.length,
        label: document && 'document',
      })
    } catch (err) {
      // Cleared or left while it was on its way.
      if (controller.signal.aborted) return
      console.error('[project-filter]', err)
      // What an earlier search found isn't for this description.
      onChange(null)
      setState('failed')
      trackProjectFilter('error')
    }
  }

  /** Brings the full list back. */
  const turnOff = () => {
    request.current?.abort()
    setState('idle')
    onChange(null)
  }

  /** What's typed and attached now. With nothing left of either, the filter
   *  turns off. */
  const change = (text: string, attached: Attachment | undefined) => {
    setProject(text)
    setDocument(attached)
    setFileError('')
    if (!text && !attached) turnOff()
  }

  const attach = async (files: File[]) => {
    if (files.length === 0) return
    if (reading || files.length > 1) {
      setFileError('Only one document can be added.')
      trackProjectFilter('file-error', { label: 'too-many' })
      return
    }
    setReading(true)
    setFileError('')
    try {
      setDocument(await extractDocument(files[0]))
      // An earlier search that found nothing wasn't about this document.
      setState(s => (s === 'found' || s === 'searching' ? s : 'idle'))
      trackProjectFilter('attached', {
        label: documentKind(files[0].name, files[0].type) ?? undefined,
      })
    } catch (err) {
      const code = err instanceof DocumentError ? err.code : 'unreadable'
      if (!(err instanceof DocumentError)) {
        console.warn('[project-filter] could not read a file', err)
      }
      setFileError(documentErrorMessage(code))
      trackProjectFilter('file-error', { label: code })
    } finally {
      setReading(false)
    }
  }

  /** Runs only when it's a file being dragged, not text or a link. */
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
        void search()
      }}
    >
      <TextField
        as="textarea"
        dropping={dropping}
        inputRef={box}
        label="Describe your project to find funders that fit"
        // Examples of what the other filters can't ask, so no amount or country.
        placeholder={
          dropping
            ? 'Drop a PDF, a Word document, or a text file'
            : isPhone
              ? 'e.g. stipend to study interpretability'
              : 'e.g. six-month stipend to move from software engineering into interpretability research'
        }
        maxLength={PROJECT_LIMIT}
        value={project}
        onChange={e => change(e.target.value, document)}
        onFocus={() => {
          if (opened.current) return
          opened.current = true
          trackProjectFilter('open')
        }}
        onKeyDown={e => {
          // Enter searches, Shift+Enter starts a new line, as in the chatbot.
          // Not while an input method is still composing a word.
          if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing)
            return
          e.preventDefault()
          void search()
        }}
        error={fileError || ERRORS[state]}
        notice={
          state === 'none'
            ? 'No funders found for this. Try saying more about what you’d do.'
            : undefined
        }
        helper={
          state === 'searching'
            ? 'Finding the funders that fit. This takes a few seconds.'
            : document?.truncated
              ? 'That document is long, so only its first part is read.'
              : 'Read by Claude, an AI model, and not saved by this site.'
        }
        clear={{
          label: 'Clear',
          onClick: () => {
            // A document stays attached for the next search, but the list no
            // longer shows what the last one found.
            change('', document)
            turnOff()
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
              aria-label="Find funders"
              loading={state === 'searching'}
              disabled={!canSearch}
            />
          </>
        }
      />
      {document && (
        <ul role="list" className="flex padding-top-8px">
          <AttachmentChip
            name={document.name}
            onRemove={() => {
              change(project, undefined)
              focusBox()
            }}
          />
        </ul>
      )}
      {/* The list changes further down the page, so say so out loud. */}
      <p className="visually-hidden" role="status">
        {state === 'found' && 'The list now shows the funders that fit.'}
      </p>
    </form>
  )
}
