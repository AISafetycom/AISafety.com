import { describe, expect, it } from 'vitest'
import {
  cleanLink,
  LISTING_FIELDS as F,
  listingValues,
  parseCardDate,
  parseEventDates,
  siteRowOf,
} from './newsletter-site-rows'
import {
  applicationLabel,
  grantSizeLabel,
  whoCanApplyLabel,
} from '@/lib/funding-meta'

/* "Use this … on the site too" for every line the site's listing shows
   (Rob, 9 Dec 2026). */

const fields = (r: ReturnType<typeof listingValues>) =>
  'fields' in r ? r.fields : r

describe('siteRowOf', () => {
  it('knows each line of a funder’s card', () => {
    const row = (label: string) =>
      siteRowOf('funding', { name: 'b0', label, value: 'x' })
    expect(row('Accepting applications')).toBe('status')
    expect(row('Who can apply')).toBe('who')
    expect(row('Grant size')).toBe('grant')
    expect(row('Type')).toBeNull()
  })

  it('has no way back for an event’s time or a training program’s dates', () => {
    expect(
      siteRowOf('events', { name: 'm1', label: 'Time', value: '18:00' })
    ).toBeNull()
    expect(
      siteRowOf('training', {
        name: 'm1',
        label: 'Dates',
        value: '9 days · Starts 12 Oct 2026',
      })
    ).toBeNull()
    expect(
      siteRowOf('events', { name: 'm1', label: 'Dates', value: '4 Dec 2026' })
    ).toBe('dates')
  })

  it('tells a training card’s Focus row from a detail line', () => {
    expect(
      siteRowOf('training', {
        name: 'b3',
        label: 'Detail',
        value: 'Focus: technical',
      })
    ).toBe('focus')
    expect(
      siteRowOf('funding', {
        name: 'b3',
        label: 'Detail',
        value: 'Focus: technical',
      })
    ).toBeNull()
  })

  it('always knows the title and the description', () => {
    for (const kind of ['events', 'training', 'funding'] as const) {
      expect(
        siteRowOf(kind, { name: 'title', label: 'Title', value: 'x' })
      ).toBe('title')
      expect(
        siteRowOf(kind, { name: 'desc', label: 'Description', value: 'x' })
      ).toBe('desc')
    }
  })
})

describe('parseCardDate / parseEventDates', () => {
  it('reads the site’s date format', () => {
    expect(parseCardDate('31 Dec 2026')).toBe('2026-12-31')
    expect(parseCardDate('4 September 2026')).toBe('2026-09-04')
    expect(parseCardDate('4 Sept 2026')).toBe('2026-09-04')
    expect(parseCardDate('31 Feb 2026')).toBeNull()
    expect(parseCardDate('Dec 31, 2026')).toBeNull()
  })

  it('reads every event date line the site writes', () => {
    expect(parseEventDates('4 Dec 2026')).toEqual({
      start: '2026-12-04',
      end: null,
    })
    expect(parseEventDates('4 – 6 Dec 2026')).toEqual({
      start: '2026-12-04',
      end: '2026-12-06',
    })
    expect(parseEventDates('28 Nov – 2 Dec 2026')).toEqual({
      start: '2026-11-28',
      end: '2026-12-02',
    })
    expect(parseEventDates('30 Dec 2026 – 2 Jan 2027')).toEqual({
      start: '2026-12-30',
      end: '2027-01-02',
    })
    expect(parseEventDates('4-6 Dec 2026')).toEqual({
      start: '2026-12-04',
      end: '2026-12-06',
    })
  })

  it('refuses dates that run backwards or aren’t dates', () => {
    expect(parseEventDates('6 – 4 Dec 2026')).toBeNull()
    expect(parseEventDates('early December')).toBeNull()
  })
})

describe('cleanLink', () => {
  it('takes a link with or without its scheme, without tracking tags', () => {
    expect(cleanLink('corrigibilityresearch.org/fund/')).toBe(
      'https://corrigibilityresearch.org/fund/'
    )
    expect(
      cleanLink(
        'https://bluedot.org/grants/stof?utm_source=aisafety.com&utm_medium=email&ref=x'
      )
    ).toBe('https://bluedot.org/grants/stof?ref=x')
  })

  it('refuses what isn’t a web address', () => {
    expect(cleanLink('not a link')).toBeNull()
    expect(cleanLink('mailto:someone@example.org')).toBeNull()
    expect(cleanLink('javascript:alert(1)')).toBeNull()
    expect(cleanLink('localhost')).toBeNull()
  })
})

