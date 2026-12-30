import { describe, expect, it } from 'vitest'
import {
  FOCUSES,
  GRANT_LABELS,
  GRANT_TOP,
  applicationLabel,
  countriesLabel,
  coversFocus,
  focusLabel,
  grantBars,
  grantOverlaps,
  grantRangeActive,
  grantRangeSummary,
  grantSizeLabel,
  groupByCountryRule,
  openToCountry,
  resolveApplicationStatus,
  whoCanApplyLabel,
} from './funding-meta'

describe('applicationLabel', () => {
  it('reads "on a rolling basis" for open funders with no deadline', () => {
    expect(applicationLabel('Applications open', null)).toBe(
      'Applications on a rolling basis'
    )
  })

  it('gives the deadline as day, short month and year for open funders with one', () => {
    expect(applicationLabel('Applications open', '2026-10-31')).toBe(
      'Applications close 31 Oct 2026'
    )
  })

  it('shows the other two statuses as they are', () => {
    expect(applicationLabel('Not currently accepting applications', null)).toBe(
      'Not currently accepting applications'
    )
    expect(applicationLabel('Invite only, no applications', null)).toBe(
      'Invite only, no applications'
    )
  })

  it('has nothing to show without a known status', () => {
    expect(applicationLabel('', null)).toBeNull()
    expect(applicationLabel('Maybe later', '2026-10-31')).toBeNull()
  })
})

describe('resolveApplicationStatus', () => {
  const open = 'Applications open'
  const closed = 'Not currently accepting applications'

  it('closes an open funder the day after its Deadline', () => {
    expect(resolveApplicationStatus(open, '2026-10-31', '2026-11-01')).toBe(
      closed
    )
    expect(
      applicationLabel(
        resolveApplicationStatus(open, '2026-10-31', '2026-11-01'),
        '2026-10-31'
      )
    ).toBe(closed)
  })

  it('keeps it open up to and including the closing day', () => {
    expect(resolveApplicationStatus(open, '2026-10-31', '2026-10-30')).toBe(
      open
    )
    expect(resolveApplicationStatus(open, '2026-10-31', '2026-10-31')).toBe(
      open
    )
  })

  it('leaves rolling funders and the other statuses alone', () => {
    expect(resolveApplicationStatus(open, null, '2030-01-01')).toBe(open)
    expect(
      resolveApplicationStatus(
        'Invite only, no applications',
        '2026-10-31',
        '2026-11-01'
      )
    ).toBe('Invite only, no applications')
    expect(resolveApplicationStatus('', '2026-10-31', '2026-11-01')).toBe('')
  })
})

describe('card lines', () => {
  it('lists who can apply in lowercase, in the order given', () => {
    expect(whoCanApplyLabel(['Nonprofits', 'Universities'])).toBe(
      'Who can apply: nonprofits, universities'
    )
    expect(whoCanApplyLabel([])).toBeNull()
  })

  it('lists the focus in lowercase, in the order given', () => {
    expect(focusLabel(['Technical', 'Field-building'])).toBe(
      'Focus: technical, field-building'
    )
    expect(focusLabel([])).toBeNull()
  })

  it('says "all" when a funder covers every focus', () => {
    expect(focusLabel([...FOCUSES])).toBe('Focus: all')
    expect(focusLabel(FOCUSES.slice(1))).toBe(
      'Focus: governance, field-building, communications, advocacy'
    )
  })

  it('keeps a funder with no Focus listed whatever is picked', () => {
    expect(coversFocus([], 'Field-building')).toBe(true)
    expect(coversFocus(['Technical'], 'Technical')).toBe(true)
    expect(coversFocus(['Technical'], 'Field-building')).toBe(false)
  })

  it("puts the funder's own wording after the label, or hides the line", () => {
    expect(grantSizeLabel('Up to £1m')).toBe('Grant size: Up to £1m')
    expect(grantSizeLabel('')).toBeNull()
  })
})

