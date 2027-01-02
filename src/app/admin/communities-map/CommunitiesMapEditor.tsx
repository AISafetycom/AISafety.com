'use client'

/*
  The communities map editor (Bryce, 2 January 2027: "Let's also create a tab
  in admin for editing the communities map"), the Field map editor's sibling:
  every community live from Airtable, each move of a pin saved as it is
  dropped, one save at a time, with undo and redo. The map (PinMap) and the
  side panel (CommunitiesPanel) only show and report.
*/

import { useEffect, useEffectEvent, useRef, useState } from 'react'
import {
  needsPlace,
  onSite,
  type EditorCommunity,
} from '@/lib/admin/communities-map-core'
import { samePlace, tidyPlace, type Place } from '@/lib/admin/queue-pin'
import adminStyles from '../admin.module.css'
import editor from '../map/map-editor.module.css'
import { useEditorHeight } from '../map/useEditorHeight'
import CommunitiesPanel, { type PanelTab } from './CommunitiesPanel'
import PinMap, { type PinMapControls } from './PinMap'

const API = '/api/admin/communities-map'
/** Read Airtable again when the tab comes back after this long. */
const REFRESH_AFTER_MS = 60_000
/** Once it says it is busy, Airtable refuses everything for about 30 s. */
const BUSY_WAIT_MS = 31_000
const BUSY_TRIES = 3
const UNDO_STEPS = 50

/** One pin from one place to another; null = not on the map. */
interface Step {
  id: string
  from: Place | null
  to: Place | null
}

/** A place on its way to Airtable. */
interface Save {
  id: string
  to: Place | null
  /** What it does to the history once it is in: a new step, or the step it
   *  takes back or does again. */
  as: 'move' | 'undo' | 'redo'
  step?: Step
  tries: number
}

interface Said {
  kind: 'saving' | 'saved' | 'stale' | 'failed'
  text: string
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e))
const clock = (at: string | number) =>
  new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLElement &&
  (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)

