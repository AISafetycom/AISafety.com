'use client'

/*
  Beside the communities map editor's map: a search over every community, the
  ones that should have a pin and don't, and the one selected.
*/

import { useEffect, useRef, useState } from 'react'
import {
  searchCommunities,
  unplacedFirst,
  type EditorCommunity,
} from '@/lib/admin/communities-map-core'
import { listingHash } from '@/lib/admin/queue-listing'
import { COMMUNITIES_TABLE_ID, noPinBecause } from '@/lib/admin/queue-pin'
import adminStyles from '../admin.module.css'
import editor from '../map/map-editor.module.css'
import styles from './communities-map.module.css'

const AIRTABLE = `https://airtable.com/appF8XfZUGXtfi40E/${COMMUNITIES_TABLE_ID}`
/** Search results shown before asking for more words. */
const MOST = 50

export type PanelTab = 'unplaced' | 'selected'

function Who({ c }: { c: EditorCommunity }) {
  return (
    <>
      {c.logo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img className={styles.logo} src={c.logo} alt="" />
      ) : (
        <span className={styles.logo} />
      )}
      <span className={editor.rowMain}>
        <span className={editor.rowTitle}>{c.name}</span>
        <span className={editor.rowMeta}>{c.location || 'No Location'}</span>
        <span className={editor.badges}>
          <span className={c.published ? editor.badgeLive : editor.badgeDraft}>
            {c.published ? 'Published' : 'Incoming suggestion'}
          </span>
          {c.activityLevel === 'Inactive' && (
            <span className={editor.badgeWarn}>Inactive</span>
          )}
        </span>
      </span>
    </>
  )
}

