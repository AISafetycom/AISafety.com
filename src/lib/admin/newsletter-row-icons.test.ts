import { describe, expect, it } from 'vitest'
import {
  applyIcon,
  costIcon,
  entryIcon,
  hoursIcon,
  placeIcon,
  statusIcon,
  stipendIcon,
} from './newsletter-row-icons'

// Each block: the rule, the icon the line has, the icon it gets, and the
// texts that do it. The site's own wording is held to its cards in
// newsletter-changes.test.ts; most of these are a person's.
const CASES: Array<
  [string, (t: string, now?: string) => string, string, string, string[]]
> = [
  [
    'a price uncrosses the money',
    costIcon,
    'money-off',
    'money',
    [
      '$20',
      '€15 – €30',
      '20 EUR',
      'Pay to attend (assistance available)',
      'Free, Pay to attend',
      'Free for students, otherwise $20',
      'Free for members, non-members $30',
      'Free online; in person $50',
      'Free, US$20 for non-students',
      'Free – $50',
      'Free / $20',
      'Free for students ($20 for others)',
      'Free for students, paid for everyone else',
      'Tickets from $10',
      'Not free: $20',
    ],
  ],
  [
    'free crosses it out',
    costIcon,
    'money',
    'money-off',
    [
      'Free',
      'Free (cash prize available)',
      'Free ($500 in prizes)',
      'Free, $500 in prizes',
      'Free, registration required',
      'Free (tickets required)',
      'Entry is free',
      'No cost',
      'No registration fee',
      'No fees',
      '$0',
    ],
  ],
  [
    'no stipend crosses it out',
    stipendIcon,
    'money',
    'money-off',
    [
      'No stipend',
      'Travel covered, no stipend',
      'Stipend: none',
      'Stipend not included',
      'Unpaid',
      'Volunteer (unpaid)',
      'Not paid',
      'Self-funded',
      'Without a stipend',
    ],
  ],
  [
    'a stipend uncrosses it',
    stipendIcon,
    'money-off',
    'money',
    [
      'Stipend included',
      'Expenses covered',
      '$2,000 a month',
      'No fees, $5,000 stipend',
      'No tuition, stipend included',
      'Fully funded',
    ],
  ],
  [
    'online gets the computer',
    placeIcon,
    'pin',
    'computer',
    ['Online', 'Fully online', '100% online', 'Online (US evenings)', 'Remote'],
  ],
  [
    'a place gets the pin',
    placeIcon,
    'computer',
    'pin',
    [
      'Berlin, Germany',
      'Online & Berlin, Germany',
      'Online or London, UK',
      'London, UK and online',
      'Online, then London, UK',
      'Online (first month), then London, UK',
    ],
  ],
  ...(
    [
      [applyIcon, 'paper', 'paper-closed'],
      [statusIcon, 'form-check', 'form-pause'],
    ] as const
  ).flatMap(([rule, open, closed]): typeof CASES => [
    [
      'not open gets the closed one',
      rule,
      open,
      closed,
      [
        'Applications not yet open',
        'Not currently accepting applications',
        'Not yet accepting applications',
        'No longer accepting applications',
        'Applications aren’t open yet',
        'Applications closed',
        'Applications have ended',
        'Deadline passed',
        'Applications on hold',
        'Applications coming soon',
        'Applications opening soon',
        'Applications open 5 February',
        'Applications open in March 2027',
        'Applications open next month',
        'Applications open on Monday',
        'Applications will reopen in 2027',
        'Registration opens in March',
        'Registration starts in March',
        'Apply from 5 February',
        'Sold out',
      ],
    ],
    [
      'open gets the open one',
      rule,
      closed,
      open,
      [
        'Applications open',
        'Applications now open',
        'Applications open until 9 Jan 2027',
        'Applications close 9 Jan 2027',
        'Applications on a rolling basis',
        'Apply by 9 Jan 2027',
        'Apply any time',
        'Registration open, closes 9 Jan',
        'Deadline extended to 9 January',
      ],
    ],
  ]),
  [
    'invite only gets its own',
    statusIcon,
    'form-check',
    'paper-with-x',
    [
      'Invite only, no applications',
      'Applications by invitation',
      'Open to invited applicants only',
    ],
  ],
  [
    'part-time',
    hoursIcon,
    'timer',
    'timer-half',
    ['Part-time', '10 hours a week (part-time)'],
  ],
  [
    'full-time',
    hoursIcon,
    'timer-half',
    'timer',
    ['Full-time', '40 hours a week (full-time)'],
  ],
  [
    'a low bar',
    entryIcon,
    'entry-high',
    'entry-low',
    ['Entry bar: low', 'Low', 'Entry bar: low (high demand)'],
  ],
  [
    'a middling bar',
    entryIcon,
    'entry-low',
    'entry-mid',
    ['Entry bar: mid', 'Entry bar: medium'],
  ],
  [
    'a high bar',
    entryIcon,
    'entry-low',
    'entry-high',
    ['Entry bar: high', 'Entry bar: very high', 'High entry bar'],
  ],
]

describe('the icon a typed line gets', () => {
  for (const [what, rule, now, want, texts] of CASES)
    it.each(texts)(`${what}: "%s"`, text => {
      expect(rule(text, now)).toBe(want)
      expect(rule(text, want)).toBe(want)
    })

  it('stays as it is where the words don’t tell', () => {
    for (const [rule, icons, texts] of [
      [
        costIcon,
        ['money', 'money-off'],
        ['See the website', 'To be announced'],
      ],
      [stipendIcon, ['money', 'money-off'], ['See the website', 'Varies']],
      [
        placeIcon,
        ['pin', 'computer'],
        [
          'Online, London, UK',
          'Online with a week in London, UK',
          'Mostly online',
        ],
      ],
      [
        applyIcon,
        ['paper', 'paper-closed'],
        [
          'Open to everyone',
          'See the website',
          'Applications open 2 more weeks',
        ],
      ],
      [
        statusIcon,
        ['form-check', 'form-pause', 'paper-with-x'],
        ['Accepting applications again in March', 'See the website'],
      ],
      [
        hoursIcon,
        ['timer', 'timer-half'],
        ['About 10 hours a week', 'Full or part-time', 'Evenings'],
      ],
      [
        entryIcon,
        ['entry-low', 'entry-mid', 'entry-high'],
        [
          'Entry bar: none',
          'High school students welcome',
          'Entry bar: high school',
        ],
      ],
    ] as const)
      for (const text of texts)
        for (const icon of icons)
          expect([text, rule(text, icon)]).toEqual([text, icon])
  })

  it('never crosses out the tag of an older email', () => {
    expect(costIcon('Free', 'tag')).toBe('tag')
    expect(costIcon('$20', 'tag')).toBe('tag')
  })
})
