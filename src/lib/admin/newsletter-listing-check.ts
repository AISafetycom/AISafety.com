/*
  The listing check on /admin/newsletter (newsletter-changes.ts), as the page
  holds it for one draft: what it shows while the check runs again, and once
  a card has gone. The approve dialog asks for a tick per warning, so a
  warning that still stands must not drop out while the answer is on its way
  (24 Dec 2026). Pure, so the page can use it.
*/

export type CheckState<A> =
  | { status: 'loading' }
  | { status: 'ok'; items: A[] }
  | { status: 'error'; error: string }

interface Group {
  cards: Array<{ key: string }>
}

const keysOf = (groups: Group[]) =>
  new Set(groups.flatMap(g => g.cards.map(c => c.key)))

/** While the check runs: the last answer when there is one, else that it is
 *  being read. */
export function whileChecking<A>(
  last: CheckState<A> | undefined
): CheckState<A> {
  return last?.status === 'ok' ? last : { status: 'loading' }
}

/** The answer without the warnings about cards that aren't in the email any
 *  more. The same object when there are none, so nothing is drawn again. */
export function withoutGone<A extends { key: string }>(
  last: CheckState<A> | undefined,
  now: Group[]
): CheckState<A> | undefined {
  if (last?.status !== 'ok') return last
  const there = keysOf(now)
  const items = last.items.filter(i => there.has(i.key))
  return items.length === last.items.length ? last : { ...last, items }
}

/** A card has come in that wasn't there: put back on another computer, it
 *  may bring a warning of its own. */
export function cameIn(was: Group[], now: Group[]): boolean {
  const before = keysOf(was)
  return [...keysOf(now)].some(k => !before.has(k))
}
