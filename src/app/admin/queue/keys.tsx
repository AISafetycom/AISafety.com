import { useSyncExternalStore } from 'react'

// The shortcuts that go with ⌘ on a Mac go with Ctrl everywhere else, and
// the hints name the key the reader's keyboard has: Rob works on Windows,
// where every hint said ⌘ (29 December 2026).

/** Whether this is a Mac (or an iPhone or iPad). Only in the browser. */
export function isMac(): boolean {
  return /Mac|iPhone|iPad/.test(navigator.platform)
}

const never = () => () => {}

/** The same, for what is drawn. True on the server. */
export function useMac(): boolean {
  return useSyncExternalStore(never, isMac, () => true)
}

/** "⌘D", or "Ctrl+D" off a Mac. */
export function withMod(mac: boolean, key: string): string {
  return mac ? `⌘${key}` : `Ctrl+${key}`
}

/** The key itself, for a hint: ⌘, or Ctrl off a Mac. */
export function ModKey() {
  return <kbd>{useMac() ? '⌘' : 'Ctrl'}</kbd>
}
