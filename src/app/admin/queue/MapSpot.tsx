'use client'

/*
  The map strip on a /map addition: a small copy of the map editor under the
  listing, showing where the new pin would go.

  It opens on a suggested spot among the listings of the same category,
  beside the ones Claude finds it most like (src/lib/admin/map-spot.ts,
  map-alike.ts, /api/admin/queue/alike). The pin drags; a listing with no spot is
  placed with a click. The new listing's place is never written from here:
  a suggested spot goes out with Publish, and a dragged one becomes two
  edits (x and y) on the card like any other, written when Publish is
  pressed.

  The other listings drag too, for someone who may also edit the map (the
  mapEditor area): to make room, say. Those moves are the map editor's own,
  saved to Airtable as each pin is dropped, through /api/admin/map (x and y
  only, refused if the listing moved since the map was read), with an Undo.
  Listings another open addition has placed in its own edits stay put: their
  place belongs to that item.

  The canvas is the map editor's own (MapEditorCanvas). Nothing here touches
  the public /map's code; a moved listing reaches it like any edit in the
  map editor.

  The strip stays open from one /map addition to the next rather than being
  built again for each: drawing every pin anew held Tab up for about a
  second on a slower computer (Rob, 30 November 2026). So what belongs to
  one item (the moves and their Undo, the note, the opening view, its
  suggestion) starts again whenever `record` changes.

  A change to a listing already on the map shows the same strip (`change`),
  when it affects where the logo belongs or how big it is, or when asked for
  under "Edit another field" (Rob, 17 Dec 2026). It opens where the logo is,
  and nothing is suggested until someone presses the button for it, which
  shows when the listing's area changes or it has no place: the spot then
  becomes an edit like a dragged one.

  So does a listing with nothing waiting on it (`onSave`): one the search
  found (Bryce, 27 Dec 2026: "make it so that I can edit its location in this
  view on the map"), or one opened after its decision. Its own logo then
  saves as it is dropped, as every other field there does, through the
  page's own save, with the same Undo as the other listings'.
*/

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import MapEditorCanvas, {
  type CanvasControls,
} from '@/app/admin/map/MapEditorCanvas'
import { isExpiredAttachment } from '@/lib/admin/attachment-url'
import type { EditorRecord } from '@/lib/admin/map-editor-core'
import {
  AREA_LABELS,
  BACKGROUND_IMAGE_URL,
  GRID_BOUNDS,
  MAP_HEIGHT,
  MAP_WIDTH,
} from '@/lib/admin/map-geometry'
import {
  suggestSpot,
  type Ground,
  type Spot,
  type SpotPin,
} from '@/lib/admin/map-spot'
import { areaOf, tidySpot } from '@/lib/admin/queue-spot'
import { listed } from '@/lib/admin/queue-fable'
import styles from './queue.module.css'
import own from './MapSpot.module.css'

const API = '/api/admin/queue?map=1'
/** The map editor's own write: one listing's x and y. */
const MOVE_API = '/api/admin/map'

/** True when the person signed in may also edit the map (the mapEditor
 *  area's edit grant): then the strip's other pins drag and save. The API
 *  checks the grant again on every write. */
export const MoveOthersContext = createContext(false)

// ─── The map as it stands, read once and shared between items ──────────────

/** How long a read of the map is reused while stepping through items. */
const FRESH_MS = 2 * 60 * 1000

let mapRead: { at: number; records: Promise<EditorRecord[]> } | null = null
/** Map logos put on a listing from this page, by record: the map as read
 *  may hold the one before. */
const newLogos = new Map<string, string>()

/** A picture went onto a listing from this page: its map logo shows on the
 *  strip at once. */
export function noteMapLogo(record: string, field: string, urls: string[]) {
  if (field !== 'Logo (for map)') return
  if (urls[0]) newLogos.set(record, urls[0])
  else newLogos.delete(record)
}

/** Listings published from this page a little while ago, or moved on a
 *  strip, by record: where they went. A read of the map may predate them,
 *  so they are laid over it, and the next suggestion keeps clear of them. Kept for a while after the
 *  write lands too, since a strip already open still holds the older read;
 *  then dropped, so a later move in the map editor is not overruled. */
const justPlaced = new Map<string, Spot & { at: number }>()
const PLACED_MS = 10 * 60 * 1000

/** One read of the map. A read that fails is tried twice more, a moment
 *  apart: Airtable drops the odd request, and a strip that needs a click to
 *  come back would hold up every /map addition behind it. */
async function fetchMap(): Promise<EditorRecord[]> {
  let failure = ''
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0) await new Promise(r => setTimeout(r, 1500 * attempt))
    try {
      const res = await fetch(API, { cache: 'no-store' })
      const data = (await res.json().catch(() => ({}))) as {
        records?: EditorRecord[]
        error?: string
      }
      if (res.ok && data.records) return data.records
      failure = data.error ?? `HTTP ${res.status}`
      // Not signed in, or no access: asking again changes nothing.
      if (res.status === 401 || res.status === 403) break
    } catch (e) {
      failure = e instanceof Error ? e.message : String(e)
    }
  }
  throw new Error(failure)
}

