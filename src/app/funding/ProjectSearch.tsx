'use client'

import { useEffect, useRef, useState } from 'react'
import Button from '@/components/Button'
import TextField from '@/components/TextField'
import TrackedLink from '@/components/TrackedLink'
import { trackProjectSearch } from '@/lib/analytics'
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
   with similar grants each has made. The description goes to Claude through
   /api/project-match and isn't kept. */
export default function ProjectSearch({ onMatches }: ProjectSearchProps) {
  const [project, setProject] = useState('')
  const [state, setState] = useState<State>('idle')
  const request = useRef<AbortController | null>(null)
  const opened = useRef(false)
  const box = useRef<HTMLTextAreaElement>(null)

  useEffect(() => () => request.current?.abort(), [])

  const search = async () => {
    if (!project.trim() || state === 'searching') return
    const controller = new AbortController()
    request.current = controller
    setState('searching')
    try {
      const response = await fetch('/api/project-match', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ project }),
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
      trackProjectSearch('searched', matches.length)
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

  const clear = () => {
    request.current?.abort()
    setProject('')
    setState('idle')
    onMatches(null)
    // Clearing with the keyboard would otherwise leave the cursor nowhere. Not
    // on a touch screen, where it would bring the keyboard back up.
    if (window.matchMedia('(pointer: fine)').matches) box.current?.focus()
  }

  return (
    <form
      className="width-9-col padding-bottom-24px"
      onSubmit={e => {
        e.preventDefault()
        void search()
      }}
    >
      <TextField
        as="textarea"
        inputRef={box}
        label="Describe your project to find funders that fit"
        placeholder="e.g. AI risk workshops in Kenya, $40k"
        maxLength={PROJECT_LIMIT}
        value={project}
        onChange={e => {
          // Emptying the box by hand is the same as pressing its ×.
          if (e.target.value) setProject(e.target.value)
          else clear()
        }}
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
        error={ERRORS[state]}
        helper={
          state === 'searching' ? (
            'Finding the funders that fit. This takes a few seconds.'
          ) : state === 'none' ? (
            'No funders found for this. Try saying what you’d do, where, and how much you need.'
          ) : state !== 'found' ? (
            'Read by Claude, an AI model, and not saved by this site.'
          ) : (
            <>
              Similar grants come from{' '}
              <TrackedLink
                className="link"
                href="https://aisafety.fund"
                target="_blank"
                rel="noopener noreferrer"
                trackingPage="Funding"
                trackingName="AISafety.fund"
                trackingSource="project-search"
              >
                AISafety.fund
              </TrackedLink>
              .
            </>
          )
        }
        clear={{ label: 'Clear', onClick: clear }}
        actions={
          <Button
            type="submit"
            variant="teal-alt"
            size="fill"
            icon="/images/icons/arrow-right-large.svg"
            iconPosition="only"
            aria-label="Find funders"
            loading={state === 'searching'}
            disabled={!project.trim()}
          />
        }
      />
      {/* The list changes further down the page, so say so out loud. */}
      <p className="visually-hidden" role="status">
        {state === 'found' && 'The list now shows the funders that fit.'}
        {state === 'none' && 'No funders found.'}
      </p>
    </form>
  )
}
