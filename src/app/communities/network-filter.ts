'use client'

import { useSyncExternalStore } from 'react'

/* MOCK-UP ONLY, never for merge. The Network filter's ticked values, kept
   outside both components so the copy on the map and the copy in the filter
   bar stay in step: ticking PauseAI in one ticks it in the other, and the
   map's pins and the cards both follow. */

let selected: string[] = []
const listeners = new Set<() => void>()
const NONE: string[] = []

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useNetworkFilters(): string[] {
  return useSyncExternalStore(
    subscribe,
    () => selected,
    () => NONE
  )
}

/** Builds on the latest values, as FilterDropdown's onToggle needs. */
export function toggleNetwork(value: string) {
  selected = selected.includes(value)
    ? selected.filter(v => v !== value)
    : [...selected, value]
  listeners.forEach(listener => listener())
}
