'use client'

import { useEffect, useRef, useState, type DragEvent } from 'react'
import AttachmentChip from '@/components/AttachmentChip'
import Button from '@/components/Button'
import TextField from '@/components/TextField'
import { trackProjectSearch } from '@/lib/analytics'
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
import {
  PROJECT_LIMIT,
  type ProjectMatch,
  type ProjectMatchResponse,
} from '@/lib/project-match'

interface ProjectSearchProps {
  /** The funders that fit, best first; null when the search is cleared. */
  onMatches: (matches: ProjectMatch[] | null) => void
}

type State = 'idle' | 'searching' | 'found' | 'none' | 'failed' | 'limit'

const ERRORS: Partial<Record<State, string>> = {
  failed: 'The search didn’t work. Try again in a moment.',
  limit: 'That’s the most searches for one day. Try again tomorrow.',
}

/* "Describe your project": puts the funders that fit what someone types first,
   with similar grants each has made. They can also drop or attach a document,
   such as a proposal; the browser reads its text and the file stays with them.
   What they give goes to Claude through /api/project-match and isn't kept. */
export default function ProjectSearch({ onMatches }: ProjectSearchProps) {
  const [project, setProject] = useState('')
  const [document, setDocument] = useState<Attachment>()
  const [reading, setReading] = useState(false)
  const [fileError, setFileError] = useState('')
  const [dropping, setDropping] = useState(false)
  const [state, setState] = useState<State>('idle')
  const request = useRef<AbortController | null>(null)
  const opened = useRef(false)
  const box = useRef<HTMLTextAreaElement>(null)
  const picker = useRef<HTMLInputElement>(null)
  // Entering and leaving fire for everything inside the form too, so only a
  // count tells when a file has really left it.
  const dragDepth = useRef(0)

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
        onMatches(null)
        setState('limit')
        trackProjectSearch('limit')
        return
      }
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const { matches } = (await response.json()) as ProjectMatchResponse
      onMatches(matches.length > 0 ? matches : null)
      setState(matches.length > 0 ? 'found' : 'none')
      trackProjectSearch('searched', {
        results: matches.length,
        label: document && 'document',
      })
    } catch (err) {
      // Cleared or left while it was on its way.
      if (controller.signal.aborted) return
      console.error('[project-search]', err)
      // What an earlier search found isn't for this description.
      onMatches(null)
      setState('failed')
      trackProjectSearch('error')
    }
  }

  /** What's typed and attached now. With nothing left of either, the full list
   *  comes back. */
  const change = (text: string, attached: Attachment | undefined) => {
    setProject(text)
    setDocument(attached)
    setFileError('')
    if (text || attached) return
    request.current?.abort()
    setState('idle')
    onMatches(null)
  }

  const attach = async (files: File[]) => {
    if (reading || files.length === 0) return
    if (files.length > 1) {
      setFileError('Only one document can be added.')
      trackProjectSearch('file-error', { label: 'too-many' })
      return
    }
    setReading(true)
    setFileError('')
    try {
      setDocument(await extractDocument(files[0]))
      // An earlier search that found nothing wasn't about this document.
      setState(s => (s === 'found' || s === 'searching' ? s : 'idle'))
      trackProjectSearch('attached', {
        label: documentKind(files[0].name, files[0].type) ?? undefined,
      })
    } catch (err) {
      const code = err instanceof DocumentError ? err.code : 'unreadable'
      if (!(err instanceof DocumentError)) {
        console.warn('[project-search] could not read a file', err)
      }
      setFileError(documentErrorMessage(code))
      trackProjectSearch('file-error', { label: code })
    } finally {
      setReading(false)
    }
  }

  /** Runs only when it's a file being dragged, not text or a link. */
  const onFileDrag =
    (handle: (e: DragEvent) => void) => (e: DragEvent<HTMLFormElement>) => {
      if (!e.dataTransfer.types.includes('Files')) return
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
        placeholder="e.g. interpretability project, $40k"
        maxLength={PROJECT_LIMIT}
        value={project}
        onChange={e => change(e.target.value, document)}
        onFocus={() => {
          if (opened.current) return
          opened.current = true
          trackProjectSearch('open')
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
        helper={
          dropping
            ? 'Drop a PDF, a Word document, or a text file.'
            : state === 'searching'
              ? 'Finding the funders that fit. This takes a few seconds.'
              : state === 'none'
                ? 'No funders found for this. Try saying what you’d do, where, and how much you need.'
                : document?.truncated
                  ? 'That document is long, so only its first part is read.'
                  : 'Read by Claude, an AI model, and not saved by this site.'
        }
        clear={{
          label: 'Clear',
          onClick: () => {
            change('', document)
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
              onClick={() => picker.current?.click()}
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
        {state === 'none' && 'No funders found.'}
      </p>
    </form>
  )
}
