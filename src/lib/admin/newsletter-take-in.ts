/*
  Two people editing one newsletter draft (24 Dec 2026): how the card panel
  on /admin/newsletter takes in a change made on the other's computer without
  losing what's being done on this one. Pure, so the page can use it.

  `was` is always the draft as this page last knew it: whatever still matches
  that hasn't been touched here, and follows the draft.
*/

interface Group {
  id: string
  cards: Array<{ key: string }>
}

const keys = (g: Group) => g.cards.map(c => c.key).join(' ')

/** The cards to show: the draft's (`now`), in the draft's order, except in a
 *  section whose cards have been moved here and not saved yet. Those keep
 *  the order on screen, without the cards taken out meanwhile; a card that
 *  came in goes after the one it follows in the draft. */
export function takeInCards<G extends Group>(
  was: G[],
  here: G[],
  now: G[]
): G[] {
  return now.map(g => {
    const before = was.find(x => x.id === g.id)
    const shown = here.find(x => x.id === g.id)
    if (!before || !shown || keys(before) === keys(shown)) return g
    const byKey = new Map(g.cards.map(c => [c.key, c]))
    const order = shown.cards.map(c => c.key).filter(k => byKey.has(k))
    g.cards.forEach((c, i) => {
      if (order.includes(c.key)) return
      const after = i === 0 ? -1 : order.indexOf(g.cards[i - 1].key)
      order.splice(after + 1, 0, c.key)
    })
    return { ...g, cards: order.map(k => byKey.get(k)!) }
  })
}

/** Text as it is saved: one line, single spaces. */
export function cleanText(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

/** The typed text to keep, by box: a box whose text was already in the draft
 *  (typed here, saved, and since changed by someone else) lets go of it and
 *  follows the draft. Text not saved yet always stays. Returns `typed` itself
 *  when nothing changes. */
export function keepTyped(
  typed: Record<string, string>,
  was: Record<string, string>,
  now: Record<string, string>
): Record<string, string> {
  const kept = Object.entries(typed).filter(
    ([box, text]) =>
      now[box] === was[box] || cleanText(text) !== cleanText(was[box] ?? '')
  )
  return kept.length === Object.keys(typed).length
    ? typed
    : Object.fromEntries(kept)
}

/* ─── The intro's text (30 Dec 2026) ─── */

/** The intro as it is saved: its paragraphs, each one line. A line break in
 *  the box starts a new paragraph. */
export function introParagraphs(text: string): string[] {
  return text
    .split(/[\r\n]+/)
    .map(cleanText)
    .filter(Boolean)
}

/** Where `words` stand in `paragraph` from `at` on, not inside a longer word
 *  or web address; -1 when nowhere. Mirrors render.py `_find_words()`. */
export function findWords(
  paragraph: string,
  words: string,
  at: number
): number {
  for (;;) {
    at = paragraph.indexOf(words, at)
    if (at < 0) return -1
    if (
      !/[A-Za-z0-9]/.test(paragraph.charAt(at - 1)) &&
      !/[A-Za-z0-9/-]/.test(paragraph.charAt(at + words.length))
    )
      return at
    at++
  }
}

/** The intro's links whose words the text no longer has: they go. */
export function linksLost(text: string, links: string[]): string[] {
  const paragraphs = introParagraphs(text)
  return links.filter(l => paragraphs.every(p => findWords(p, l, 0) < 0))
}