export default function CommunitiesMapEditor({
  canEdit,
  queue,
}: {
  /** False for a view-only grant: nothing drags, and the API refuses. */
  canEdit: boolean
  /** Whether this person has the Queue, where a listing's other fields are. */
  queue: boolean
}) {
  const [all, setAll] = useState<EditorCommunity[] | null>(null)
  const [readAt, setReadAt] = useState<string | null>(null)
  const [readFailed, setReadFailed] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [placingId, setPlacingId] = useState<string | null>(null)
  const [unseenToo, setUnseenToo] = useState(false)
  const [tab, setTab] = useState<PanelTab>('unplaced')
  const [said, setSaid] = useState<Said | null>(null)
  const [refused, setRefused] = useState<{ text: string; save: Save } | null>(
    null
  )
  const [saving, setSaving] = useState(false)
  const [undos, setUndos] = useState<Step[]>([])
  const [redos, setRedos] = useState<Step[]>([])
  const splitRef = useEditorHeight()
  const mapRef = useRef<PinMapControls>(null)

  /** Where Airtable last said each one is: what a save expects to find, and
   *  where a pin goes back to when one fails. */
  const stored = useRef(new Map<string, Place | null>())
  const waiting = useRef<Save[]>([])
  const sending = useRef<Save | null>(null)
  /** Undo or redo pressed during a save, for right after it. */
  const next = useRef<'undo' | 'redo' | null>(null)

  const show = (id: string, at: Place | null) =>
    setAll(list => list && list.map(c => (c.id === id ? { ...c, at } : c)))

  // ── Reading ──

  const read = async () => {
    setReadFailed(null)
    try {
      const res = await fetch(API, { cache: 'no-store' })
      const data = (await res.json().catch(() => ({}))) as {
        error?: string
        fetchedAt: string
        communities: EditorCommunity[]
      }
      if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`)
      const unsaved = new Set(waiting.current.map(s => s.id))
      if (sending.current) unsaved.add(sending.current.id)
      for (const c of data.communities) {
        if (!unsaved.has(c.id)) stored.current.set(c.id, c.at)
      }
      // A pin on its way to Airtable stays where it was dropped.
      setAll(before =>
        data.communities.map(c =>
          unsaved.has(c.id)
            ? { ...c, at: before?.find(b => b.id === c.id)?.at ?? c.at }
            : c
        )
      )
      setReadAt(data.fetchedAt)
    } catch (e) {
      setReadFailed(message(e))
    }
  }
  const readNow = useEffectEvent(read)
  const cameBack = useEffectEvent(() => {
    const old = readAt && Date.now() - Date.parse(readAt) > REFRESH_AFTER_MS
    if (old && !saving && !placingId) void read()
  })
  useEffect(() => {
    void readNow()
    const back = () => cameBack()
    window.addEventListener('focus', back)
    return () => window.removeEventListener('focus', back)
  }, [])

  // ── Saving, one at a time ──

  const send = async (save: Save) => {
    const { id, to, as, step } = save
    const name = all?.find(c => c.id === id)?.name ?? id
    const from = stored.current.get(id) ?? null
    // Moved again meanwhile: its pin is already where it should be.
    const movedOn = () => waiting.current.some(s => s.id === id)
    setSaid({ kind: 'saving', text: `Saving ${name}…` })
    try {
      const res = await fetch(API, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, at: to, expected: from }),
      })
      const data = (await res.json().catch(() => ({}))) as {
        error?: string
        at: Place | null
        current: Place | null
      }
      if (res.status === 409) {
        waiting.current = waiting.current.filter(s => s.id !== id)
        next.current = null
        stored.current.set(id, data.current)
        show(id, data.current)
        setSaid({
          kind: 'stale',
          text: `${name} was moved in Airtable meanwhile, and is shown there now. Drag it again to move it.`,
        })
        return
      }
      if (res.status === 429 && save.tries < BUSY_TRIES) {
        setSaid({
          kind: 'saving',
          text: `Airtable is busy. ${name} saves by itself in about 30 seconds…`,
        })
        await new Promise(r => setTimeout(r, BUSY_WAIT_MS))
        if (!movedOn())
          waiting.current.unshift({ ...save, tries: save.tries + 1 })
        return
      }
      if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`)
      stored.current.set(id, data.at)
      if (!movedOn()) show(id, data.at)
      const done = step ?? { id, from, to: data.at }
      const add = (list: Step[]) => [...list.slice(1 - UNDO_STEPS), done]
      if (as === 'undo') setRedos(add)
      else setUndos(add)
      setRefused(null)
      setSaid({ kind: 'saved', text: `Saved ${name} · ${clock(Date.now())}` })
    } catch (e) {
      next.current = null
      if (!movedOn()) show(id, from)
      if (step) (as === 'undo' ? setUndos : setRedos)(list => [...list, step])
      setRefused({ text: `${name} was not saved: ${message(e)}`, save })
      setSaid({ kind: 'failed', text: `Not saved: ${name}` })
    }
  }

  const put = async (save: Omit<Save, 'tries'>) => {
    if (!canEdit) return
    show(save.id, save.to)
    // The last of several moves of one pin is the one that counts.
    waiting.current = waiting.current.filter(s => s.id !== save.id)
    waiting.current.push({ ...save, tries: 1 })
    if (sending.current) return
    setSaving(true)
    while ((sending.current = waiting.current.shift() ?? null)) {
      await send(sending.current)
    }
    setSaving(false)
  }

  const move = (id: string, to: Place) => {
    setSelectedId(id)
    setTab('selected')
    if (samePlace(all?.find(c => c.id === id)?.at ?? null, to)) return
    setRedos([])
    void put({ id, to, as: 'move' })
  }

  const back = (as: 'undo' | 'redo') => {
    // A step is only in the history once Airtable has it.
    if (sending.current) {
      next.current = as
      return
    }
    const step = (as === 'undo' ? undos : redos).at(-1)
    if (!step) return
    ;(as === 'undo' ? setUndos : setRedos)(list => list.slice(0, -1))
    setSelectedId(step.id)
    void put({
      id: step.id,
      to: as === 'undo' ? step.from : step.to,
      as,
      step,
    })
  }
  const settled = useEffectEvent(() => {
    const as = next.current
    next.current = null
    if (as) back(as)
  })
  useEffect(() => {
    if (!saving) settled()
  }, [saving])

  // ── What is picked ──

  const select = (id: string | null) => {
    setSelectedId(id)
    if (id) setTab('selected')
  }
  /** From the panel: shown on the map too, where it has a place. */
  const pick = (id: string) => {
    select(id)
    const c = all?.find(x => x.id === id)
    if (!c?.at) return
    if (!onSite(c)) setUnseenToo(true)
    mapRef.current?.show(c.at, c.location)
  }
  const placeAt = async (c: EditorCommunity): Promise<string | null> => {
    try {
      const res = await fetch(`${API}?place=${encodeURIComponent(c.location)}`)
      const data = (await res.json().catch(() => ({}))) as {
        error?: string
        at?: Place | null
      }
      if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`)
      if (!data.at) return `${c.location} was not found`
      const at = tidyPlace(data.at)
      move(c.id, at)
      mapRef.current?.show(at, c.location)
      return null
    } catch (e) {
      return `${c.location} could not be looked up (${message(e)})`
    }
  }

  const keyed = useEffectEvent((e: KeyboardEvent) => {
    const key = e.key.toLowerCase()
    if ((e.metaKey || e.ctrlKey) && (key === 'z' || key === 'y')) {
      // From the search box too, or the first press after a search does nothing.
      if (!canEdit) return
      e.preventDefault()
      back(key === 'y' || e.shiftKey ? 'redo' : 'undo')
    } else if (e.key === 'Escape' && !isTyping(e.target)) {
      if (placingId) setPlacingId(null)
      else setSelectedId(null)
    }
  })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => keyed(e)
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  // ── The page ──

  const list = all ?? []
  const selected = list.find(c => c.id === selectedId) ?? null
  const placing = list.find(c => c.id === placingId) ?? null
  const shown = list.filter(c => unseenToo || onSite(c) || c.id === selectedId)
  const count = (n: number, one: string, more: string) =>
    `${n} ${n === 1 ? one : more}`

  return (
    <div className={editor.page}>
      <div className={`${adminStyles.pageHeading} ${editor.heading}`}>
        <h1 className={adminStyles.pageTitle}>Communities map editor</h1>
        <span className={adminStyles.pageMeta}>
          {canEdit
            ? 'Drag a pin to move it · click to select · only Latitude and Longitude are written'
            : 'Click a pin to see its details'}
        </span>
      </div>

      {canEdit ? (
        <div className={`${adminStyles.notice} ${editor.liveWarning}`}>
          <strong>This edits the live site.</strong> Every move is saved to
          Airtable straight away and appears on the public /communities map
          within a few minutes. Use with caution.
        </div>
      ) : (
        <div className={adminStyles.notice}>
          View only: moving pins stays with people who can edit the Communities
          map editor.
        </div>
      )}

      <div className={`${adminStyles.editorToolbar} ${editor.toolbar}`}>
        <span className={adminStyles.editorStatus}>
          {all && readAt
            ? `Live from Airtable · loaded ${clock(readAt)} · ${count(
                all.filter(onSite).length,
                'pin',
                'pins'
              )} on the site · ${all.filter(needsPlace).length} unplaced`
            : 'Loading…'}
        </span>
        <label className={editor.toggle}>
          <input
            type="checkbox"
            checked={unseenToo}
            onChange={e => setUnseenToo(e.target.checked)}
          />
          Show incoming suggestions and inactive communities
        </label>
        <span
          role="status"
          className={`${adminStyles.editorStatus} ${
            said?.kind === 'saving' ? adminStyles.editorStatusSaving : ''
          } ${said?.kind === 'failed' ? adminStyles.convError : ''} ${
            said?.kind === 'stale' ? editor.statusStale : ''
          }`}
        >
          {said?.text}
        </span>
        <span className={editor.toolbarActions}>
          <button
            type="button"
            className={adminStyles.editorButton}
            onClick={() => void read()}
            disabled={saving}
          >
            Refresh
          </button>
          {canEdit && (
            <>
              <button
                type="button"
                className={adminStyles.editorButton}
                onClick={() => back('undo')}
                disabled={undos.length === 0 || saving}
                title="Cmd/Ctrl+Z"
              >
                Undo{undos.length ? ` (${undos.length})` : ''}
              </button>
              <button
                type="button"
                className={adminStyles.editorButton}
                onClick={() => back('redo')}
                disabled={redos.length === 0 || saving}
                title="Cmd/Ctrl+Shift+Z"
              >
                Redo{redos.length ? ` (${redos.length})` : ''}
              </button>
            </>
          )}
        </span>
      </div>

      <div className={editor.split} ref={splitRef}>
        <div className={editor.canvasWrap}>
          <div className={editor.overlays}>
            {placing && (
              <div className={`${adminStyles.notice} ${editor.placeNotice}`}>
                Click on the map to place <strong>{placing.name}</strong>. Press
                Esc to cancel.
              </div>
            )}
            {refused && (
              <div className={`${adminStyles.notice} ${editor.errorBanner}`}>
                <span>{refused.text}</span>
                <span className={editor.errorActions}>
                  <button
                    type="button"
                    className={adminStyles.editorButtonPrimary}
                    onClick={() => {
                      const { id, to } = refused.save
                      setRefused(null)
                      void put({ id, to, as: 'move' })
                    }}
                  >
                    Retry
                  </button>
                  <button
                    type="button"
                    className={adminStyles.editorButton}
                    onClick={() => setRefused(null)}
                  >
                    Dismiss
                  </button>
                </span>
              </div>
            )}
            {readFailed && (
              <div className={`${adminStyles.notice} ${editor.errorBanner}`}>
                <span>The communities could not be read: {readFailed}</span>
                <button
                  type="button"
                  className={adminStyles.editorButtonPrimary}
                  onClick={() => void read()}
                >
                  Retry
                </button>
              </div>
            )}
          </div>
          <PinMap
            ref={mapRef}
            communities={shown}
            selectedId={selectedId}
            placing={placing !== null}
            canEdit={canEdit}
            onSelect={select}
            onMove={move}
            onPlace={to => {
              if (placing) move(placing.id, to)
              setPlacingId(null)
            }}
          />
        </div>
        <CommunitiesPanel
          communities={list}
          selected={selected}
          placingId={placingId}
          tab={tab}
          canEdit={canEdit}
          queue={queue}
          onTab={setTab}
          onPick={pick}
          onPlace={id => {
            setPlacingId(now => (now === id ? null : id))
            setSelectedId(id)
          }}
          onPlaceAt={placeAt}
        />
      </div>
    </div>
  )
}
