// The page asks for every item's logo and card in bulk, and one call has a
// limit. Asked in one go, the items past it got no answer, and the page never
// asked for them again: with 519 waiting, 119 had no logo in the list or on
// the notice after a decision (Bryce, 30 Dec 2026). So it asks in parts.

/** The most targets /api/admin/queue/logos and /previews answer in a call. */
export const TARGETS_PER_CALL = 400

/** The targets in order, in parts small enough for a call each. */
export function inCalls<T>(targets: T[], size = TARGETS_PER_CALL): T[][] {
  const parts: T[][] = []
  for (let i = 0; i < targets.length; i += size) {
    parts.push(targets.slice(i, i + size))
  }
  return parts
}
