import { describe, expect, it } from 'vitest'
import { withEntry, type HistoryEntry, type HistoryRow } from './queue-history'
import {
  allChecked,
  checkedOf,
  COUNTED_LINE,
  isChecked,
  mergedEdits,
  NONE_CHECKED,
  teamDone,
  teamDoneFormula,
  teamEditOf,
  teamWord,
  withChecked,
  type TeamEdit,
} from './queue-team-done'

const at = (h: number) => new Date(Date.UTC(2026, 11, 30, h)).toISOString()
const line = (
  h: number,
  by: string | null,
  did: HistoryEntry['did'],
  more: Partial<HistoryEntry> = {}
): HistoryEntry => ({ at: at(h), by, did, ...more })
const row = (
  history: HistoryEntry[],
  more: Partial<HistoryRow> = {}
): HistoryRow => ({
  id: 'recROW00000000001',
  type: 'Add',
  source: 'Comb',
  status: 'Applied',
  decidedAt: at(1),
  declined: false,
  reviewAgainOn: null,
  written: [],
  proposed: [],
  history,
  ...more,
})
const done = (history: HistoryEntry[], more: Partial<HistoryRow> = {}) =>
  teamDone(row(history, more), 'Bryce')

describe('what the team did', () => {
  it('is a decision of theirs that stands', () => {
    expect(done([line(1, 'Rob', 'accept')])).toEqual({
      at: at(1),
      by: 'Rob',
      did: 'decided',
      fields: [],
    })
    expect(done([line(1, 'Rob', 'reject')], { status: 'Rejected' })?.did).toBe(
      'decided'
    )
    expect(
      done([line(1, 'Rob', 'later')], {
        status: 'Pending',
        decidedAt: null,
        reviewAgainOn: '2027-01-06',
      })?.did
    ).toBe('decided')
  })

  it('is not one of his, nor one he made on their suggestion', () => {
    expect(done([line(1, 'Bryce', 'accept')])).toBeNull()
    expect(
      done([
        line(0, 'Rob', 'suggest', { suggested: { by: 'Rob', did: 'accept' } }),
        line(1, 'Bryce', 'accept', { suggested: { by: 'Rob', did: 'accept' } }),
      ])
    ).toBeNull()
  })

  it('is not one with nobody on record, nor for a page that has no name', () => {
    expect(done([])).toBeNull()
    expect(done([line(1, null, 'accept')])).toBeNull()
    expect(teamDone(row([line(1, 'Rob', 'accept')]), null)).toBeNull()
  })

  it('is gone once he has undone or decided it', () => {
    const history = [
      line(1, 'Rob', 'accept'),
      line(2, 'Bryce', 'undo', { undid: 'accept' }),
    ]
    expect(done(history, { status: 'Pending', decidedAt: null })).toBeNull()
    expect(
      done([...history, line(3, 'Bryce', 'reject')], {
        status: 'Rejected',
        decidedAt: at(3),
      })
    ).toBeNull()
  })

  it('moves up when they change the listing afterwards', () => {
    expect(
      done([
        line(1, 'Rob', 'accept'),
        line(2, 'Rob', 'fix', { fields: ['Location'] }),
        line(3, 'Bryce', 'fix', { fields: ['Name'] }),
        line(4, 'Rob', 'fix', { fields: ['Location', 'the removal of Logo'] }),
      ])
    ).toEqual({
      at: at(4),
      by: 'Rob',
      did: 'decided',
      fields: ['Location', 'Logo'],
    })
  })

  it('is a change they made to a listing he published', () => {
    const history = [
      line(0, 'Rob', 'fix', { fields: ['Logo'] }),
      line(1, 'Bryce', 'accept'),
    ]
    // Before the decision he saw it.
    expect(done(history)).toBeNull()
    expect(
      done([...history, line(2, 'Rob', 'fix', { fields: ['Cost'] })])
    ).toEqual({ at: at(2), by: 'Rob', did: 'fixed', fields: ['Cost'] })
  })

  it('is an item they deleted', () => {
    expect(
      done([line(1, 'Rob', 'delete')], { status: 'Closed', decidedAt: null })
        ?.did
    ).toBe('deleted')
    expect(
      done([line(1, 'Bryce', 'delete')], { status: 'Closed', decidedAt: null })
    ).toBeNull()
  })

  it('is not a decision on a row closed since', () => {
    expect(
      done([line(1, 'Rob', 'accept')], { status: 'Closed', decidedAt: at(1) })
    ).toBeNull()
  })

  it('is a listing of his they took off the site, not one of their own', () => {
    const taken = (publisher: string) =>
      done(
        [
          line(1, publisher, 'accept'),
          line(2, 'Rob', 'undo', { undid: 'accept' }),
        ],
        { status: 'Pending', decidedAt: null }
      )
    expect(taken('Bryce')?.did).toBe('undone')
    expect(taken('Rob')).toBeNull()
  })
})

