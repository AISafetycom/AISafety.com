import { describe, expect, it, vi } from 'vitest'

// The module reads Airtable and ActiveCampaign through these; the tests here
// cover only its pure part, so the clients are stand-ins.
vi.mock('./airtable', () => ({
  airtableRequest: vi.fn(),
  listAll: vi.fn(),
  isRecordId: (id: string) => /^rec[A-Za-z0-9]{14}$/.test(id),
}))
vi.mock('next/cache', () => ({
  revalidateTag: vi.fn(),
  revalidatePath: vi.fn(),
  unstable_cache: (fn: unknown) => fn,
}))
vi.mock('./session', () => ({ sealToken: vi.fn() }))
vi.mock('@/lib/assistant/catalog', () => ({ getCatalog: vi.fn() }))

import type { CardProps } from '@/components/ListingCard'
import { eventCardProps } from '@/app/events/card'
import { funderCardProps } from '@/app/funding/card'
import { trainingCardProps } from '@/app/training/card'
import type { EventListing } from '@/lib/data/events'
import type { Funder } from '@/lib/data/funding'
import type { TrainingProgram } from '@/lib/data/training'
import { APPLICATION_STATUSES } from '@/lib/funding-meta'
import {
  cardGroups,
  setFieldsHtml,
  slotIcon,
  type CardGroup,
  type CardInfo,
} from './newsletter'
import siteCardEdit from './__fixtures__/newsletter-site-card-edit.json'
import {
  compareCard,
  listingAlerts,
  openBroomItems,
  siteFields,
} from './newsletter-changes'
import type { QueueItem } from './queue'

const TEST_BENCH = 'rec2JS6gVoqxklH4e'
const COMMONS = 'recNlOQIbagPMQrij'
const EVENTS = 'tblXbN9swwldwq8f7'
const FUNDING = 'tblzMTLDZWZKqTxrq'
const CORRIGIBILITY = 'recMjI8b5pKstyGHP'

/** Week 41's Test Bench #1 card as the email carried it (built 8 Oct 2026). */
function testBenchCard(
  date = '17 Oct 2026',
  deadline = '16 Oct 2026'
): CardInfo {
  return {
    key: TEST_BENCH,
    title: 'Test Bench #1 – AI Safety Build Club',
    logo: null,
    fit: null,
    pipelineFit: null,
    note: null,
    pipelineNote: null,
    site: false,
    link: null,
    slots: [],
    fields: [
      {
        name: 'title',
        label: 'Title',
        value: 'Test Bench #1 – AI Safety Build Club',
        original: null,
        hasLink: false,
        icon: null,
        added: false,
        site: null,
      },
      {
        name: 'm0',
        label: 'Location',
        value: 'Paris, France',
        original: null,
        hasLink: false,
        icon: 'pin',
        added: false,
        site: null,
      },
      {
        name: 'm1',
        label: 'Dates',
        value: date,
        original: null,
        hasLink: false,
        icon: 'calendar',
        added: false,
        site: null,
      },
      {
        name: 'desc',
        label: 'Description',
        value: 'Short hands-on demo.',
        original: null,
        hasLink: false,
        icon: null,
        added: false,
        site: null,
      },
      {
        name: 'b0',
        label: 'Host',
        value: 'By Nouvelle Machine',
        original: null,
        hasLink: false,
        icon: 'person',
        added: false,
        site: null,
      },
      {
        name: 'b1',
        label: 'Cost',
        value: 'Free',
        original: null,
        hasLink: false,
        icon: 'tag',
        added: false,
        site: null,
      },
      {
        name: 'b2',
        label: 'Deadline',
        value: `Register by ${deadline}`,
        original: null,
        hasLink: false,
        icon: 'paper',
        added: false,
        site: null,
      },
    ],
  }
}

function testBenchListing(over: Partial<EventListing> = {}): EventListing {
  return {
    url: 'https://luma.com/6gzxitmx',
    name: 'Test Bench #1 – AI Safety Build Club',
    description: 'Short hands-on\n demo.',
    logo: null,
    type: ['Workshop'],
    mode: 'In person',
    location: 'Paris, France',
    startDate: '2026-10-18',
    endDate: '2026-10-18',
    startTime: null,
    endTime: null,
    host: 'Nouvelle Machine',
    cost: ['Free'],
    deadlineType: 'Register',
    applicationsClose: '2026-10-18',
    applicationStatus: 'Open',
    notYetOpen: false,
    ...over,
  } as unknown as EventListing
}

