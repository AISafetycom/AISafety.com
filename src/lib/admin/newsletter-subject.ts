/*
  Highlights as the subject (Bryce, 8 December 2026). The subject line A/B
  test (newsletter-ab.ts; Events and Training, weeks 48 and 49 of 2026) was
  won by the half whose subject was the issue's highlights: more opens and
  more clicks in all four issues. So every Events, Training and Funding
  issue now goes out with that line as its subject ("Rally to ban RSI in
  DC, Yoshua Bengio in conversation, and 10 more") and the usual preview
  line.

  The pipeline (~/Newsletter/render.py, "Highlights as the subject") gives
  the draft that subject when it builds it, and marks the email with
  `<!--aisafety-subject:<base64 JSON>-->`: the listings Pen picked for the
  line ({ k: card key, t: short label }) and `base`, the issue marker
  ("Week 50, 2026") the subject was before.

  The line counts the cards in the email: the picked ones still in it, in
  its order, then how many others it holds. So this page keeps the subject
  in step: every edit that saves the email (a card removed, put back or
  moved) saves the subject the email then calls for, and a draft whose
  subject doesn't match its email can't be sent. With no picked listing
  left, the subject is `base` again. The line is the A/B test's `abLine`;
  keep it in step with render.py `ab_line`.

  Funding's "and N more" counts the other funders under "Newly
  announced/added" and "Closing in the next two weeks" (Bryce, 30 December
  2026, on #32). render.py names the sections it leaves out in the marker,
  `"skip": ["g2", "g3"]`: "Recently closed", and "Always open", which is
  in every issue. Between 9 and 30 December 2026 Funding had no count at
  all (Rob, on #29's "and 4 more", which were mostly "Always open"
  funders); those drafts carry `"more": false`. A marker with neither
  (Events and Training) counts every card.

  A subject rewritten on this page (Rob, 10 December 2026: "we should be
  able to edit the subject line, and Pen should learn from our edits").
  The Subject line's Edit box takes any text; the marker keeps it as
  `"edited": { "t": the text, "n": the cards the email held then }`, and
  from then on that text is the subject the email calls for: it no longer
  follows the cards, and "Use the automatic subject" takes the edit out
  again. A written subject that counts the others ("and 10 more") can't
  be recounted here, so the send checks stop it once the email holds a
  different number of cards than when it was written, until someone saves
  the subject again. A rebuild keeps the edit unless Pen changed its
  picks since (render.py merge_subject), and after the send learn.py
  writes Pen's line and the one sent into Pen's reorders.md, which Pen
  reads before it picks the next issue's highlights.
*/

import { abLine, cardCount, type AbPick } from '@/lib/admin/newsletter-ab'

export const SUBJECT_MARKER_RE = /<!--aisafety-subject:([A-Za-z0-9+/=]+)-->/

export interface SubjectHighlights {
  picks: AbPick[]
  /** The issue marker ("Week 50, 2026"): the subject when no pick is left. */
  base: string
  /** false: the line names the picks alone, no "and N more" (Funding
   *  drafts built 9 to 30 December 2026). */
  more?: false
  /** The sections (group ids) whose cards "and N more" leaves out. */
  skip?: string[]
  /** The subject as rewritten on /admin/newsletter, and how many cards the
   *  email held when it was saved. */
  edited?: { text: string; cards: number }
}

/** A subject longer than this is a mistake in the picks, not a subject
 *  (render.py MAX_SUBJECT). */
export const MAX_SUBJECT = 150

const clean = (s: string) => s.replace(/\s+/g, ' ').trim()

/** Pure: the email's highlights, null when its subject isn't made from any
 *  (a closing alert, Updates, an issue built before 8 December 2026),
 *  'malformed' when the marker is there but unreadable. */
export function subjectHighlightsOf(
  html: string
): SubjectHighlights | null | 'malformed' {
  const m = SUBJECT_MARKER_RE.exec(html)
  if (!m) return null
  try {
    const d = JSON.parse(Buffer.from(m[1], 'base64').toString('utf8')) as {
      v?: unknown
      picks?: unknown
      base?: unknown
      more?: unknown
      skip?: unknown
      edited?: unknown
    }
    if (
      d.v !== 1 ||
      typeof d.base !== 'string' ||
      !clean(d.base) ||
      !Array.isArray(d.picks) ||
      (d.more !== undefined && typeof d.more !== 'boolean') ||
      (d.skip !== undefined &&
        !(
          Array.isArray(d.skip) &&
          d.skip.every(g => typeof g === 'string' && /^g\d+$/.test(g))
        ))
    )
      return 'malformed'
    const picks: AbPick[] = []
    for (const raw of d.picks) {
      const x = raw as { k?: unknown; t?: unknown } | null
      if (
        !x ||
        typeof x.k !== 'string' ||
        typeof x.t !== 'string' ||
        !x.k.trim() ||
        !x.t.trim()
      )
        return 'malformed'
      picks.push({ k: x.k, t: clean(x.t) })
    }
    if (picks.length === 0) return 'malformed'
    const h: SubjectHighlights =
      d.more === false
        ? { picks, base: clean(d.base), more: false }
        : { picks, base: clean(d.base) }
    if (Array.isArray(d.skip) && d.skip.length > 0) h.skip = d.skip as string[]
    if (d.edited !== undefined) {
      const e = d.edited as { t?: unknown; n?: unknown } | null
      if (
        !e ||
        typeof e.t !== 'string' ||
        !clean(e.t) ||
        typeof e.n !== 'number' ||
        !Number.isInteger(e.n) ||
        e.n < 0
      )
        return 'malformed'
      h.edited = { text: clean(e.t), cards: e.n }
    }
    return h
  } catch {
    return 'malformed'
  }
}

