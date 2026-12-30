import { describe, expect, it } from 'vitest'
import {
  MAX_SUBJECT,
  sameSubject,
  setSubjectEdit,
  subjectAfterEdit,
  subjectEditOf,
  subjectEditRefusal,
  subjectFor,
  subjectHighlightsOf,
  subjectProblems,
  SUBJECT_MARKER_RE,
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

function card(key: string, group = 'g0'): string {
  return `<!--card:${group}:${key}--><table><tr><td>${key}</td></tr></table><!--/card-->`
}

function email(keys: string[], d: unknown = { v: 1, ...H }): string {
  return `<html><body>${keys.map(k => card(k)).join('')}${marker(d)}</body></html>`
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
      { v: 1, ...H, more: 'no' },
      { v: 1, ...H, skip: 'g2' },
      { v: 1, ...H, skip: ['Always open'] },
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

describe('Funding: the count is of the new and closing funders', () => {
  // #32 (Bryce, 30 December 2026): two picks, three more new funders and
  // two closing; the closed one and "Always open" don't count.
  const F = { ...H, base: 'Issue #32, 2026', skip: ['g2', 'g3'] }
  const funding = (news: string[], closing = ['recF', 'recG']) =>
    `<html><body>${[
      ...news.map(k => card(k)),
      ...closing.map(k => card(k, 'g1')),
      card('recH', 'g2'),
      ...['recI', 'recJ', 'recK'].map(k => card(k, 'g3')),
    ].join('')}${marker({ v: 1, ...F })}</body></html>`
  const FUNDING = funding(['recA', 'recB', 'recC', 'recD', 'recE'])
  const SUBJECT =
    'AI Safety Career Fair in SF, PauseAI in Parliament, and 5 more'

  it('counts the other new and closing funders only', () => {
    expect(subjectHighlightsOf(FUNDING)).toEqual(F)
    expect(subjectFor(FUNDING, F)).toBe(SUBJECT)
    expect(subjectProblems(SUBJECT, FUNDING)).toEqual([])
  })

  it('has no count when nothing else is new or closing', () => {
    expect(subjectFor(funding(['recA', 'recC'], []), F)).toBe(
      'AI Safety Career Fair in SF and PauseAI in Parliament'
    )
  })

  it('follows a new or closing funder taken out on the page, not the others', () => {
    expect(
      subjectAfterEdit(SUBJECT, funding(['recA', 'recB', 'recC', 'recD']))
    ).toBe('AI Safety Career Fair in SF, PauseAI in Parliament, and 4 more')
    expect(
      subjectAfterEdit(SUBJECT, FUNDING.replace(card('recF', 'g1'), ''))
    ).toBe('AI Safety Career Fair in SF, PauseAI in Parliament, and 4 more')
    for (const [key, group] of [
      ['recH', 'g2'],
      ['recK', 'g3'],
    ])
      expect(
        subjectAfterEdit(SUBJECT, FUNDING.replace(card(key, group), ''))
      ).toBeNull()
  })

  it('keeps the sections through a subject written on the page', () => {
    const mine = setSubjectEdit(FUNDING, 'Two new funders')!
    expect(subjectHighlightsOf(mine)).toMatchObject({ skip: F.skip })
    expect(setSubjectEdit(mine, null)).toBe(FUNDING)
  })
})

describe('Funding drafts built 9 to 30 December 2026: no count', () => {
  // #29 (Rob, 9 December 2026): two new funders picked, four other cards
  // (mostly "Always open"): the subject names the two and nothing else.
  const F = { ...H, base: 'Issue #29, 2026', more: false as const }
  const FUNDING = email(['recA', 'recB', 'recC', 'recD', 'recE', 'recF'], {
    v: 1,
    ...F,
  })

  it('reads "more": false from the marker, and only false', () => {
    expect(subjectHighlightsOf(FUNDING)).toEqual(F)
    expect(
      subjectHighlightsOf(email(['recA'], { v: 1, ...H, more: true }))
    ).toEqual(H)
  })

  it('leaves the count off the line', () => {
    expect(subjectFor(FUNDING, F)).toBe(
      'AI Safety Career Fair in SF and PauseAI in Parliament'
    )
    expect(
      subjectProblems(
        'AI Safety Career Fair in SF and PauseAI in Parliament',
        FUNDING
      )
    ).toEqual([])
    expect(
      subjectProblems(
        'AI Safety Career Fair in SF, PauseAI in Parliament, and 4 more',
        FUNDING
      )
    ).toHaveLength(1)
  })

  it('follows a card taken out or moved on the page', () => {
    const before = 'AI Safety Career Fair in SF and PauseAI in Parliament'
    expect(
      subjectAfterEdit(before, email(['recA', 'recB', 'recD'], { v: 1, ...F }))
    ).toBe('AI Safety Career Fair in SF')
    expect(
      subjectAfterEdit(before, email(['recB', 'recD'], { v: 1, ...F }))
    ).toBe('Issue #29, 2026')
    expect(subjectAfterEdit(before, FUNDING)).toBeNull()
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

describe('a subject rewritten on the page', () => {
  const MINE = 'PauseAI goes to Parliament, plus a career fair in SF'
  const edited = setSubjectEdit(HTML, `  ${MINE}  `)!

  it('is kept in the marker, with the cards the email held then', () => {
    expect(subjectHighlightsOf(edited)).toEqual({
      ...H,
      edited: { text: MINE, cards: 4 },
    })
    // Nothing else in the email moves, and the build's own fields stay.
    expect(edited.replace(SUBJECT_MARKER_RE, '')).toBe(
      HTML.replace(SUBJECT_MARKER_RE, '')
    )
    const funding = setSubjectEdit(
      email(['recA', 'recB'], { v: 1, ...H, more: false }),
      MINE
    )!
    expect(subjectHighlightsOf(funding)).toMatchObject({ more: false })
  })

  it('is the subject the email calls for, whatever the cards do', () => {
    expect(subjectAfterEdit(LINE, edited)).toBe(MINE)
    expect(subjectAfterEdit(MINE, edited)).toBeNull()
    expect(subjectProblems(MINE, edited)).toEqual([])
    // A card taken out: the automatic line would change, this one doesn't.
    const fewer = edited.replace(card('recB'), '')
    expect(subjectAfterEdit(MINE, fewer)).toBeNull()
    expect(subjectProblems(MINE, fewer)).toEqual([])
    expect(subjectEditOf(fewer)).toEqual({
      edited: true,
      automatic:
        'AI Safety Career Fair in SF, PauseAI in Parliament, and 1 more',
    })
  })

  it('blocks the send when the subject in ActiveCampaign is another one', () => {
    expect(subjectProblems(LINE, edited)).toEqual([
      `the subject is “${LINE}”, but the one written on this page is “${MINE}” – save the subject again`,
    ])
  })

  it('blocks a written count once the email holds a different number of cards', () => {
    const counted = setSubjectEdit(HTML, 'PauseAI in Parliament and 3 more')!
    expect(
      subjectProblems('PauseAI in Parliament and 3 more', counted)
    ).toEqual([])
    const fewer = counted.replace(card('recB'), '')
    expect(subjectProblems('PauseAI in Parliament and 3 more', fewer)).toEqual([
      'the subject “PauseAI in Parliament and 3 more” was written when the email had 4 listings, and it now has 3 – check its count, then save the subject again (or use the automatic subject)',
    ])
    // Saved again (same words or new ones), it counts from now.
    const again = setSubjectEdit(fewer, 'PauseAI in Parliament and 2 more')!
    expect(subjectProblems('PauseAI in Parliament and 2 more', again)).toEqual(
      []
    )
  })

  it('comes out again, and the cards make the subject as before', () => {
    const back = setSubjectEdit(edited, null)!
    expect(back).toBe(HTML)
    expect(subjectEditOf(back)).toEqual({ edited: false, automatic: LINE })
    expect(subjectAfterEdit(MINE, back)).toBe(LINE)
  })

  it('refuses an empty subject and one too long', () => {
    expect(subjectEditRefusal('   ')).toBe('the subject can’t be empty')
    expect(subjectEditRefusal('x'.repeat(MAX_SUBJECT))).toBeNull()
    expect(subjectEditRefusal('x'.repeat(MAX_SUBJECT + 1))).toMatch(
      new RegExp(`more than ${MAX_SUBJECT}`)
    )
    expect(() => setSubjectEdit(HTML, ' ')).toThrow(/can’t be empty/)
  })

  it('is not offered where the subject isn’t made from highlights', () => {
    expect(setSubjectEdit(card('recA'), MINE)).toBeNull()
    expect(subjectEditOf(card('recA'))).toBeNull()
    const bad = email(['recA'], { v: 1, picks: [], base: 'x' })
    expect(setSubjectEdit(bad, MINE)).toBeNull()
    expect(subjectEditOf(bad)).toBeNull()
  })

  it('calls an edit it can’t read malformed', () => {
    for (const e of ['text', { t: '', n: 1 }, { t: 'x' }, { t: 'x', n: 1.5 }])
      expect(
        subjectHighlightsOf(email(['recA'], { v: 1, ...H, edited: e }))
      ).toBe('malformed')
  })
})