/** Corrigibility Research Fund as the site maps it (funderFromRecord),
 *  matching the card in the site-card fixture's Funding issue. */
function corrigibility(over: Partial<Funder> = {}): Funder {
  return {
    id: CORRIGIBILITY,
    dateAdded: null,
    lastModified: null,
    name: 'Corrigibility Research Fund',
    description: 'Awards grants and prizes for corrigibility research.',
    logo: null,
    type: 'Fund',
    recipientType: '',
    acceptingApplications: 'Applications close 31 October 2026',
    applicationStatus: 'Applications open',
    deadline: '2026-10-31',
    whoCanApply: ['Individuals', 'Nonprofits'],
    focus: [],
    countries: [],
    excludedCountries: [],
    grantSize: 'Typically $5k – $35k',
    grantMinUsd: 5000,
    grantMaxUsd: 35000,
    url: 'https://corrigibilityresearch.org/',
    featured: null,
    featuredTagline: null,
    ...over,
  }
}

/** The Funding issue drawn by the site's funderCardProps (render.py, 28 Oct
 *  2026), as the admin page reads it. */
function fundingGroups(): CardGroup[] {
  return cardGroups(siteCardEdit.funding.input)!
}

function broomRow(over: Partial<QueueItem> = {}): QueueItem {
  return {
    id: 'rec7yUPueXjt3xMG3',
    source: 'Broom',
    type: 'Change',
    status: 'Pending',
    verdict: 'Fix',
    targetTable: EVENTS,
    targetRecord: TEST_BENCH,
    changes: [{ field: 'Start date', from: '2026-10-17', to: '2026-10-18' }],
    reasons: ['Luma now shows Sunday 18 October.'],
    ...over,
  } as unknown as QueueItem
}

describe('siteFields', () => {
  it('numbers the lines as the email does, dropping empty rows first', () => {
    const p: CardProps = {
      href: '#',
      name: ' DISPATCH  – AI Safety Comms Fellowship',
      description: '',
      logo: null,
      tags: [],
      titleMeta: [
        { icon: '/images/icons/computer.svg', label: null, value: 'Online' },
        { icon: '/images/icons/calendar.svg', label: null, value: '' },
        {
          icon: '/images/icons/calendar.svg',
          label: null,
          value: '6 weeks · Starts 19 Oct 2026',
        },
      ],
      meta: [
        {
          icon: '/images/icons/paper.svg',
          label: null,
          value: 'Apply by 17 Oct 2026',
        },
      ],
    }
    expect(siteFields(p)).toEqual([
      {
        name: 'title',
        icon: null,
        value: 'DISPATCH – AI Safety Comms Fellowship',
      },
      { name: 'm0', icon: 'computer', value: 'Online' },
      { name: 'm1', icon: 'calendar', value: '6 weeks · Starts 19 Oct 2026' },
      { name: 'b0', icon: 'paper', value: 'Apply by 17 Oct 2026' },
    ])
  })

  it('gives a funder’s status, Who can apply and Grant size rows', () => {
    expect(siteFields(funderCardProps(corrigibility()))).toEqual([
      { name: 'title', icon: null, value: 'Corrigibility Research Fund' },
      {
        name: 'desc',
        icon: null,
        value: 'Awards grants and prizes for corrigibility research.',
      },
      {
        name: 'b0',
        icon: 'form-check',
        value: 'Applications close 31 Oct 2026',
      },
      {
        name: 'b1',
        icon: 'team',
        value: 'Who can apply: individuals, nonprofits',
      },
      {
        name: 'b2',
        icon: 'grant-size',
        value: 'Grant size: Typically $5k – $35k',
      },
    ])
    // No grant size: no row, as on the site.
    expect(
      siteFields(funderCardProps(corrigibility({ grantSize: '' }))).map(
        f => f.name
      )
    ).toEqual(['title', 'desc', 'b0', 'b1'])
  })

  it('matches the fields of a Funding card the site drew', () => {
    const card = fundingGroups()[0].cards[0]
    expect(card.site).toBe(true)
    expect(
      card.fields.map(f => ({ name: f.name, icon: f.icon, value: f.value }))
    ).toEqual(siteFields(funderCardProps(corrigibility())))
  })
})