describe('the formula', () => {
  const formula = teamDoneFormula('fldHISTORY0000001', [
    'bryce@example.org',
    "od'd@example.org",
  ])
  /** What Airtable's REGEX_MATCH would say of a History field. */
  const lets = (history: string) =>
    new RegExp(COUNTED_LINE).test(
      history.replaceAll('"email":"bryce@example.org"', '')
    )

  it('leaves the owners out and is well formed', () => {
    expect(formula).toBe(
      "AND(IS_AFTER(LAST_MODIFIED_TIME({fldHISTORY0000001}),DATEADD(NOW(),-30,'day'))," +
        `REGEX_MATCH(SUBSTITUTE({fldHISTORY0000001}&'','"email":"bryce@example.org"',''),'${COUNTED_LINE}'))`
    )
  })

  it('finds a line as the site writes it', () => {
    const by = (email: string, did: HistoryEntry['did']) =>
      withEntry([], { at: at(1), by: 'Someone', did, email })
    for (const did of [
      'accept',
      'reject',
      'later',
      'delete',
      'undo',
      'fix',
    ] as const) {
      expect(lets(by('rob@example.org', did))).toBe(true)
      expect(lets(by('bryce@example.org', did))).toBe(false)
    }
    expect(lets(by('rob@example.org', 'suggest'))).toBe(false)
  })
})

describe('edits to a listing with no item', () => {
  const edit = (h: number, fields: string[], more: Partial<TeamEdit> = {}) => ({
    table: 'tblA',
    record: 'recA',
    name: 'Fund',
    page: '/funding',
    at: at(h),
    by: 'Rob',
    fields,
    ...more,
  })
  const day = (iso: string) => iso.slice(0, 10)

  it('are one line a day for each listing', () => {
    expect(
      mergedEdits(
        [
          edit(5, ['Cost']),
          edit(2, ['Name', 'Cost']),
          edit(3, ['Name'], { record: 'recB' }),
        ],
        day
      )
    ).toEqual([
      edit(5, ['Name', 'Cost']),
      edit(3, ['Name'], { record: 'recB' }),
    ])
  })

  it('are read back only when whole', () => {
    expect(teamEditOf(edit(1, ['Name']))).toEqual(edit(1, ['Name']))
    expect(teamEditOf(edit(1, []))).toBeNull()
    expect(teamEditOf({ ...edit(1, ['Name']), at: 'soon' })).toBeNull()
    expect(teamEditOf('x')).toBeNull()
  })
})

describe('what he has checked', () => {
  const a = { key: 'a', at: at(1) }
  const b = { key: 'b', at: at(2) }

  it('is what he opened, until they change it again', () => {
    const checked = withChecked(NONE_CHECKED, a)
    expect(isChecked(checked, a)).toBe(true)
    expect(isChecked(checked, b)).toBe(false)
    expect(isChecked(checked, { ...a, at: at(3) })).toBe(false)
  })

  it('is everything so far once he marks all', () => {
    const checked = allChecked(withChecked(NONE_CHECKED, a), [b, a])
    expect(isChecked(checked, a)).toBe(true)
    expect(isChecked(checked, b)).toBe(true)
    expect(isChecked(checked, { key: 'c', at: at(3) })).toBe(false)
    // An empty list never moves it back.
    expect(allChecked(checked, [])).toEqual(checked)
  })

  it('comes back from the browser, less what is too old to be listed', () => {
    const now = Date.parse(at(5))
    const old = { key: 'old', at: '2026-11-01T00:00:00.000Z' }
    const kept = withChecked(withChecked(NONE_CHECKED, a), old)
    expect(checkedOf(JSON.stringify(kept), now)).toEqual(
      withChecked(NONE_CHECKED, a)
    )
    for (const raw of [null, '', '{', '[]', '7', '{"ones":7,"upTo":"x"}']) {
      expect(checkedOf(raw, now)).toEqual(NONE_CHECKED)
    }
  })
})

describe('whose list it is', () => {
  it('names one person, or the team', () => {
    expect(teamWord(['Rob Grayson', 'Rob Grayson'])).toBe('Rob')
    expect(teamWord(['Rob Grayson', 'Sam'])).toBe('Team')
  })
})
