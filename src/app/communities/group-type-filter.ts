'use client'

import { useSyncExternalStore } from 'react'
import {
  flipGroupType,
  flipPillTick,
  GROUP_TYPE_OPTIONS,
} from '@/lib/group-types'

/* Which kinds of group show, kept outside the map and the cards so the filter
   on one and the filter above the other stay in step. How each one ticks is in
   src/lib/group-types.ts. */

let shown: string[] = GROUP_TYPE_OPTIONS
const listeners = new Set<() => void>()

function setShown(next: string[]) {
  shown = next
  listeners.forEach(listener => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
    // Off the page: the next visit starts with every kind, as the page's
    // other filters start empty.
    if (listeners.size === 0) shown = GROUP_TYPE_OPTIONS
  }
}

/** The kinds that show, as the box on the map ticks them. */
export function useShownGroupTypes(): string[] {
  return useSyncExternalStore(
    subscribe,
    () => shown,
    () => GROUP_TYPE_OPTIONS
  )
}

/** Both build on the latest values, as FilterDropdown's onToggle needs. */
export function toggleBoxGroupType(option: string) {
  setShown(flipGroupType(shown, option))
}

export function togglePillGroupType(option: string) {
  setShown(flipPillTick(shown, option))
}
