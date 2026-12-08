import { describe, expect, it } from 'vitest'
import {
  MAX_SUBJECT,
  sameSubject,
  subjectAfterEdit,
  subjectFor,
  subjectHighlightsOf,
  subjectProblems,
  type SubjectHighlights,
} from './newsletter-subject'

// The marker ~/Newsletter/render.py subject_marker() writes
// (tests/test_highlights.py uses the same picks).
function marker(d: unknown): string {
  return `<!--aisafety-subject:${Buffer.from(JSON.stringify(d)).toString('base64')}-->`
}

const H: SubjectHighlights = {
  picks: [
    { k: 'recC', t: 'PauseAI in Parliament' },
    { k: 'recA', t: 'AI Safety Career Fair in SF' },
  ],
  base: 'Week 50, 2026',
}

function card(key: string): string {
  return `<!--card:g0:${key}--><table><tr><td>${key}</td></tr></table><!--/card-->`
}

function email(keys: string[], d: unknown = { v: 1, ...H }): string {
  return `<html><body>${keys.map(card).join('')}${marker(d)}</body></html>`
}

const HTML = email(['recA', 'recB', 'recC', 'recD'])
const LINE = 'AI Safety Career Fair in SF, PauseAI in Parliament, and 2 more'

describe('subjectHighlightsOf', () => {
  it('reads the marker', () => {
    expect(subjectHighlightsOf(HTML)).toEqual(H)
  })

  it('is null for an email whose subject isn’t made from highlights', () => {
    expect(subjectHighlightsOf('<html><body>an alert</body></html>')).toBeNull()
  })

  it('calls a marker it can’t use malformed', () => {
    expect(subjectHighlightsOf('<!--aisafety-subject:bm90IGpzb24=-->')).toBe(
      'malformed'
    )
    for (const d of [
      { v: 2, ...H },
      { v: 1, picks: [], base: H.base },
      { v: 1, picks: H.picks },
      { v: 1, picks: H.picks, base: ' ' },
      { v: 1, picks: [{ k: 'recA', t: ' ' }], base: H.base },
      { v: 1, picks: 'recA', base: H.base },
    ])
      expect(subjectHighlightsOf(marker(d))).toBe('malformed')
  })

  it('tidies the spaces in a label', () => {
    const h = subjectHighlightsOf(
      marker({
        v: 1,
        picks: [{ k: 'recA', t: ' Career  Fair\n in SF ' }],
        base: ' Week 50, 2026 ',
      })
    )
    expect(h).toEqual({
      picks: [{ k: 'recA', t: 'Career Fair in SF' }],
      base: 'Week 50, 2026',
    })
  })
})

describe('subjectFor', () => {
  it('is the highlights line, in the email’s order, with the others counted', () => {
    expect(subjectFor(HTML, H)).toBe(LINE)
    expect(subjectFor(email(['recC', 'recA']), H)).toBe(
      'PauseAI in Parliament and AI Safety Career Fair in SF'
    )
  })

  it('is the issue marker when none of the picked listings is left', () => {
    expect(subjectFor(email(['recB', 'recD']), H)).toBe('Week 50, 2026')
  })
})

describe('subjectAfterEdit', () => {
  it('is null while the subject matches the email', () => {
    expect(subjectAfterEdit(LINE, HTML)).toBeNull()
    expect(subjectAfterEdit(` ${LINE} `, HTML)).toBeNull()
  })

  it('is the new line once a card has gone or moved', () => {
    expect(subjectAfterEdit(LINE, email(['recA', 'recB', 'recD']))).toBe(
      'AI Safety Career Fair in SF and 2 more'
    )
    expect(subjectAfterEdit(LINE, email(['recC', 'recB', 'recA']))).toBe(
      'PauseAI in Parliament, AI Safety Career Fair in SF, and 1 more'
    )
    expect(subjectAfterEdit(LINE, email(['recB']))).toBe('Week 50, 2026')
  })

  it('leaves alone an email without highlights, or with a marker it can’t use', () => {
    expect(
      subjectAfterEdit('Tarbell closes on Friday', card('recA'))
    ).toBeNull()
    expect(
      subjectAfterEdit(LINE, email(['recA'], { v: 1, picks: [], base: 'x' }))
    ).toBeNull()
  })

  it('never writes a line too long to be a subject', () => {
    const long = {
      v: 1,
      picks: [{ k: 'recA', t: 'x'.repeat(160) }],
      base: 'Week 50, 2026',
    }
    expect(subjectAfterEdit('Week 50, 2026', email(['recA'], long))).toBeNull()
  })
})

describe('subjectProblems', () => {
  it('has none for a subject that matches, or an email without highlights', () => {
    expect(subjectProblems(LINE, HTML)).toEqual([])
    expect(subjectProblems('Week 50, 2026', email(['recB']))).toEqual([])
    expect(subjectProblems('Anything', card('recA'))).toEqual([])
  })

  it('names both subjects when they differ', () => {
    expect(subjectProblems('Week 50, 2026', HTML)).toEqual([
      `the subject is “Week 50, 2026”, but the listings in the email now make it “${LINE}” – rebuild the issue`,
    ])
  })

  it('refuses an unreadable marker and a line too long', () => {
    expect(
      subjectProblems(LINE, email(['recA'], { v: 1, picks: [], base: 'x' }))[0]
    ).toMatch(/unreadable – rebuild the issue/)
    const long = {
      v: 1,
      picks: [{ k: 'recA', t: 'x'.repeat(160) }],
      base: 'Week 50, 2026',
    }
    expect(subjectProblems('x', email(['recA'], long))[0]).toMatch(
      new RegExp(`more than ${MAX_SUBJECT}`)
    )
  })
})

describe('sameSubject', () => {
  it('ignores spaces ActiveCampaign may trim, nothing else', () => {
    expect(sameSubject('A,  B ', 'A, B')).toBe(true)
    expect(sameSubject('A, B', 'A, b')).toBe(false)
  })
})