function readMap(): Promise<EditorRecord[]> {
  for (const [record, placed] of justPlaced) {
    if (Date.now() - placed.at > PLACED_MS) justPlaced.delete(record)
  }
  if (mapRead && Date.now() - mapRead.at < FRESH_MS) return mapRead.records
  const records = fetchMap()
  const read = { at: Date.now(), records }
  mapRead = read
  // A failed read is not kept: the next item tries again.
  records.catch(() => {
    if (mapRead === read) mapRead = null
  })
  return records
}

/** A /map addition is on its way out with this spot: later suggestions on
 *  this page count it as taken. */
export function notePlaced(record: string, spot: Spot) {
  justPlaced.set(record, { ...spot, at: Date.now() })
}

/** A decision on a /map item has landed: the map is read again when next
 *  needed. With `record`, that listing did not go out after all (the
 *  publish failed, or was undone), and its place is free again. */
export function forgetMap(record?: string | null) {
  mapRead = null
  if (record) justPlaced.delete(record)
}

// ─── Moving another listing ────────────────────────────────────────────────

type MoveResult =
  | { kind: 'saved'; at: Spot }
  /** It had moved since the map was read: where it is now (null = off the
   *  map). Nothing was written. */
  | { kind: 'stale'; at: Spot | null }
  | { kind: 'failed'; error: string }

/** Saves are sent one at a time, in the order they were made, so an Undo
 *  pressed straight after a drop goes out after that drop's save. */
let moveChain: Promise<unknown> = Promise.resolve()

function saveMove(id: string, to: Spot, expected: Spot): Promise<MoveResult> {
  const run = async (): Promise<MoveResult> => {
    let res: Response
    try {
      res = await fetch(MOVE_API, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, x: to.x, y: to.y, expected }),
      })
    } catch (e) {
      return {
        kind: 'failed',
        error: e instanceof Error ? e.message : String(e),
      }
    }
    const data = (await res.json().catch(() => ({}))) as {
      record?: { x: number | null; y: number | null }
      current?: { x: number | null; y: number | null }
      error?: string
    }
    const spotOfPair = (p?: { x: number | null; y: number | null }) =>
      p && p.x !== null && p.y !== null ? { x: p.x, y: p.y } : null
    if (res.ok) {
      const at = spotOfPair(data.record)
      if (at) return { kind: 'saved', at }
      return { kind: 'failed', error: 'the answer had no x and y' }
    }
    if (res.status === 409)
      return { kind: 'stale', at: spotOfPair(data.current) }
    return { kind: 'failed', error: data.error ?? `HTTP ${res.status}` }
  }
  const result = moveChain.then(run, run)
  moveChain = result
  return result
}

/** One move made on this strip, for Undo. Only the strip's own listing can
 *  have come from nowhere (`from` null), or be put back there. */
interface Moved {
  id: string
  name: string
  from: Spot | null
  to: Spot | null
}

interface MoveNote {
  kind: 'saving' | 'saved' | 'error'
  text: string
  /** The listing it is about. */
  about: string
}

/** Puts the strip's own listing somewhere, as a drop does (null = off the
 *  map). */
export type PlaceOnMap = (to: Spot | null) => void

const sameSpot = (a: Spot | null, b: Spot | null) =>
  a?.x === b?.x && a?.y === b?.y

const fmt = (n: number) => n.toFixed(1)

/** The spot found when a change's was asked for (null = no room), and what
 *  it was found by. */
interface Sought {
  spot: Spot | null
  area: string
  near: string[]
  error: string | null
}

// ─── What the picture shows under a spot ───────────────────────────────────

/** The background image, drawn small and read back, so a suggestion can
 *  stay on the kind of ground an area's pins sit on. Null when the browser
 *  will not let the page read it; suggestions then go by the pins alone. */
let groundRead: Promise<Ground | null> | null = null

function readGround(): Promise<Ground | null> {
  return (groundRead ??= new Promise(resolve => {
    const img = new Image()
    img.onload = () => {
      try {
        const w = 1240
        const h = Math.round((w * MAP_HEIGHT) / MAP_WIDTH)
        const canvas = document.createElement('canvas')
        canvas.width = w
        canvas.height = h
        const ctx = canvas.getContext('2d', { willReadFrequently: true })
        if (!ctx) throw new Error('no 2d canvas')
        ctx.drawImage(img, 0, 0, w, h)
        const data = ctx.getImageData(0, 0, w, h).data
        const perUnit = w / GRID_BOUNDS.x[1]
        resolve((x, y) => {
          const px = Math.round(x * perUnit)
          const py = Math.round(y * perUnit)
          if (px < 0 || py < 0 || px >= w || py >= h) return null
          const i = (py * w + px) * 4
          // Open water is see-through; land is named by its colour, coarsely.
          if (data[i + 3] < 128) return 'sea'
          return `${data[i] >> 4}.${data[i + 1] >> 4}.${data[i + 2] >> 4}`
        })
      } catch (e) {
        console.warn(
          `[queue] The map picture could not be read (${e instanceof Error ? e.message : String(e)}); spots are suggested from the pins alone.`
        )
        resolve(null)
      }
    }
    img.onerror = () => {
      console.warn(
        '[queue] The map picture did not load; spots are suggested from the pins alone.'
      )
      resolve(null)
    }
    img.src = BACKGROUND_IMAGE_URL
  }))
}

