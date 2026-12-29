/** The order of saves to a listing the Queue's search found.
 *
 *  Each edit there is written at once, and a listing's saves go out one at a
 *  time, so a field can be changed again (a logo dragged twice on the map)
 *  while its last save is still on its way. What came first then matters: a
 *  save that failed is old news once a newer one of the same field is behind
 *  it, and a save asked for before the page heard that someone else had
 *  changed the field must not be written over their value. */

/** One save, as it was asked for. */
export interface SaveTurn {
  at: number
  record: string
  fields: string[]
}

export class FieldSaves {
  private clock = 0
  private newest = new Map<string, number>()
  private refusals = new Map<string, { at: number; error: string }>()
  private writes = new Map<string, { at: number; value: unknown }>()

  private key(record: string, field: string): string {
    return `${record}/${field}`
  }

  /** A save of these fields was asked for: it has its turn after those
   *  before it. */
  ask(record: string, fields: string[]): SaveTurn {
    const at = ++this.clock
    for (const f of fields) this.newest.set(this.key(record, f), at)
    return { at, record, fields }
  }

  /** The site refused it: someone else had changed one of its fields. */
  refuse(turn: SaveTurn, error: string): void {
    const at = ++this.clock
    for (const f of turn.fields) {
      this.refusals.set(this.key(turn.record, f), { at, error })
    }
  }

  /** It was saved: what each of its fields holds now. */
  wrote(turn: SaveTurn, now: Record<string, unknown>): void {
    const at = ++this.clock
    for (const f of turn.fields) {
      this.writes.set(this.key(turn.record, f), { at, value: now[f] ?? null })
    }
  }

  /** What whoever asked for this save takes the field to hold, for the site
   *  to check: what the page showed then (`shown`), or what a save from this
   *  page has put there since. Never a value the page has only just heard of
   *  from someone else. */
  seen(turn: SaveTurn, field: string, shown: unknown): unknown {
    const own = this.writes.get(this.key(turn.record, field))
    return own && own.at > turn.at ? own.value : (shown ?? null)
  }

  /** Why it must not be sent now its turn has come: a save of the same
   *  field was refused after this one was asked for, so whoever asked had
   *  not seen the other person's value. Null when it can go. */
  held(turn: SaveTurn): string | null {
    for (const f of turn.fields) {
      const no = this.refusals.get(this.key(turn.record, f))
      if (no && no.at > turn.at) return no.error
    }
    return null
  }

  /** Whether it is still the newest save of a field: only then are the
   *  words of a failed one worth keeping. */
  isNewest(turn: SaveTurn, field: string): boolean {
    return this.newest.get(this.key(turn.record, field)) === turn.at
  }
}