/** Pure: the subject the cards make: the highlights line, or the issue
 *  marker when none of the picked listings is left in the email. */
export function automaticSubject(html: string, h: SubjectHighlights): string {
  return abLine(html, h, h.more !== false, h.skip) ?? h.base
}

/** Pure: the subject the email calls for as it is now: the one written on
 *  the page when there is one, else the one the cards make. */
export function subjectFor(html: string, h: SubjectHighlights): string {
  return h.edited?.text ?? automaticSubject(html, h)
}

/** A subject that counts the email's other cards ("and 10 more"). */
const COUNTS_OTHERS_RE = /\b\d+ more\b/i

/** Pure: why a subject typed on the page can't be saved, or null. */
export function subjectEditRefusal(text: string): string | null {
  const t = clean(text)
  if (!t) return 'the subject can’t be empty'
  if (t.length > MAX_SUBJECT)
    return `the subject is ${t.length} characters, more than ${MAX_SUBJECT}`
  return null
}

/** Pure: the email with its subject rewritten on the page (`text`), or
 *  with that edit taken out again (null), so the subject is the one the
 *  cards make. Only the marker changes. Null when the email's subject
 *  isn't made from highlights or its marker can't be used; throws on a
 *  text subjectEditRefusal refuses. */
export function setSubjectEdit(
  html: string,
  text: string | null
): string | null {
  const h = subjectHighlightsOf(html)
  if (h == null || h === 'malformed') return null
  if (text !== null) {
    const why = subjectEditRefusal(text)
    if (why) throw new Error(why)
  }
  // The marker's own fields stay as the build wrote them.
  const m = SUBJECT_MARKER_RE.exec(html)!
  const d = JSON.parse(Buffer.from(m[1], 'base64').toString('utf8')) as Record<
    string,
    unknown
  >
  delete d.edited
  if (text !== null) d.edited = { t: clean(text), n: cardCount(html) }
  const marker = `<!--aisafety-subject:${Buffer.from(
    JSON.stringify(d),
    'utf8'
  ).toString('base64')}-->`
  return html.slice(0, m.index) + marker + html.slice(m.index + m[0].length)
}

/** What the page's Subject line needs: whether the subject was written
 *  there, and the one the cards make. Null for an email whose subject
 *  can't be edited (no highlights, or a marker that can't be used). */
export interface SubjectEdit {
  edited: boolean
  automatic: string
}

export function subjectEditOf(html: string): SubjectEdit | null {
  const h = subjectHighlightsOf(html)
  if (h == null || h === 'malformed') return null
  return { edited: h.edited != null, automatic: automaticSubject(html, h) }
}

/** Pure: whether two subjects read the same (ActiveCampaign may trim one). */
export function sameSubject(a: string, b: string): boolean {
  return clean(a) === clean(b)
}

/** Pure: the subject to save with an edit of the email (`html` = the email
 *  after the edit), or null to leave the subject alone: no highlights, a
 *  marker or a line the send checks refuse anyway, or a subject that
 *  already matches. */
export function subjectAfterEdit(current: string, html: string): string | null {
  const h = subjectHighlightsOf(html)
  if (h == null || h === 'malformed') return null
  const want = subjectFor(html, h)
  if (want.length > MAX_SUBJECT) return null
  return sameSubject(current, want) ? null : want
}

/** Pure: why this draft can't go out with the subject it has, for the send
 *  checks. Empty for an email whose subject isn't made from highlights. */
export function subjectProblems(subject: string, html: string): string[] {
  const h = subjectHighlightsOf(html)
  if (h == null) return []
  if (h === 'malformed')
    return [
      'the email’s note of its subject’s highlights is unreadable – rebuild the issue',
    ]
  if (h.edited) {
    // A subject written on the page: the cards no longer change it.
    const want = h.edited.text
    if (!sameSubject(subject, want))
      return [
        `the subject is “${clean(subject)}”, but the one written on this page is “${want}” – save the subject again`,
      ]
    const now = cardCount(html)
    if (COUNTS_OTHERS_RE.test(want) && now !== h.edited.cards)
      return [
        `the subject “${want}” was written when the email had ${h.edited.cards} ${h.edited.cards === 1 ? 'listing' : 'listings'}, and it now has ${now} – check its count, then save the subject again (or use the automatic subject)`,
      ]
    return []
  }
  const want = subjectFor(html, h)
  if (want.length > MAX_SUBJECT)
    return [
      `the subject would be ${want.length} characters, more than ${MAX_SUBJECT} – shorten the highlight labels and rebuild the issue`,
    ]
  if (!sameSubject(subject, want))
    return [
      `the subject is “${clean(subject)}”, but the listings in the email now make it “${want}” – rebuild the issue`,
    ]
  return []
}