export default function CommunitiesPanel({
  communities,
  selected,
  placingId,
  tab,
  canEdit,
  queue,
  onTab,
  onPick,
  onPlace,
  onPlaceAt,
}: {
  communities: EditorCommunity[]
  selected: EditorCommunity | null
  placingId: string | null
  tab: PanelTab
  canEdit: boolean
  queue: boolean
  onTab: (tab: PanelTab) => void
  onPick: (id: string) => void
  /** Starts (or stops) placing it with a click on the map. */
  onPlace: (id: string) => void
  /** Puts it at its Location. Resolves to why that failed, or null. */
  onPlaceAt: (c: EditorCommunity) => Promise<string | null>
}) {
  const [search, setSearch] = useState('')
  const [cursor, setCursor] = useState(0)
  const [lookup, setLookup] = useState<{
    id: string
    failed: string | null
  } | null>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLUListElement>(null)

  const unplaced = unplacedFirst(communities)
  const found = searchCommunities(communities, search)
  const results = found.slice(0, MOST)
  const active = Math.min(cursor, Math.max(0, results.length - 1))
  const searching = search.trim() !== ''

  useEffect(() => {
    listRef.current
      ?.querySelector('[data-active="true"]')
      ?.scrollIntoView({ block: 'nearest' })
  }, [active, search])

  // "/" goes to the search box from anywhere, as on the Field map editor.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return
      if ((e.target as Element).closest?.('input, textarea, select')) return
      e.preventDefault()
      searchRef.current?.focus()
      searchRef.current?.select()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  const type = (words: string) => {
    setSearch(words)
    setCursor(0)
  }
  const pick = (id: string) => {
    onPick(id)
    type('')
    searchRef.current?.blur()
  }

  const placeButton = (c: EditorCommunity) => (
    <button
      type="button"
      className={
        placingId === c.id
          ? adminStyles.editorButtonPrimary
          : adminStyles.editorButton
      }
      onClick={() => onPlace(c.id)}
    >
      {placingId === c.id ? 'Placing…' : 'Place'}
    </button>
  )
  const looking = selected && lookup?.id === selected.id ? lookup : null
  const unseen = selected && noPinBecause(selected)

  return (
    <aside className={editor.panel}>
      <div className={editor.searchBar}>
        <input
          ref={searchRef}
          className={`${adminStyles.editorInput} ${editor.search}`}
          type="search"
          placeholder="Find a community or a place…"
          aria-label="Find a community or a place"
          value={search}
          onChange={e => type(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault()
              const to = active + (e.key === 'ArrowDown' ? 1 : -1)
              setCursor(Math.max(0, Math.min(to, results.length - 1)))
            } else if (e.key === 'Enter' && results[active]) {
              e.preventDefault()
              pick(results[active].id)
            } else if (e.key === 'Escape') {
              if (searching) type('')
              else searchRef.current?.blur()
            }
          }}
        />
        <kbd className={editor.searchKey} aria-hidden="true">
          /
        </kbd>
      </div>

      {searching ? (
        <div className={editor.panelBody}>
          <p className={adminStyles.sectionHint}>
            {found.length === 0
              ? 'No matches.'
              : found.length > MOST
                ? `The first ${MOST} of ${found.length} matches`
                : `${found.length} ${found.length === 1 ? 'match' : 'matches'}`}
          </p>
          <ul className={editor.list} ref={listRef}>
            {results.map((c, i) => (
              <li
                key={c.id}
                data-active={i === active}
                className={`${editor.row} ${editor.rowResult} ${
                  i === active ? editor.rowActive : ''
                } ${selected?.id === c.id ? editor.rowSelected : ''}`}
              >
                <button
                  type="button"
                  className={editor.resultPick}
                  onClick={() => pick(c.id)}
                >
                  <Who c={c} />
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <>
          <div className={editor.tabs}>
            <button
              type="button"
              className={`${editor.tab} ${tab === 'unplaced' ? editor.tabActive : ''}`}
              onClick={() => onTab('unplaced')}
            >
              Unplaced ({unplaced.length})
            </button>
            <button
              type="button"
              className={`${editor.tab} ${tab === 'selected' ? editor.tabActive : ''}`}
              onClick={() => onTab('selected')}
            >
              Selected
            </button>
          </div>
          <div className={editor.panelBody}>
            {tab === 'unplaced' ? (
              unplaced.length === 0 ? (
                <p className={adminStyles.sectionHint}>
                  Every community with a Location has its pin.
                </p>
              ) : (
                <ul className={editor.list}>
                  {unplaced.map(c => (
                    <li
                      key={c.id}
                      className={`${editor.row} ${
                        c.published ? editor.rowLiveUnplaced : ''
                      } ${placingId === c.id ? editor.rowPlacing : ''}`}
                    >
                      <button
                        type="button"
                        className={editor.resultPick}
                        onClick={() => pick(c.id)}
                      >
                        <Who c={c} />
                      </button>
                      {canEdit && placeButton(c)}
                    </li>
                  ))}
                </ul>
              )
            ) : !selected ? (
              <p className={adminStyles.sectionHint}>
                Click a pin on the map to select it.
              </p>
            ) : (
              <div className={editor.detail}>
                <div className={editor.detailHead}>
                  <Who c={selected} />
                </div>
                {(unseen || !selected.at) && (
                  <p className={adminStyles.sectionHint}>
                    {unseen ?? 'Not on the map yet'}
                  </p>
                )}
                {canEdit && (
                  <div className={styles.buttons}>
                    {!selected.at && placeButton(selected)}
                    {selected.location && (
                      <button
                        type="button"
                        className={adminStyles.editorButton}
                        disabled={looking?.failed === null}
                        onClick={async () => {
                          const { id } = selected
                          setLookup({ id, failed: null })
                          const failed = await onPlaceAt(selected)
                          setLookup(failed ? { id, failed } : null)
                        }}
                      >
                        {looking?.failed === null
                          ? `Looking up ${selected.location}…`
                          : `${selected.at ? 'Move' : 'Place'} it ${
                              selected.at ? 'to' : 'in'
                            } ${selected.location}`}
                      </button>
                    )}
                  </div>
                )}
                {looking?.failed && (
                  <p className={editor.missingNote} role="alert">
                    {looking.failed}
                  </p>
                )}
                <div className={styles.links}>
                  {queue && (
                    <a
                      className={editor.airtableLink}
                      href={`/admin/queue${listingHash(selected.id)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Open in the Queue ↗
                    </a>
                  )}
                  <a
                    className={editor.airtableLink}
                    href={`${AIRTABLE}/${selected.id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Open in Airtable ↗
                  </a>
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </aside>
  )
}