// ─── The listings it is most like ──────────────────────────────────────────

const ALIKE_API = '/api/admin/queue/alike'
/** How long a suggestion waits for Claude before going without it. */
const ALIKE_WAIT_MS = 20 * 1000

/** Claude's answer: the ids of the listings it is most like (none when
 *  nothing is), or why there is no answer. */
type Alike = { ids: string[] } | { error: string }

/** Answers had on this page, by the question, so stepping back to an item
 *  asks again only when its text or its area's listings have changed. A
 *  failed answer is not kept. */
const alikeAnswers = new Map<string, Promise<Alike>>()

function askAlike(key: string, body: unknown): Promise<Alike> {
  const kept = alikeAnswers.get(key)
  if (kept) return kept
  const answer = (async (): Promise<Alike> => {
    try {
      const res = await fetch(ALIKE_API, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(ALIKE_WAIT_MS),
      })
      const data = (await res.json().catch(() => ({}))) as {
        like?: string[]
        error?: string
      }
      if (res.ok && Array.isArray(data.like)) return { ids: data.like }
      return { error: data.error ?? `HTTP ${res.status}` }
    } catch (e) {
      return {
        error:
          e instanceof Error && e.name === 'TimeoutError'
            ? 'no answer in time'
            : e instanceof Error
              ? e.message
              : String(e),
      }
    }
  })()
  alikeAnswers.set(key, answer)
  void answer.then(a => {
    if ('error' in a) {
      alikeAnswers.delete(key)
      console.warn(
        `[queue] Could not ask which listings this one is most like (${a.error}); the spot is suggested without them.`
      )
    }
  })
  return answer
}

// ─── The strip ─────────────────────────────────────────────────────────────

/** Added to the hint when the other listings drag too. */
const OTHERS_HINT = ' · other listings save as you drop them'

/** How close the strip opens on the spot. */
const OPEN_ZOOM = 3

/** On a change's strip: its own logo waits for Apply, unlike the others. */
const CHANGE_HINT = ' · drag its logo to move it when the change is applied'

/** What a change's strip needs beyond an addition's. */
export interface ChangeSpot {
  /** The area the listing is in now; the strip works out the one after. */
  fromArea: string | null
  /** The place shown is the change's own proposal. */
  proposed: boolean
  /** The map logo the change puts in, when it does. */
  newLogo: string | null
  /** Puts the strip away: only where it was asked for. */
  onHide: (() => void) | null
}

/** "Suggested spot in Funding Forest, near A and B, the listings most like
 *  it", with why when Claude could not be asked. */
function SuggestedWords({
  area,
  near,
  error,
}: {
  area: string | null
  near: string[]
  error: string | null
}) {
  return (
    <>
      Suggested spot{area ? ` in ${area}` : ''}
      {near.length > 0 &&
        `, near ${listed(near)}, the listing${near.length > 1 ? 's' : ''} most like it`}
      {error !== null && (
        <span className={own.error}>
          {' '}
          (placed without looking for similar listings, as Claude could not be
          asked, {error.replace(/\.$/, '')})
        </span>
      )}
    </>
  )
}