describe('listingValues: funding', () => {
  it('reads a status line back into Application status and Deadline', () => {
    expect(
      fields(
        listingValues('funding', 'status', 'Applications close 31 Dec 2026')
      )
    ).toEqual({
      [F.funding.applicationStatus]: 'Applications open',
      [F.funding.deadline]: '2026-12-31',
    })
    expect(
      fields(
        listingValues('funding', 'status', 'Applications on a rolling basis')
      )
    ).toEqual({
      [F.funding.applicationStatus]: 'Applications open',
      [F.funding.deadline]: null,
    })
    expect(
      fields(
        listingValues(
          'funding',
          'status',
          'not currently accepting applications'
        )
      )
    ).toEqual({
      [F.funding.applicationStatus]: 'Not currently accepting applications',
    })
    expect('error' in listingValues('funding', 'status', 'Closes soon')).toBe(
      true
    )
  })

  it('gives back what the site’s card would show', () => {
    // Round trip: the site's own wording of a value reads back to that value.
    const status = applicationLabel('Applications open', '2027-01-31') ?? ''
    expect(fields(listingValues('funding', 'status', status))).toMatchObject({
      [F.funding.deadline]: '2027-01-31',
    })
    const who = whoCanApplyLabel(['Individuals', 'For-profits']) ?? ''
    expect(fields(listingValues('funding', 'who', who))).toEqual({
      [F.funding.whoCanApply]: ['Individuals', 'For-profits'],
    })
    const grant = grantSizeLabel('Typically $5k – $35k') ?? ''
    expect(fields(listingValues('funding', 'grant', grant))).toEqual({
      [F.funding.grantSize]: 'Typically $5k – $35k',
    })
  })

  it('takes only Who can apply options Airtable has, in the field’s order', () => {
    expect(
      fields(listingValues('funding', 'who', 'universities & individuals'))
    ).toEqual({ [F.funding.whoCanApply]: ['Individuals', 'Universities'] })
    const refused = listingValues(
      'funding',
      'who',
      'Who can apply: governments'
    )
    expect('error' in refused && refused.error).toMatch(/governments/)
  })

  it('says the grant size filter’s amounts weren’t changed', () => {
    const r = listingValues('funding', 'grant', 'Up to $50k')
    expect('note' in r && r.note).toMatch(/Grant min/)
  })

  it('refuses a line a funder’s listing doesn’t have', () => {
    expect('error' in listingValues('funding', 'host', 'By MIRI')).toBe(true)
  })
})