describe('compareCard', () => {
  const site = (over: Partial<CardProps> = {}) =>
    siteFields({
      href: '#',
      name: 'Test Bench #1 – AI Safety Build Club',
      description: 'Short hands-on demo.',
      logo: null,
      tags: [],
      titleMeta: [
        { icon: '/images/icons/pin.svg', label: null, value: 'Paris, France' },
        {
          icon: '/images/icons/calendar.svg',
          label: null,
          value: '18 Oct 2026',
        },
      ],
      meta: [
        {
          icon: '/images/icons/person.svg',
          label: null,
          value: 'By Nouvelle Machine',
        },
        { icon: '/images/icons/tag.svg', label: null, value: 'Free' },
        {
          icon: '/images/icons/paper.svg',
          label: null,
          value: 'Register by 18 Oct 2026',
        },
      ],
      ...over,
    })

  it('finds the lines the organizer changed (week 41: Test Bench moved a day)', () => {
    const r = compareCard(testBenchCard(), site())
    expect(r.updatable).toBe(true)
    expect(r.changes).toEqual([
      { name: 'm1', label: 'Dates', email: '17 Oct 2026', site: '18 Oct 2026' },
      {
        name: 'b2',
        label: 'Deadline',
        email: 'Register by 16 Oct 2026',
        site: 'Register by 18 Oct 2026',
      },
    ])
  })

  it('is quiet when the card already says what the site says', () => {
    expect(
      compareCard(testBenchCard('18 Oct 2026', '18 Oct 2026'), site()).changes
    ).toEqual([])
  })

  it('leaves a hand edit alone while the listing is unchanged since the build', () => {
    const card = testBenchCard('18 Oct 2026', '18 Oct 2026')
    card.fields[3] = {
      ...card.fields[3],
      value: 'Bryce’s own words.',
      original: 'Short hands-on demo.',
    }
    expect(compareCard(card, site()).changes).toEqual([])
  })

  it('leaves a line added on the approval page alone, and one the listing gained since that reads the same', () => {
    const card = testBenchCard('18 Oct 2026', '18 Oct 2026')
    card.fields.splice(3, 0, {
      name: 'mtime',
      label: 'Time',
      value: '18:00 – 20:30',
      original: '',
      hasLink: false,
      icon: 'timer',
      added: true,
      site: null,
    })
    expect(compareCard(card, site())).toEqual({
      changes: [],
      updatable: true,
      note: null,
    })
    const withTime = site({
      titleMeta: [
        { icon: '/images/icons/pin.svg', label: null, value: 'Paris, France' },
        {
          icon: '/images/icons/calendar.svg',
          label: null,
          value: '18 Oct 2026',
        },
        {
          icon: '/images/icons/timer.svg',
          label: null,
          value: '18:00 – 20:30',
        },
      ],
    })
    expect(compareCard(card, withTime).updatable).toBe(true)
  })

  it('leaves a hand edit that changed the line’s icon alone too', () => {
    // "Free" → "$20" by hand uncrosses the money: the listing didn't change.
    const { input, key } = siteCardEdit.icons
    const cardOf = (html: string) =>
      cardGroups(html)![0].cards.find(c => c.key === key)!
    const listing: CardProps['meta'] = [
      {
        icon: '/images/icons/person.svg',
        label: null,
        value: 'By Free Software Foundation',
      },
      { icon: '/images/icons/money-off.svg', label: null, value: 'Free' },
      {
        icon: '/images/icons/paper.svg',
        label: null,
        value: 'Register by 7 Oct 2026',
      },
    ]
    const now = (meta: CardProps['meta']) =>
      siteFields({
        href: '#',
        name: 'Free Software & AI Safety Meetup',
        description: 'Talks and discussion on open models and AI safety.',
        logo: null,
        tags: [],
        titleMeta: [
          {
            icon: '/images/icons/pin.svg',
            label: null,
            value: 'Online & Berlin, Germany',
          },
          {
            icon: '/images/icons/calendar.svg',
            label: null,
            value: '8 Oct 2026',
          },
          {
            icon: '/images/icons/timer.svg',
            label: null,
            value: '18:00 – 20:30',
          },
        ],
        meta,
      })
    const quiet = { changes: [], updatable: true, note: null }
    expect(compareCard(cardOf(input), now(listing))).toEqual(quiet)
    const edited = cardOf(setFieldsHtml(input, 'g0', key, { b1: '$20' }).html)
    expect(compareCard(edited, now(listing))).toEqual(quiet)
    // And once the listing says what he typed.
    const paid = listing.map((r, i) =>
      i === 1 ? { ...r, icon: '/images/icons/money.svg', value: '$20' } : r
    )
    expect(compareCard(edited, now(paid))).toEqual(quiet)
  })

  it('says the card can’t be updated line by line when a row changes shape', () => {
    const r = compareCard(
      testBenchCard('18 Oct 2026', '18 Oct 2026'),
      site({
        meta: [
          {
            icon: '/images/icons/person.svg',
            label: null,
            value: 'By Nouvelle Machine',
          },
          { icon: '/images/icons/tag.svg', label: null, value: 'Free' },
          {
            icon: '/images/icons/paper-closed.svg',
            label: null,
            value: 'Registration closed',
          },
        ],
      })
    )
    expect(r.updatable).toBe(false)
    expect(r.note).toContain('“Registration closed”')
    expect(r.note).toContain('rebuild')
  })
})