describe('countries', () => {
  const rules = (countries: string[], excludedCountries: string[] = []) => ({
    countries,
    excludedCountries,
  })
  const many = ['Chad', 'China', 'Cuba', 'India', 'Iran']

  it('keeps a funder that says nothing about countries for everyone', () => {
    expect(openToCountry(rules([]), 'Kenya')).toBe(true)
  })

  it('keeps a funder only for the countries it names, or for any', () => {
    expect(openToCountry(rules(['USA', 'UK']), 'UK')).toBe(true)
    expect(openToCountry(rules(['USA', 'UK']), 'Kenya')).toBe(false)
    expect(openToCountry(rules(['Any']), 'Kenya')).toBe(true)
  })

  it("hides a funder for the countries it can't fund", () => {
    expect(openToCountry(rules([], ['India', 'Russia']), 'India')).toBe(false)
    expect(openToCountry(rules(['Any'], ['India']), 'India')).toBe(false)
    expect(openToCountry(rules([], ['India', 'Russia']), 'Kenya')).toBe(true)
  })

  it('names up to three countries on the card', () => {
    expect(countriesLabel(rules(['USA', 'UK']), ['UK'])).toBe(
      'Countries: USA & UK'
    )
    expect(countriesLabel(rules(['Any'], ['India', 'Russia']), ['Kenya'])).toBe(
      'Countries: any except India & Russia'
    )
    expect(countriesLabel(rules(['Any']), ['Kenya'])).toBe('Countries: any')
    expect(countriesLabel(rules([]), ['Kenya'])).toBeNull()
  })

  it("sums up a longer list, naming the visitor's own country", () => {
    expect(countriesLabel(rules(many), ['India'])).toBe(
      'Countries: 5, including India'
    )
    expect(countriesLabel(rules([], many), ['Kenya'])).toBe(
      'Countries: most, including Kenya'
    )
    // Only the picked countries it accepts.
    expect(countriesLabel(rules([], many), ['Kenya', 'India', 'UK'])).toBe(
      'Countries: most, including Kenya & UK'
    )
    expect(
      countriesLabel(rules([], many), ['Kenya', 'UK', 'USA', 'Peru'])
    ).toBe('Countries: most')
  })

  it('puts funders that accept the country before those that say nothing', () => {
    const silent1 = { id: 'silent1', ...rules([]) }
    const any = { id: 'any', ...rules(['Any']) }
    const silent2 = { id: 'silent2', ...rules([]) }
    const most = { id: 'most', ...rules([], ['India']) }
    const groups = groupByCountryRule([silent1, any, silent2, most])
    expect(groups.map(g => g.funders.map(f => f.id))).toEqual([
      ['any', 'most'],
      ['silent1', 'silent2'],
    ])
    expect(groupByCountryRule([any]).map(g => g.label)).toEqual([
      "Funders that accept applicants from where you're based",
    ])
    expect(groupByCountryRule([])).toEqual([])
  })
})

describe('grant size slider', () => {
  it('labels every position, ending in "no upper limit"', () => {
    expect(GRANT_LABELS).toHaveLength(GRANT_TOP + 1)
    expect(GRANT_LABELS[0]).toBe('$0')
    expect(GRANT_LABELS[2]).toBe('$10k')
    expect(GRANT_LABELS[GRANT_TOP - 1]).toBe('$1m')
    expect(GRANT_LABELS[GRANT_TOP]).toBe('$1m+')
  })

  it('has eight sections, so eight bars', () => {
    expect(GRANT_TOP).toBe(8)
    expect(grantBars([])).toHaveLength(8)
  })

  it('matches funders whose grants reach into the range', () => {
    const foresight = { grantMinUsd: 30_000, grantMaxUsd: 100_000 }
    expect(grantOverlaps(foresight, 4, GRANT_TOP)).toBe(true) // $50k and up
    expect(grantOverlaps(foresight, 5, GRANT_TOP)).toBe(true) // $100k: its top
    expect(grantOverlaps(foresight, 6, GRANT_TOP)).toBe(false) // $250k and up
    expect(grantOverlaps(foresight, 0, 2)).toBe(false) // up to $10k
    expect(grantOverlaps(foresight, 0, 4)).toBe(true) // up to $50k
  })

  it('treats a missing minimum as $0 and a missing maximum as no limit', () => {
    expect(
      grantOverlaps({ grantMinUsd: null, grantMaxUsd: 20_000 }, 0, 1)
    ).toBe(true)
    expect(
      grantOverlaps({ grantMinUsd: 5_000, grantMaxUsd: null }, 7, GRANT_TOP)
    ).toBe(true)
  })

  it('keeps a funder with no stated size listed, but out of the bars', () => {
    const none = { grantMinUsd: null, grantMaxUsd: null }
    expect(grantOverlaps(none, 0, GRANT_TOP)).toBe(true)
    expect(grantOverlaps(none, 6, GRANT_TOP)).toBe(true)
    expect(grantOverlaps(none, 0, 1)).toBe(true)
    expect(grantBars([none]).every(count => count === 0)).toBe(true)
  })

  it('counts, for each stretch of the range, the funders reaching into it', () => {
    const bars = grantBars([
      { grantMinUsd: 30_000, grantMaxUsd: 100_000 },
      { grantMinUsd: 0, grantMaxUsd: 1_000_000 },
      { grantMinUsd: null, grantMaxUsd: null },
    ])
    expect(bars).toEqual([1, 1, 1, 2, 2, 2, 1, 1])
  })

  it('knows when the slider has been narrowed and says so in words', () => {
    expect(grantRangeActive(0, GRANT_TOP)).toBe(false)
    expect(grantRangeActive(1, GRANT_TOP)).toBe(true)
    expect(grantRangeActive(0, GRANT_TOP - 1)).toBe(true)
    expect(grantRangeSummary(0, GRANT_TOP)).toBe('')
    expect(grantRangeSummary(0, 5)).toBe('up to $100k')
    expect(grantRangeSummary(1, 5)).toBe('$5k – $100k')
    expect(grantRangeSummary(3, GRANT_TOP)).toBe('$25k+')
  })
})
