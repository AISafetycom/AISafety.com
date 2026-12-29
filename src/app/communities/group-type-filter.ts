'use client'

import { useSyncExternalStore } from 'react'
import { GROUP_TYPES } from '@/lib/data/mock-chapters'

/* MOCK-UP ONLY, never for merge. Which kinds of group show, kept outside both
   components so the box on the map and the pill above the cards stay in step.

   They tick differently. The box on the map is always open, so every kind
   starts ticked and unticking one hides it. The pill works like the page's
   other pills: nothing ticked means everything shows. So "every kind" here
   reads as "nothing ticked" on the pill. */

let shown: string[] = GROUP_TYPES
const listeners = new Set<() => void>()

function setShown(next: string[]) {
  shown = next
  listeners.forEach(listener => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** In GROUP_TYPES order, whatever order they were ticked in. */
const flip = (list: string[], value: string) =>
  GROUP_TYPES.filter(type => (type === value) !== list.includes(type))

const asPill = (list: string[]) =>
  list.length === GROUP_TYPES.length ? [] : list

/** The kinds that show, as the box on the map ticks them. */
export function useShownGroupTypes(): string[] {
  return useSyncExternalStore(
    subscribe,
    () => shown,
    () => GROUP_TYPES
  )
}

export function toggleShownGroupType(value: string) {
  setShown(flip(shown, value))
}

/** The same choice as the pill ticks it. */
export const pillGroupTypes = asPill

/** Builds on the latest values, as FilterDropdown's onToggle needs. */
export function togglePillGroupType(value: string) {
  const next = flip(asPill(shown), value)
  setShown(next.length === 0 ? GROUP_TYPES : next)
}