describe('listingValues: events', () => {
  it('reads the location with its mode', () => {
    expect(fields(listingValues('events', 'place', 'Online'))).toEqual({
      [F.events.mode]: 'Online',
    })
    expect(
      fields(listingValues('events', 'place', 'Online & Oxford, UK'))
    ).toEqual({
      [F.events.mode]: 'Hybrid',
      [F.events.location]: 'Oxford, UK',
    })
    expect(fields(listingValues('events', 'place', 'Berkeley, USA'))).toEqual({
      [F.events.mode]: 'In person',
      [F.events.location]: 'Berkeley, USA',
    })
  })

  it('takes rough dates, and swaps them for exact ones either way', () => {
    expect(fields(listingValues('events', 'dates', 'May 2027'))).toEqual({
      [F.events.datesApprox]: 'May 2027',
    })
    expect(
      fields(
        listingValues('events', 'dates', 'early June 2027', {
          [F.events.startDate]: '2027-06-04',
          [F.events.endDate]: '2027-06-06',
        })
      )
    ).toEqual({
      [F.events.datesApprox]: 'early June 2027',
      [F.events.startDate]: null,
      [F.events.endDate]: null,
    })
    expect(
      fields(
        listingValues('events', 'dates', '14 – 16 May 2027', {
          [F.events.datesApprox]: 'May 2027',
        })
      )
    ).toEqual({
      [F.events.startDate]: '2027-05-14',
      [F.events.endDate]: '2027-05-16',
      [F.events.datesApprox]: null,
    })
  })

  it('refuses dates it can’t place, and a mistyped exact date', () => {
    for (const text of [
      'soon',
      'May',
      '2027',
      '31 Feb 2027',
      '14 to 16 May 2027',
    ])
      expect('error' in listingValues('events', 'dates', text)).toBe(true)
  })

  it('reads the dates, host, cost and deadline lines', () => {
    expect(fields(listingValues('events', 'dates', '4 – 6 Dec 2026'))).toEqual({
      [F.events.startDate]: '2026-12-04',
      [F.events.endDate]: '2026-12-06',
    })
    expect(
      fields(listingValues('events', 'host', 'By AI Safety Tokyo'))
    ).toEqual({
      [F.events.host]: 'AI Safety Tokyo',
    })
    expect(
      fields(listingValues('events', 'cost', 'free (assistance available)'))
    ).toEqual({
      [F.events.cost]: 'Free (assistance available)',
    })
    expect(
      fields(listingValues('events', 'apply', 'Register by 1 Dec 2026'))
    ).toEqual({
      [F.events.deadlineType]: 'Register',
      [F.events.deadline]: '2026-12-01',
      [F.events.notYetOpen]: false,
    })
    expect(
      fields(listingValues('events', 'apply', 'Applications not yet open'))
    ).toEqual({
      [F.events.deadlineType]: 'Apply',
      [F.events.notYetOpen]: true,
    })
  })

  it('refuses “closed”, which the site works out from the deadline', () => {
    const r = listingValues('events', 'apply', 'Applications closed')
    expect('error' in r && r.error).toMatch(/by itself/)
  })
})

describe('listingValues: training', () => {
  it('keeps the mode unless the program was online', () => {
    expect(
      fields(
        listingValues('training', 'place', 'London, UK', {
          [F.training.mode]: 'Hybrid',
        })
      )
    ).toEqual({ [F.training.location]: 'London, UK' })
    expect(
      fields(
        listingValues('training', 'place', 'London, UK', {
          [F.training.mode]: 'Online',
        })
      )
    ).toEqual({
      [F.training.location]: 'London, UK',
      [F.training.mode]: 'In person',
    })
  })

  it('takes only the options Airtable has', () => {
    expect(
      fields(listingValues('training', 'stipend', 'Stipend included'))
    ).toEqual({
      [F.training.stipend]: 'Stipend included',
    })
    expect(fields(listingValues('training', 'hours', 'part time'))).toEqual({
      [F.training.timeCommitment]: 'Part-time',
    })
    expect(
      fields(listingValues('training', 'entry', 'Entry bar: medium'))
    ).toEqual({
      [F.training.entryBar]: 'Mid',
    })
    expect(
      fields(listingValues('training', 'focus', 'Focus: technical, governance'))
    ).toEqual({
      [F.training.focus]: ['Technical', 'Governance'],
    })
    expect(
      'error' in listingValues('training', 'stipend', '$2,000 a month')
    ).toBe(true)
  })

  it('reads the deadline line', () => {
    expect(
      fields(listingValues('training', 'apply', 'Apply by 5 Jan 2027'))
    ).toEqual({
      [F.training.deadline]: '2027-01-05',
      [F.training.notYetOpen]: false,
    })
  })
})

describe('listingValues: every table', () => {
  it('writes the title, description and a clean link', () => {
    expect(
      fields(listingValues('training', 'title', '  AGI  Strategy '))
    ).toEqual({
      [F.training.name]: 'AGI Strategy',
    })
    expect(
      fields(
        listingValues(
          'funding',
          'link',
          'https://corrigibilityresearch.org/fund/?utm_source=aisafety.com&utm_medium=email'
        )
      )
    ).toEqual({ [F.funding.url]: 'https://corrigibilityresearch.org/fund/' })
    expect('error' in listingValues('events', 'link', 'not a link')).toBe(true)
  })

  it('refuses empty text', () => {
    expect('error' in listingValues('events', 'host', '   ')).toBe(true)
  })
})