describe('openBroomItems', () => {
  it('keeps open Broom and Comb changes for the email’s listings, not Fable’s dismissals', () => {
    const keys = new Set([TEST_BENCH])
    const rows = [
      broomRow(),
      broomRow({ id: 'r2', verdict: 'Dismiss' }),
      broomRow({ id: 'r3', status: 'Applied' }),
      broomRow({ id: 'r4', targetRecord: 'recAAAAAAAAAAAAAA' }),
      broomRow({ id: 'r5', source: 'Comb' }),
      broomRow({ id: 'r6', status: 'Revising' }),
      broomRow({ id: 'r7', source: 'Comb', changes: [] }),
      broomRow({ id: 'r8', source: 'Email' }),
    ]
    expect(openBroomItems(rows, keys).map(r => r.id)).toEqual([
      'rec7yUPueXjt3xMG3',
      'r5',
      'r6',
    ])
  })
})

describe('listingAlerts', () => {
  const groups = (card = testBenchCard()): CardGroup[] => [
    {
      id: 'g0',
      label: 'New events',
      builtLabel: 'New events',
      heading: null,
      cards: [
        card,
        {
          key: COMMONS,
          title: 'The Commons Problem – Playtest 1',
          logo: null,
          fit: null,
          pipelineFit: null,
          note: null,
          pipelineNote: null,
          fields: [],
          slots: [],
          site: false,
          link: null,
        },
        {
          key: 'manual-callout',
          title: 'Not a listing',
          logo: null,
          fit: null,
          pipelineFit: null,
          note: null,
          pipelineNote: null,
          fields: [],
          slots: [],
          site: false,
          link: null,
        },
      ],
    },
  ]

  it('names a listing with an open Broom fix and what the site says now', () => {
    const out = listingAlerts(groups(), [broomRow()], {
      [`${EVENTS}/${TEST_BENCH}`]: {
        kind: 'event',
        listing: testBenchListing(),
      },
    })
    expect(out).toHaveLength(1)
    expect(out[0]).toMatchObject({
      key: TEST_BENCH,
      group: 'g0',
      updatable: true,
      broom: [
        {
          id: 'rec7yUPueXjt3xMG3',
          changes: [
            { field: 'Start date', from: '2026-10-17', to: '2026-10-18' },
          ],
          reason: 'Luma now shows Sunday 18 October.',
        },
      ],
    })
    expect(out[0].changes.map(c => c.name)).toEqual(['m1', 'b2'])
  })

  it('names a listing edited after the build even with no Broom item', () => {
    const out = listingAlerts(groups(), [], {
      [`${EVENTS}/${TEST_BENCH}`]: {
        kind: 'event',
        listing: testBenchListing(),
      },
    })
    expect(out.map(a => a.key)).toEqual([TEST_BENCH])
    expect(out[0].broom).toEqual([])
  })

  it('says nothing when every card matches its listing', () => {
    const out = listingAlerts(
      groups(testBenchCard('18 Oct 2026', '18 Oct 2026')),
      [],
      {
        [`${EVENTS}/${TEST_BENCH}`]: {
          kind: 'event',
          listing: testBenchListing(),
        },
      }
    )
    expect(out).toEqual([])
  })

  it('names a listing with a Newsletter hold, though its card is up to date', () => {
    const upToDate = groups(testBenchCard('18 Oct 2026', '18 Oct 2026'))
    const previews = {
      [`${EVENTS}/${TEST_BENCH}`]: {
        kind: 'event' as const,
        listing: testBenchListing(),
      },
    }
    for (const hold of ['Until details are out', 'Site only', 'Unknown']) {
      const out = listingAlerts(
        upToDate,
        [],
        previews,
        new Map([
          [TEST_BENCH, hold],
          ['recNOTINTHISEMAIL', hold],
        ])
      )
      expect(out).toHaveLength(1)
      expect(out[0]).toMatchObject({
        key: TEST_BENCH,
        hold,
        changes: [],
        broom: [],
      })
    }
  })

  it('still shows a Broom fix on a card the site doesn’t draw (funding)', () => {
    const out = listingAlerts(groups(), [broomRow()], {})
    expect(out).toHaveLength(1)
    expect(out[0].changes).toEqual([])
    expect(out[0].note).toContain('Pen')
  })

  describe('Funding cards', () => {
    const preview = (over: Partial<Funder> = {}) => ({
      [`${FUNDING}/${CORRIGIBILITY}`]: {
        kind: 'funder' as const,
        listing: corrigibility(over),
      },
    })

    it('compares a card the site drew with the funder now', () => {
      const out = listingAlerts(
        fundingGroups(),
        [],
        preview({ grantSize: 'Typically $5k – $50k' })
      )
      expect(out).toHaveLength(1)
      expect(out[0]).toMatchObject({
        key: CORRIGIBILITY,
        group: 'g0',
        updatable: true,
        note: null,
        changes: [
          {
            name: 'b2',
            label: 'Grant size',
            email: 'Grant size: Typically $5k – $35k',
            site: 'Grant size: Typically $5k – $50k',
          },
        ],
      })
    })

    it('says nothing when the card matches the funder', () => {
      expect(listingAlerts(fundingGroups(), [], preview())).toEqual([])
    })

    it('can’t rewrite a card whose status row changed icon', () => {
      const out = listingAlerts(
        fundingGroups(),
        [],
        preview({
          applicationStatus: 'Not currently accepting applications',
          deadline: null,
        })
      )
      expect(out).toHaveLength(1)
      expect(out[0].updatable).toBe(false)
      expect(out[0].note).toContain('“Not currently accepting applications”')
      expect(out[0].note).toContain('rebuild')
    })

    it('never compares a Pen-worded Funding card, and says the text is Pen’s', () => {
      // Pen's own rows (PEN_CARDS, or a draft from before 28 Oct 2026): the
      // status text and a Type row, no site flag.
      const card: CardInfo = {
        ...fundingGroups()[0].cards[0],
        site: false,
        fields: [
          {
            name: 'title',
            label: 'Title',
            value: 'Corrigibility Research Fund',
            original: null,
            hasLink: false,
            icon: null,
            added: false,
            site: null,
          },
          {
            name: 'b0',
            label: 'Accepting applications',
            value: 'Applications close 31 October 2026',
            original: null,
            hasLink: false,
            icon: 'form-check',
            added: false,
            site: null,
          },
          {
            name: 'b1',
            label: 'Type',
            value: 'Fund',
            original: null,
            hasLink: false,
            icon: 'tag',
            added: false,
            site: null,
          },
        ],
      }
      const groups = [
        {
          id: 'g0',
          label: 'Closing soon',
          builtLabel: 'Closing soon',
          heading: null,
          cards: [card],
        },
      ]
      expect(listingAlerts(groups, [], preview())).toEqual([])
      const fix = broomRow({
        targetTable: FUNDING,
        targetRecord: CORRIGIBILITY,
      })
      const out = listingAlerts(groups, [fix], preview())
      expect(out).toHaveLength(1)
      expect(out[0].changes).toEqual([])
      expect(out[0].note).toContain('Pen')
    })

    it('says why a card the site drew can’t be compared once the site has no card for it', () => {
      // The Funding record was deleted, or lost its name: no preview.
      const fix = broomRow({
        targetTable: FUNDING,
        targetRecord: CORRIGIBILITY,
      })
      const out = listingAlerts(fundingGroups(), [fix], {})
      expect(out).toHaveLength(1)
      expect(out[0].changes).toEqual([])
      expect(out[0].note).toContain('The site has no card for this funder now')
      expect(out[0].note).not.toContain('Pen')
    })
  })
})

