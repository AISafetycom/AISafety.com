/*
  A /funding card shows "Grant size (display)", the funder's range in
  words; the grant size slider reads Grant min (USD) and Grant max (USD).
  An edit to either number on a Queue item puts the new figure into the
  words as well, so the card says what the slider does (Bryce, 9 Dec 2026:
  "I edited the grant max and it didn't update on the card"). Only the
  figure for the number that changed moves; the rest of the wording stays
  as written. Wording with no figure that clearly stands for that number
  (another currency, a stipend line) is left alone.
*/

export const GRANT_WORDS = 'Grant size (display)'
export const GRANT_MIN = 'Grant min (USD)'
export const GRANT_MAX = 'Grant max (USD)'

type Bound = 'min' | 'max'
const FIELD: Record<Bound, string> = { min: GRANT_MIN, max: GRANT_MAX }

/** "$400", "$2.5k", "$700k", "$1.7m": three figures at most, the way the
 *  cards write them. */
export function grantFigure(usd: number): string {
  const r = Number(Math.abs(usd).toPrecision(3))
  const short = (n: number) => Number(n.toPrecision(3))
  if (r >= 1_000_000) return `$${short(r / 1_000_000)}m`
  if (r >= 1_000) return `$${short(r / 1_000)}k`
  return `$${r}`
}

// A dollar figure as the cards write it: "$400", "$2.5k", "$1.7m", "$1,000".
const FIGURE = /\$(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)([kmb])?(?![\w.])/gi
// A figure followed by a word for its size ("$10 million") is not one of
// those: the wording is left alone.
const SIZE_WORD = /^\s*(?:thousand|million|billion|mn|bn)\b/i
// What sits between the two figures of a range: "$5k – $50k", "$1k to ~$9k".
const RANGE_GAP = /^\s*(?:–|—|-|to)\s*~?\s*$/i
// The words before a lone figure that make it the most: "Up to $1m".
const UP_TO = /\bup to\s*~?\s*$/i
// Words before a lone figure that make it something other than the whole
// range ("From $5k", "Over $1m"): left alone.
const OTHER_LEAD =
  /\b(?:from|over|under|above|below|at least|more than|less than|starting at)\s*~?\s*$/i

interface Figure {
  start: number
  end: number
}

function figuresIn(words: string): Figure[] | null {
  const out: Figure[] = []
  for (const m of words.matchAll(FIGURE)) {
    const start = m.index ?? 0
    const end = start + m[0].length
    if (SIZE_WORD.test(words.slice(end))) return null
    out.push({ start, end })
  }
  return out
}

/** The wording with the figure for each changed bound replaced by its new
 *  value, or null when the wording has no figure that clearly stands for
 *  it. `now` is both numbers as they will be; `changed` the ones edited. */
export function grantWords(
  words: string,
  now: Record<Bound, number | null>,
  changed: Bound[]
): string | null {
  const figs = figuresIn(words)
  if (!figs || figs.length === 0 || figs.length > 2) return null
  let slots: { at: Figure; put: string | null }[]
  const figureFor = (b: Bound) => {
    const v = now[b]
    return changed.includes(b) && v !== null ? grantFigure(v) : null
  }
  if (figs.length === 2) {
    if (!RANGE_GAP.test(words.slice(figs[0].end, figs[1].start))) return null
    slots = [
      { at: figs[0], put: figureFor('min') },
      { at: figs[1], put: figureFor('max') },
    ]
  } else {
    const before = words.slice(0, figs[0].start)
    if (UP_TO.test(before)) {
      slots = [{ at: figs[0], put: figureFor('max') }]
    } else if (OTHER_LEAD.test(before)) {
      return null
    } else {
      // A lone figure ("$10k") is the whole range: one figure while the two
      // numbers agree, a range once they part.
      const { min, max } = now
      if (min === null || max === null) return null
      const put =
        min === max
          ? grantFigure(max)
          : min > 0 && min < max
            ? `${grantFigure(min)} – ${grantFigure(max)}`
            : null
      slots = [{ at: figs[0], put }]
    }
  }
  let out = words
  // Right to left, so the earlier figure's place still holds.
  for (const { at, put } of [...slots].reverse()) {
    if (put !== null) out = out.slice(0, at.start) + put + out.slice(at.end)
  }
  return out
}

/** A number as an edit or the record holds it; null when empty or not a
 *  number. */
function usd(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  if (typeof v !== 'string') return null
  const t = v.replace(/[$,\s]/g, '')
  if (t === '') return null
  const n = Number(t)
  return Number.isFinite(n) ? n : null
}

function text(v: unknown): string {
  return typeof v === 'string' ? v : ''
}

/** The page's edits after `next` replaced `was`, with the grant wording
 *  following an edit to Grant min or Grant max (`base`: the fields as they
 *  stand without the page's edits). The wording typed in the same breath
 *  wins; wording that ends up as `base` holds it is not an edit. */
export function withGrantWords(
  was: Record<string, string>,
  next: Record<string, string>,
  base: Record<string, unknown>
): Record<string, string> {
  const changed = (['min', 'max'] as const).filter(
    b => next[FIELD[b]] !== was[FIELD[b]]
  )
  if (changed.length === 0) return next
  if (next[GRANT_WORDS] !== was[GRANT_WORDS]) return next
  const baseWords = text(base[GRANT_WORDS])
  const words = GRANT_WORDS in next ? next[GRANT_WORDS] : baseWords
  if (!words) return next
  const value = (b: Bound) =>
    usd(FIELD[b] in next ? next[FIELD[b]] : base[FIELD[b]])
  const out = grantWords(
    words,
    { min: value('min'), max: value('max') },
    changed
  )
  if (out === null || out === words) return next
  const edits = { ...next }
  if (out === baseWords) delete edits[GRANT_WORDS]
  else edits[GRANT_WORDS] = out
  return edits
}
