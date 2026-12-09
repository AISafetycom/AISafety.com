// Ordering for the /communities grid. Kept in its own module (no React or
// server-only imports) so the page and the unit test can both use it — same
// pattern as training-order.ts.
//
// Inactive communities go to the end of the grid, so a visitor scrolling
// the page meets groups they can still join first. Everything else keeps
// its Airtable Sort order, and so do the inactive ones among themselves.
// The data layer and the public API keep the Sort order; only the page
// re-sorts.

/** The field the ordering reads — a Community satisfies this. */
interface Orderable {
  activityLevel: string
}

export function inactiveLast<T extends Orderable>(communities: T[]): T[] {
  const isInactive = (c: T) => c.activityLevel === 'Inactive'
  return [
    ...communities.filter(c => !isInactive(c)),
    ...communities.filter(isInactive),
  ]
}