describe('the icon an edited line gets', () => {
  // The same as the site's own card gives every value a listing can have, so
  // an edit to one of them never changes an icon the site would keep.
  const expectSame = (slots: Record<string, string>, p: CardProps) => {
    const rows = siteFields(p).filter(f => f.icon && f.icon in slots)
    expect(rows.length).toBeGreaterThan(0)
    for (const r of rows)
      expect([r.value, slotIcon(slots[r.icon!], r.value)]).toEqual([
        r.value,
        r.icon,
      ])
  }
  const APPLY = { paper: 'bapply', 'paper-closed': 'bapply' }
  const PLACE = { pin: 'mplace', computer: 'mplace' }

  it('is the one on the events page', () => {
    const event = (over: Partial<EventListing>) =>
      eventCardProps({
        name: 'x',
        type: [],
        cost: [],
        startDate: '2027-01-09',
        endDate: null,
        applicationsClose: '2027-01-05',
        applicationStatus: 'Open',
        ...over,
      } as unknown as EventListing)
    const slots = {
      ...APPLY,
      ...PLACE,
      money: 'bcost',
      'money-off': 'bcost',
    }
    for (const cost of [
      ['Free'],
      ['Free (assistance available)'],
      ['Free (cash prize available)'],
      ['Pay to attend'],
      ['Pay to attend (assistance available)'],
      ['Free', 'Pay to attend'],
      ['Pay to attend', 'Free'],
      ['Free', 'Free (cash prize available)'],
    ])
      expectSame(slots, event({ cost }))
    for (const deadlineType of ['Apply', 'Register'] as const)
      for (const over of [
        {},
        { applicationStatus: 'Closed' },
        { notYetOpen: true },
      ])
        expectSame(slots, event({ deadlineType, ...over } as never))
    for (const [mode, location] of [
      ['Online', null],
      ['Hybrid', 'Berlin, Germany'],
      ['In person', 'London, UK'],
    ])
      expectSame(slots, event({ mode, location } as never))
  })

  it('is the one on the training page', () => {
    const program = (over: Partial<TrainingProgram>) =>
      trainingCardProps({
        name: 'x',
        type: [],
        focus: [],
        applicationsClose: '2027-01-05',
        applicationStatus: 'Open',
        ...over,
      } as unknown as TrainingProgram)
    const slots = {
      ...APPLY,
      ...PLACE,
      money: 'bstipend',
      'money-off': 'bstipend',
      timer: 'bhours',
      'timer-half': 'bhours',
      'entry-low': 'bentry',
      'entry-mid': 'bentry',
      'entry-high': 'bentry',
    }
    for (const over of [
      { stipend: 'No stipend', timeCommitment: 'Part-time', entryBar: 'Low' },
      {
        stipend: 'Expenses covered',
        timeCommitment: 'Full-time',
        entryBar: 'Mid',
      },
      { stipend: 'Stipend included', entryBar: 'High' },
      { mode: 'Online' },
      { mode: 'In person', location: 'Berlin, Germany' },
      { mode: 'Hybrid', location: 'Online & London, UK' },
      { applicationStatus: 'Closed' },
      { notYetOpen: true },
    ])
      expectSame(slots, program(over as never))
  })

  it('is the one on the funding page', () => {
    const slots = {
      'form-check': 'bstatus',
      'form-pause': 'bstatus',
      'paper-with-x': 'bstatus',
    }
    for (const applicationStatus of APPLICATION_STATUSES)
      for (const deadline of ['2026-10-31', null])
        expectSame(
          slots,
          funderCardProps(corrigibility({ applicationStatus, deadline }))
        )
  })
})
