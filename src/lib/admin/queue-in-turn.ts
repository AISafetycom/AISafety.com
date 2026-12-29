/** Picture writes on one item, one after another, and what must wait for
 *  them. A picture's line and a decision's both go into the row's History,
 *  which is written whole: two at once would lose one of the lines (29 Dec
 *  2026). It also keeps a listing from being published before the logo just
 *  dropped onto it is there. Dependency-free, for the tests. */

const last = new Map<string, Promise<void>>()

/** Runs `work` once everything before it on `key` is over, failed or not. */
export function inTurn<T>(key: string, work: () => Promise<T>): Promise<T> {
  const mine = turnsDone(key).then(work)
  // Its own caller hears of a failure; the next in line only waits for the
  // end of it.
  const over = mine.then(
    () => {},
    () => {}
  )
  last.set(key, over)
  void over.then(() => {
    if (last.get(key) === over) last.delete(key)
  })
  return mine
}

/** Over once nothing is under way on `key`. */
export function turnsDone(key: string): Promise<void> {
  return last.get(key) ?? Promise.resolve()
}