export default function MapSpot({
  item,
  record,
  title,
  label,
  description,
  category,
  status,
  scale,
  logo,
  spot,
  stored,
  edited,
  claimed,
  canEdit,
  change = null,
  onSave = null,
  placeRef,
  focusTick = 0,
  onSuggest,
  onMove,
  onReset,
  onMovedOther,
}: {
  /** The Queue item the strip is for (its listing's record, where there is
   *  none). Two items can be about one listing: each has its own Undo. */
  item: string
  /** The Map record being added, or changed. */
  record: string
  /** Its Long name, and what /map prints under the logo (Short name). */
  title: string
  label: string
  description: string | null
  /** Its categories, comma-joined: the first decides the area. */
  category: string
  /** Its Status: one that isn't Active puts it in the Gone Graveyard. */
  status: string | null
  scale: string | null
  /** Its "Logo (for map)", when the page holds a link to it. */
  logo: string | null
  /** The place the record or the edits hold; null = none yet. */
  spot: Spot | null
  /** The place the listing itself holds in Airtable, as last read: `spot`
   *  without what is typed or still being saved. Undefined until it has
   *  been read. */
  stored: Spot | null | undefined
  /** That place is an edit made on this page. */
  edited: boolean
  /** Places other open additions hold in their own edits, by record. */
  claimed: Record<string, Spot>
  canEdit: boolean
  /** Set on a change to a listing already on the map; null = an addition. */
  change?: ChangeSpot | null
  /** Set on a listing with nothing waiting on it: writes its place at once
   *  (null = off the map). Resolves to why it was not saved, or null. The
   *  page shows the place while it is on its way, and says why it failed. */
  onSave?: ((spot: Spot | null) => Promise<string | null>) | null
  /** Filled with what puts the listing somewhere, for the page's own "Save
   *  again": sent from there it would not be among the moves to undo. */
  placeRef?: React.RefObject<PlaceOnMap | null>
  /** Bumped when Publish is pressed with no place, or when a change's strip
   *  is asked for: the strip shows itself. */
  focusTick?: number
  /** An addition's suggested spot, whenever it changes (null = none). */
  onSuggest?: (spot: Spot | null) => void
  /** Its place as an edit, where it waits for a decision. */
  onMove?: (spot: Spot) => void
  /** Drop the edited place, back to the suggested one (a change's: to
   *  where it is now, or where the change proposes). */
  onReset?: () => void
  /** Another listing was moved here: what the page holds of it is old. */
  onMovedOther?: (record: string) => void
}) {
  const [map, setMap] = useState<EditorRecord[] | null>(null)
  const [ground, setGround] = useState<Ground | null | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const controlsRef = useRef<CanvasControls>({
    zoomIn: () => {},
    zoomOut: () => {},
    reset: () => {},
    focusOn: () => {},
  })
  const sectionRef = useRef<HTMLElement>(null)
  const moveOthers = useContext(MoveOthersContext) && canEdit
  /** Other listings moved on this strip, where they now show (null = no
   *  longer on the map). Laid over the read until the strip closes. */
  const [moved, setMoved] = useState<Record<string, Spot | null>>({})
  const [history, setHistory] = useState<Moved[]>([])
  const [note, setNote] = useState<MoveNote | null>(null)
  /** A change's suggestion, once asked for: on its way, then what came. */
  const [seeking, setSeeking] = useState(false)
  const [sought, setSought] = useState<Sought | null>(null)

  // Another item now (or the same one, decided since: a drop on it now
  // saves): its own moves, note and Undo, and a map that could not be read
  // is tried again (as a strip opened afresh would).
  const stage = `${item}/${onSave ? 'live' : 'edit'}`
  const [shownFor, setShownFor] = useState(stage)
  if (shownFor !== stage) {
    setShownFor(stage)
    setMoved({})
    setHistory([])
    setNote(null)
    setSeeking(false)
    setSought(null)
    if (error) {
      setError(null)
      setAttempt(n => n + 1)
    }
  }
  // The item on screen now: a save that lands after it has changed still
  // moves the pin, but its note and Undo belonged to the item before.
  const stageRef = useRef(stage)
  useEffect(() => {
    stageRef.current = stage
  })

  useEffect(() => {
    let alive = true
    readMap().then(
      records => {
        if (alive) setMap(records)
      },
      e => {
        if (alive) setError(e instanceof Error ? e.message : String(e))
      }
    )
    void readGround().then(g => {
      // Wrapped: handed a function, setState would call it.
      if (alive) setGround(() => g)
    })
    return () => {
      alive = false
    }
  }, [attempt])

  // Already a listing: it is where it is, and nothing is suggested unasked.
  const isListed = change !== null || onSave !== null
  const area = areaOf(category, status)
  const [alike, setAlike] = useState<{ key: string; answer: Alike } | null>(
    null
  )

  // Every other listing, each where it is: on the record, published from
  // this page a moment ago, or held in another open addition's edits.
  const others = useMemo(() => {
    if (!map) return null
    return map
      .filter(r => r.id !== record)
      .map(r => {
        const at = justPlaced.get(r.id) ?? claimed[r.id]
        return at ? { ...r, x: at.x, y: at.y } : r
      })
      .filter(r => r.x !== null && r.y !== null)
    // `stage`: moves made on the strip before are in justPlaced only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, record, claimed, stage])

  // The question for Claude: which of its area's listings this one is
  // most like. There is none when its area is empty (then there is no one
  // to sit by).
  const question = useMemo(() => {
    if (!others || !area) return null
    const among = others
      .filter(r => r.area === area)
      .map(r => ({
        id: r.id,
        name: r.tooltipTitle || r.title,
        description: r.description,
        category: r.category,
      }))
    if (!among.length) return null
    const listing = { name: title, description, category }
    const key = JSON.stringify([area, listing, among.map(a => a.id).sort()])
    return { key, body: { area, listing, among } }
  }, [others, area, title, description, category])
  // Asked unprompted only for an addition with no place of its own.
  const alikeAsk = spot || isListed ? null : question

  useEffect(() => {
    if (!alikeAsk) return
    let alive = true
    void askAlike(alikeAsk.key, alikeAsk.body).then(answer => {
      if (alive) setAlike({ key: alikeAsk.key, answer })
    })
    return () => {
      alive = false
    }
  }, [alikeAsk])

  /** Claude's answer to the question asked now: undefined while it is on
   *  its way, null when there was no question. */
  const alikeNow = !alikeAsk
    ? null
    : alike?.key === alikeAsk.key
      ? alike.answer
      : undefined
  const likeIds = alikeNow && 'ids' in alikeNow ? alikeNow.ids : undefined

  /** A free spot in the listing's area, beside the ones given. */
  const findSpot = useCallback(
    (like: string[] | undefined): Spot | null =>
      suggestSpot(
        (others ?? []).map(
          (r): SpotPin => ({
            id: r.id,
            x: r.x as number,
            y: r.y as number,
            scale: r.scale,
            label: r.labelName,
            area: r.area,
          })
        ),
        { scale, label, area, like },
        ground ?? undefined
      ),
    [others, ground, scale, label, area]
  )
  const namesOf = useCallback(
    (ids: string[] | undefined): string[] =>
      (ids ?? []).flatMap(id => {
        const r = others?.find(o => o.id === id)
        return r ? [r.labelName || r.title] : []
      }),
    [others]
  )

  // An addition's suggestion, worked out only while the listing has no place
  // of its own, and only once the picture has been read (or has failed to) and
  // Claude has named the listings it is most like (or could not), so the
  // pin does not jump when they arrive.
  const suggested = useMemo(() => {
    if (
      spot ||
      isListed ||
      !others ||
      ground === undefined ||
      alikeNow === undefined
    ) {
      return null
    }
    return findSpot(likeIds)
  }, [spot, isListed, others, ground, alikeNow, likeIds, findSpot])

  /** What the hint names as the listings it sits beside. */
  const likeNames = useMemo(() => namesOf(likeIds), [namesOf, likeIds])

  const onSuggestRef = useRef(onSuggest)
  useEffect(() => {
    onSuggestRef.current = onSuggest
  })
  useEffect(() => {
    onSuggestRef.current?.(suggested)
  }, [suggested])
  // Leaving the item takes its suggestion with it: the callback held is
  // the one for the item it was made for.
  useEffect(() => {
    const leave = onSuggestRef.current
    return () => leave?.(null)
  }, [record])

  const ready =
    Boolean(others) && ground !== undefined && alikeNow !== undefined
  // A change's listing may have been dragged on another strip since its
  // record was read: where that left it is where it is now.
  const here =
    change && !onSave && !edited && !change.proposed
      ? (justPlaced.get(record) ?? spot)
      : spot
  const at = here ?? suggested

  // The listing as a pin, drawn from the card as it reads now, so an
  // edit to its Short name, Scale or Category shows here too.
  const putOn = newLogos.get(record)
  const newLogo =
    change?.newLogo ?? (putOn && !isExpiredAttachment(putOn) ? putOn : null)
  const pinPublished = change !== null
  const records = useMemo(() => {
    if (!others) return []
    const base = map?.find(r => r.id === record)
    const pin: EditorRecord = {
      id: record,
      title,
      tooltipTitle: title,
      shortName: label,
      labelName: label,
      description,
      category,
      area,
      status: base?.status ?? 'Active',
      scale,
      mapLogo: newLogo ?? base?.mapLogo ?? logo,
      x: at?.x ?? null,
      y: at?.y ?? null,
      published: isListed ? (base?.published ?? pinPublished) : false,
      isMagic: false,
      createdTime: base?.createdTime ?? null,
      // On top of everything, wherever /map would stack it.
      order: Number.MAX_SAFE_INTEGER,
    }
    const shown = others.flatMap(r => {
      if (!(r.id in moved)) return [r]
      const to = moved[r.id]
      return to ? [{ ...r, x: to.x, y: to.y }] : []
    })
    return [...shown, pin]
  }, [
    others,
    moved,
    map,
    record,
    title,
    label,
    description,
    category,
    area,
    scale,
    logo,
    newLogo,
    isListed,
    pinPublished,
    at?.x,
    at?.y,
  ])

  // Open on the spot (or on its area, when it has none yet), once per item.
  const opened = useRef<string | null>(null)
  useEffect(() => {
    if (!ready || opened.current === record) return
    opened.current = record
    const areaLabel = AREA_LABELS.find(l => l.label === area)
    const centre = at ?? (areaLabel ? { x: areaLabel.x, y: areaLabel.y } : null)
    if (centre) controlsRef.current.focusOn(centre.x, centre.y, OPEN_ZOOM, true)
  }, [ready, at, area, record])

  // Publish pressed with no place, or a change's strip asked for: bring the
  // strip into view.
  useEffect(() => {
    if (focusTick > 0) {
      sectionRef.current?.scrollIntoView({
        block: 'center',
        behavior: 'smooth',
      })
    }
  }, [focusTick])

  /** Where Airtable has this listing: as the page last read it (`read`),
   *  then where its saves here have put it since (`at`), with how many are
   *  still on their way. Undo goes back to where it really was, never to a
   *  spot that was not saved. */
  const anew = { stage, record, at: stored ?? null, read: stored, going: 0 }
  const standing = useRef(anew)
  useEffect(() => {
    if (standing.current.stage !== stage) standing.current = anew
    const s = standing.current
    if (!onSave || stored === undefined) return
    if (s.going > 0 || (s.read !== undefined && sameSpot(s.read, stored))) {
      return
    }
    // Not where the saves here left it: it was moved somewhere else, and
    // every other strip shows it there too.
    if (s.read !== undefined && !sameSpot(s.at, stored)) {
      if (stored) justPlaced.set(record, { ...stored, at: Date.now() })
      else justPlaced.delete(record)
    }
    s.at = stored
    s.read = stored
  })

  /** Saves this listing's own place at once, where nothing waits on it.
   *  Called as it is dropped, never later: the page works out the write
   *  from the listing as it is then, and sends its saves in turn. With
   *  `undone`, the move this puts back. */
  const place = (to: Spot | null, undone?: Moved) => {
    if (!onSave) return
    const mine = standing.current
    const name = label || title
    mine.going++
    setNote({
      kind: 'saving',
      text: undone ? `Putting ${name} back…` : `Saving ${name}…`,
      about: mine.record,
    })
    void onSave(to).then(failed => {
      mine.going--
      const from = mine.at
      if (failed === null) {
        mine.at = to
        // Every other strip shows it there too.
        if (to) justPlaced.set(mine.record, { ...to, at: Date.now() })
        else forgetMap(mine.record)
      }
      if (stageRef.current !== mine.stage) return
      if (failed === null && !undone) {
        setHistory(h => [...h, { id: mine.record, name, from, to }])
      }
      if (failed !== null && undone) setHistory(h => [...h, undone])
      // A newer save of it says how that one went. Why one failed is told by
      // the page, under the listing's fields.
      if (mine.going > 0) return
      setNote({
        kind: failed !== null ? 'error' : 'saved',
        text:
          failed !== null
            ? `${name} was not ${undone ? 'put back' : 'moved'}.`
            : !to
              ? `Took ${name} off the map again.`
              : undone
                ? `Put ${name} back.`
                : `Saved ${name}.`,
        about: mine.record,
      })
    })
  }
  useEffect(() => {
    if (placeRef) placeRef.current = place
  })

  /** Puts this listing somewhere: saved at once, or as an edit. */
  const put = (to: Spot) => {
    if (!onSave) onMove?.(to)
    else if (to.x !== here?.x || to.y !== here.y) place(to)
  }
  const move = (x: number, y: number) => put(tidySpot(x, y))

  // Finds a change's listing a free spot in its area, as an addition gets,
  // and moves it there as an edit. Claude's answer can take some seconds:
  // it counts only if the same item is still open, in the same area, and
  // nobody has put it anywhere since.
  const latest = { alive: true, area, here, canEdit, put, findSpot, namesOf }
  const now = useRef(latest)
  useEffect(() => {
    now.current = latest
  })
  useEffect(
    () => () => {
      now.current = { ...now.current, alive: false }
    },
    []
  )
  const seek = async () => {
    if (!area || seeking) return
    const startedOn = stage
    setSought(null)
    setSeeking(true)
    const answer = question
      ? await askAlike(question.key, question.body)
      : { ids: [] }
    if (!now.current.alive || stageRef.current !== startedOn) return
    setSeeking(false)
    if (now.current.area !== area || !now.current.canEdit) return
    if (!sameSpot(now.current.here, here)) return
    const ids = 'ids' in answer ? answer.ids : undefined
    const found = now.current.findSpot(ids)
    setSought({
      spot: found,
      area,
      near: now.current.namesOf(ids),
      error: 'error' in answer ? answer.error : null,
    })
    if (!found) return
    now.current.put(found)
    controlsRef.current.focusOn(found.x, found.y, OPEN_ZOOM)
  }

  // Which pins drag: the new listing, and with the map grant every other
  // one except those another open addition holds in its edits.
  const dragIds = useMemo(() => {
    const ids = new Set([record])
    if (moveOthers) {
      for (const r of records) if (!(r.id in claimed)) ids.add(r.id)
    }
    return ids
  }, [record, records, claimed, moveOthers])

  /** Moves another listing and saves it: `kind` 'undo' puts one back. */
  const shift = (
    r: EditorRecord,
    from: Spot,
    to: Spot,
    kind: 'move' | 'undo'
  ) => {
    const name = r.labelName || r.title
    const startedOn = stage
    const here = () => stageRef.current === startedOn
    setMoved(m => ({ ...m, [r.id]: to }))
    setNote({
      kind: 'saving',
      text: kind === 'undo' ? `Putting ${name} back…` : `Saving ${name}…`,
      about: r.id,
    })
    void saveMove(r.id, to, from).then(result => {
      if (result.kind === 'saved') {
        justPlaced.set(r.id, { ...result.at, at: Date.now() })
        setMoved(m => ({ ...m, [r.id]: result.at }))
        onMovedOther?.(r.id)
        if (!here()) return
        if (kind === 'move') {
          setHistory(h => [...h, { id: r.id, name, from, to: result.at }])
        }
        setNote({
          kind: 'saved',
          text:
            kind === 'undo'
              ? `Put ${name} back at (${fmt(result.at.x)}, ${fmt(result.at.y)}).`
              : `Saved ${name} at (${fmt(result.at.x)}, ${fmt(result.at.y)}).`,
          about: r.id,
        })
      } else if (result.kind === 'stale') {
        // What Airtable holds is the truth now: show that, write nothing.
        if (result.at) justPlaced.set(r.id, { ...result.at, at: Date.now() })
        else justPlaced.delete(r.id)
        forgetMap()
        setMoved(m => ({ ...m, [r.id]: result.at }))
        if (!here()) return
        // An older Undo for it would now put back the wrong place.
        setHistory(h => h.filter(e => e.id !== r.id))
        setNote({
          kind: 'error',
          text: result.at
            ? `${name} had been moved elsewhere since the map was read, so nothing was saved. It now shows where it is, at (${fmt(result.at.x)}, ${fmt(result.at.y)}).`
            : `${name} had been taken off the map since it was read, so nothing was saved.`,
          about: r.id,
        })
      } else {
        setMoved(m => ({ ...m, [r.id]: from }))
        if (!here()) return
        if (kind === 'undo') {
          setHistory(h => [...h, { id: r.id, name, from: to, to: from }])
        }
        setNote({
          kind: 'error',
          text: `${name} was not ${kind === 'undo' ? 'put back' : 'moved'} (${result.error.replace(/\.$/, '')}).`,
          about: r.id,
        })
      }
    })
  }

  const dropped = (id: string, x: number, y: number) => {
    if (id === record) return move(x, y)
    const r = records.find(p => p.id === id)
    if (!r || r.x === null || r.y === null) return
    shift(r, { x: r.x, y: r.y }, tidySpot(x, y), 'move')
  }

  // This listing's own moves can be undone only while it is where the last
  // of them left it (someone else may have moved it since), and not while a
  // newer one is on its way or shows as not saved (Discard drops that one).
  const ownLast = history.findLast(m => m.id === record)
  const undoable =
    ownLast &&
    stored !== undefined &&
    sameSpot(ownLast.to, stored) &&
    sameSpot(here, stored)
      ? history
      : history.filter(m => m.id !== record)
  const undoMove = () => {
    const last = undoable.at(-1)
    if (!last) return
    if (last.id === record) {
      setHistory(h => h.filter(m => m !== last))
      place(last.from, last)
      return
    }
    const r = records.find(p => p.id === last.id)
    if (!r || !last.from || !last.to) return
    setHistory(h => h.filter(m => m !== last))
    shift(r, last.to, last.from, 'undo')
  }

  /** It sits on the spot found for it here. */
  const onSought =
    Boolean(here && sought?.spot) &&
    sought?.spot?.x === here?.x &&
    sought?.spot?.y === here?.y

  const state: React.ReactNode = error ? (
    <span className={own.error}>
      The map could not be read ({error}).{' '}
      <button
        type="button"
        className={own.link}
        onClick={() => {
          setError(null)
          setAttempt(n => n + 1)
        }}
      >
        Try again
      </button>
    </span>
  ) : !ready ? (
    <span className={own.muted}>
      {others && ground !== undefined
        ? 'Finding the listings it is most like…'
        : 'Reading the map…'}
    </span>
  ) : onSave ? (
    <span className={!here ? own.unplaced : edited ? own.error : own.muted}>
      {!here ? (
        'Not on the map'
      ) : onSought && sought ? (
        <SuggestedWords {...sought} />
      ) : edited ? (
        'Not saved'
      ) : (
        !canEdit && 'Where it is now'
      )}
      {canEdit &&
        (!here ? (
          ' · click the map to place it'
        ) : edited ? null : (
          <>
            {onSought ? ' · drag' : 'Drag'} {moveOthers ? 'any' : 'its'} logo to
            move it · saves as you drop it
          </>
        ))}
    </span>
  ) : change ? (
    <span className={here ? own.muted : own.unplaced}>
      {!here ? (
        'Not on the map'
      ) : edited && onSought && sought ? (
        <SuggestedWords {...sought} />
      ) : edited ? (
        'New spot'
      ) : change.proposed ? (
        'The spot this change proposes'
      ) : (
        'Where it is now'
      )}
      {canEdit && (here ? CHANGE_HINT : ' · click the map to place it')}
      {moveOthers && OTHERS_HINT}
    </span>
  ) : spot ? (
    <span className={own.muted}>
      {edited ? 'Your spot' : 'The spot on the record'}
      {canEdit && ' · drag the pin to move it'}
      {moveOthers && OTHERS_HINT}
    </span>
  ) : suggested ? (
    <span className={own.muted}>
      <SuggestedWords
        area={area}
        near={likeNames}
        error={alikeNow && 'error' in alikeNow ? alikeNow.error : null}
      />
      {canEdit && ' · drag the pin to move it'}
      {moveOthers && OTHERS_HINT}
    </span>
  ) : (
    <span className={own.unplaced}>
      {area
        ? `No free spot found in ${area}`
        : 'No category yet, so no area to suggest a spot in'}
      {canEdit && ' · click the map to place it'}
    </span>
  )

  // A change that puts the listing in another area, or finds it with no
  // place: say so, and offer a spot, until it is put somewhere.
  const areaMoves = change !== null && change.fromArea !== area
  const offers =
    isListed &&
    ready &&
    !error &&
    !edited &&
    !change?.proposed &&
    (areaMoves || !here)

  const offer = !offers ? null : sought &&
    !sought.spot &&
    sought.area === area ? (
    <span className={own.muted}>No free spot found in {sought.area}</span>
  ) : (
    area &&
    canEdit && (
      <button
        type="button"
        className={own.link}
        disabled={seeking}
        onClick={() => void seek()}
      >
        {seeking
          ? 'Finding the listings it is most like…'
          : onSave
            ? `Place it in ${area}`
            : `Suggest a spot in ${area}`}
      </button>
    )
  )
  // A spot of its own that failed to save says so itself (`state`).
  const noted = note && !(edited && note.about === record) && (
    <>
      <span className={note.kind === 'error' ? own.error : own.muted}>
        {note.text}
      </span>
      {note.kind !== 'saving' && undoable.length > 0 && (
        <button type="button" className={own.link} onClick={undoMove}>
          Undo
        </button>
      )}
    </>
  )
  // Where every drop saves, how it went takes the place of the hint, on the
  // one line: a line of its own would push the map down under the cursor.
  const oneLine = onSave !== null

  return (
    <section className={own.spot} ref={sectionRef}>
      <div className={own.line}>
        <span className={styles.label}>Spot on the map</span>
        {oneLine ? (
          <span className={own.said} role="status">
            {(ready && noted) || state}
            {offer}
          </span>
        ) : (
          state
        )}
        {at && (
          <span className={own.numbers}>
            <Coordinate
              key={`${record}:x`}
              name="x"
              value={at.x}
              max={GRID_BOUNDS.x[1]}
              disabled={!canEdit}
              onChange={x => move(x, at.y)}
            />
            <Coordinate
              key={`${record}:y`}
              name="y"
              value={at.y}
              max={GRID_BOUNDS.y[1]}
              disabled={!canEdit}
              onChange={y => move(at.x, y)}
            />
            {edited && <em className={styles.edited}>edited</em>}
          </span>
        )}
        {canEdit && edited && onReset && (
          <button type="button" className={own.link} onClick={onReset}>
            {!change
              ? 'Back to the suggested spot'
              : change.proposed
                ? 'Back to the proposed spot'
                : 'Put it back'}
          </button>
        )}
        {change?.onHide && (
          <button type="button" className={own.link} onClick={change.onHide}>
            Hide the map
          </button>
        )}
      </div>
      {offers && !oneLine && (
        <div className={own.line} role="status">
          {areaMoves && (
            <span className={own.unplaced}>
              {area
                ? `This change puts it in ${area}${change.fromArea ? `, not ${change.fromArea}` : ''}`
                : 'This change leaves it without a category, so in no area'}
            </span>
          )}
          {offer}
        </div>
      )}
      {noted && !oneLine && (
        <div className={own.line} role="status">
          {noted}
        </div>
      )}
      {!error && (
        <div className={own.frame}>
          <MapEditorCanvas
            records={records}
            selectedId={record}
            placeModeId={canEdit && ready && !at ? record : null}
            previewPublic={false}
            onDrop={dropped}
            onSelect={() => {}}
            onPlaceClick={move}
            onDragStateChange={() => {}}
            controlsRef={controlsRef}
            readOnly={!canEdit}
            dragIds={dragIds}
            quietWheel
          />
        </div>
      )}
    </section>
  )
}

/** One of the two numbers, typed: kept when the box is left or Enter is
 *  pressed. */
function Coordinate({
  name,
  value,
  max,
  disabled,
  onChange,
}: {
  name: string
  value: number
  max: number
  disabled: boolean
  onChange: (value: number) => void
}) {
  const [text, setText] = useState<string | null>(null)
  const keep = () => {
    if (text === null) return
    const n = Number(text)
    setText(null)
    if (text.trim() !== '' && Number.isFinite(n) && n !== value) onChange(n)
  }
  return (
    <label className={own.number}>
      {name}
      <input
        type="number"
        inputMode="decimal"
        step={0.1}
        min={0}
        max={max}
        value={text ?? value.toFixed(1)}
        disabled={disabled}
        aria-label={`${name} on the map`}
        onChange={e => setText(e.target.value)}
        onBlur={keep}
        onKeyDown={e => {
          // The Queue's own keys (A, R, the arrows) stay out of the box.
          e.stopPropagation()
          if (e.key === 'Enter') e.currentTarget.blur()
          if (e.key === 'Escape') {
            setText(null)
            e.currentTarget.blur()
          }
        }}
      />
    </label>
  )
}
