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

  Funding's subject names its picks and nothing else, with no "and N more"
  (Rob, 9 December 2026, on #29's "BlueDot's Short Timelines Fund,
  Corrigibility Research Fund, and 4 more": "it should just mention
  BlueDot and Corrigibility"; the 4 were mostly "Always open" funders,
  which are in every issue). render.py says so in the marker with
  `"more": false`; a marker without it (Events, Training, and any issue
  built before) keeps the count.
*/

import { abLine, type AbPick } from '@/lib/admin/newsletter-ab'

export const SUBJECT_MARKER_RE = /<!--aisafety-subject:([A-Za-z0-9+/=]+)-->/

export interface SubjectHighlights {
  picks: AbPick[]
  /** The issue marker ("Week 50, 2026"): the subject when no pick is left. */
  base: string
  /** false: the line names the picks alone, no "and N more" (Funding). */
  more?: false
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
    }
    if (
      d.v !== 1 ||
      typeof d.base !== 'string' ||
      !clean(d.base) ||
      !Array.isArray(d.picks) ||
      (d.more !== undefined && typeof d.more !== 'boolean')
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
    return d.more === false
      ? { picks, base: clean(d.base), more: false }
      : { picks, base: clean(d.base) }
  } catch {
    return 'malformed'
  }
}

/** Pure: the subject the email calls for as it is now: its highlights line,
 *  or the issue marker when none of the picked listings is left in it. */
export function subjectFor(html: string, h: SubjectHighlights): string {
  return abLine(html, h, h.more !== false) ?? h.base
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
