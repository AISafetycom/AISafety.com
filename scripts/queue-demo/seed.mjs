// Made-up Queue rows and listings for the local Queue demo (README.md in
// this folder). Nothing here is real: names, addresses and links are
// invented, and every address is on example.org.
//
// Queue rows are kept by field id, as the site reads them; the listings by
// field name, as the Queue reads a target record.

export const QUEUE = 'tblonlKwIFJ7Aa8QN'
export const EVENTS = 'tblXbN9swwldwq8f7'
export const COMMUNITIES = 'tbluI5Dll697WiSm8'
export const FUNDING = 'tblzMTLDZWZKqTxrq'
export const MAP = 'tblvzbGL9q9dOO9Nc'

// The Queue's field ids (src/lib/admin/queue.ts, F).
export const F = {
  title: 'fldeRsOE3DM3R2vbX',
  type: 'fldBc9YIDhjmu58f3',
  source: 'flddKkVy62MAZ8M0J',
  status: 'fldTXGYOoXcUApaI2',
  page: 'fldAMyLjM8CnXSRPX',
  targetTable: 'fld45SUjstUZROuXl',
  targetRecord: 'fldszXtLdUijgFG4l',
  sourceLink: 'fld4jnmGibDfKUwNx',
  sourceExcerpt: 'fld9VtbNjLpodrtA7',
  sourceText: 'fldBnX1ohCmWuZFc0',
  proposal: 'fldgl9Ny2jnu8T0Da',
  verdict: 'fld835yJytaSRAuvB',
  reasons: 'fldvEp4bscGNzBcSJ',
  rejectChips: 'fldw42wRz08vO5Xzq',
  replyDraft: 'fld8lCAVyjDEVZ8VV',
  rejectDrafts: 'fldPusDzL9nnzibyt',
  decidedAt: 'fldtt7z4lYvAR5t94',
  appliedAt: 'fldML8YnyaDYaAmTb',
  history: 'fldjRsqYJAwR6CXpA',
  forBryce: 'fldWFnmC0u06GNC6B',
  preparedLogo: 'fldDL9JaohN0Kx4CL',
}

const text = (name, id) => ({ id, name, type: 'singleLineText' })
const long = (name, id) => ({ id, name, type: 'multilineText' })
const date = (name, id) => ({ id, name, type: 'date' })
const box = (name, id) => ({ id, name, type: 'checkbox' })
const link = (name, id) => ({ id, name, type: 'url' })
const files = (name, id) => ({ id, name, type: 'multipleAttachments' })
const num = (name, id, precision = 0) => ({
  id,
  name,
  type: 'number',
  options: { precision },
})
const choice = (name, id, names) => ({
  id,
  name,
  type: 'singleSelect',
  options: { choices: names.map(n => ({ id: `sel${n}`, name: n })) },
})

/** The base's tables as the meta API lists them: only the columns the
 *  demo's listings use, so these are the only fields the Queue asks for. */
export const SCHEMA = [
  {
    id: EVENTS,
    name: 'Events',
    primaryFieldId: 'fldDemoEvName0001',
    fields: [
      text('Name', 'fldDemoEvName0001'),
      link('URL', 'fldDemoEvUrl00001'),
      long('Description', 'fldDemoEvDesc0001'),
      text('Host name', 'fldDemoEvHost0001'),
      date('Start date', 'fldDemoEvStart001'),
      date('End date', 'fldDemoEvEnd00001'),
      files('Logo', 'fldDemoEvLogo0001'),
      choice('Newsletter hold', 'fldXBpUPTKDrPWBkc', [
        'Until details are out',
        'Site only',
      ]),
      box('Publish?', 'fldDemoEvPub00001'),
      box('Hide?', 'fldDemoEvHide0001'),
    ],
  },
  {
    id: COMMUNITIES,
    name: 'Communities',
    primaryFieldId: 'fld6w8ff8niuQCtF8',
    fields: [
      // Real ids again: the card reads a listing by them
      // (src/lib/data/communities.ts).
      text('Name', 'fld6w8ff8niuQCtF8'),
      link('Link', 'flddg6m5nLsQS48Kw'),
      long('Description', 'fld5EkoT2YkkbYaym'),
      // Its real field id: the Position list finds the category by id
      // (src/lib/admin/queue-place.ts).
      {
        ...choice('Platform', 'fldtB4DH4pavlH2HF', [
          'In person',
          'Discord',
          'Slack',
        ]),
        type: 'multipleSelects',
      },
      files('Logo', 'fldAOv9unizM1MOoh'),
      choice('Activity level', 'fldhmpd6FsN0wAED2', ['Active', 'Inactive']),
      text('Location', 'fldxoaSbAsaLQRKGa'),
      num('Latitude', 'fldfVGghvBxhEPuH1', 4),
      num('Longitude', 'fldlavJcz8Zl6MqsC', 4),
      num('Sort', 'fldDemoCoSort0001'),
      box('Publish?', 'fldV8RYP1CVzOvHpf'),
      box('Hide?', 'fldQAl9W6QDPCpdew'),
    ],
  },
  {
    id: FUNDING,
    name: 'Funding',
    primaryFieldId: 'fldDemoFuName0001',
    fields: [
      text('Name', 'fldDemoFuName0001'),
      date('Deadline', 'fldDemoFuDead0001'),
      text('Grant size (display)', 'fldDemoFuGrant001'),
      num('Grant min (USD)', 'fldDemoFuGMin0001'),
      num('Grant max (USD)', 'fldDemoFuGMax0001'),
      box('Publish?', 'fldDemoFuPub00001'),
      box('Hide?', 'fldDemoFuHide0001'),
    ],
  },
  // The Field map, with its real field ids: the map strip reads and writes
  // by id (src/lib/admin/map-editor-core.ts, FIELD).
  {
    id: MAP,
    name: 'Map',
    primaryFieldId: 'fldqYJa5li27kVOUW',
    fields: [
      text('Long name', 'fldqYJa5li27kVOUW'),
      text('Short name', 'fldIL5rLAwlbvdhtg'),
      link('Link', 'fldDemoMaLink0001'),
      long('Description', 'fldUZfd5kQQP0DoOS'),
      { ...text('Category', 'fldhofDtTtJqWXLuf'), type: 'multipleSelects' },
      choice('Status', 'fld2OFKbXPhO2NQRx', ['Active', 'Inactive']),
      num('x', 'fld2FlBMPjxhjGuFO', 1),
      num('y', 'fldkAQPZaibRGawVw', 1),
      choice('Scale', 'fldw2bKsCY0VdTCN6', ['Small', 'Medium', 'Large']),
      box('Publish?', 'fldCCQ2OYlQluuarR'),
      box('Hide?', 'fldKwedEOWPFuWSe7'),
    ],
  },
  // The other tables a search of the listings reads: empty here.
  ...[
    'tbli1YSCpIuNY2DvL',
    'tblEEIbj6dW5oS4cX',
    'tblRNYJ0m1cmJXKKk',
    'tblCTOMzyH3vILL5I',
    'tblf3KKYnmgcjVGhD',
    'tbl59Ye8oxvPjoVJv',
    'tblHT29QNgMYKB8iW',
  ].map((id, i) => ({
    id,
    name: `Empty ${i + 1}`,
    primaryFieldId: `fldDemoEmpty${i}0001`,
    fields: [text('Name', `fldDemoEmpty${i}0001`)],
  })),
]

const CHIPS = [
  'Not about AI safety',
  'Already listed',
  'Too small for the site',
]

/** One local group's events, all needing the same two changes: what "Apply
 *  all" is tried on. */
const NORTHGATE = [
  'Northgate Winter Social',
  'Northgate Evals Night',
  'Northgate Policy Talk',
  'Northgate Writing Day',
  'Northgate Careers Fair',
  'Northgate Book Club',
]
// Two of the site's own pictures, from this very server (start.sh says on
// which port): Apply takes a web link only.
const picture = name =>
  `http://localhost:${process.env.QUEUE_DEMO_PORT || 3471}/images/${name}`
const NORTHGATE_OLD = picture('favicon.png')
const NORTHGATE_NEW = picture('pin.svg')

const logo = (id, name) => [{ id, url: picture(name), filename: name }]

/** A fresh demo: some items waiting (among them changes a teammate
 *  proposed in the Fable chat, six of them the same one, and a rule from
 *  that chat) and one published earlier today. */
export function seed(now = Date.now()) {
  const iso = ms => new Date(ms).toISOString()
  const day = ms => iso(ms).slice(0, 10)
  const inDays = n => day(now + n * 86_400_000)
  const row = (id, hoursAgo, fields) => [
    id,
    { createdTime: iso(now - hoursAgo * 3_600_000), fields },
  ]
  /** A line of History by Rob Demo, as the site writes one. */
  const byRob = (hoursAgo, did, more = {}) => ({
    at: iso(now - hoursAgo * 3_600_000),
    by: 'Rob Demo',
    email: 'rob.demo@example.org',
    did,
    ...more,
  })
  /** One of the Northgate events' rows: a change from the Fable chat, as
   *  recDEMOQUEUE00006 below. */
  const sameChange = (id, i, name, { what, verdict, why, change, file }) =>
    row(id, 5, {
      [F.title]: `Demo: ${name}: ${what}`,
      [F.type]: 'Change',
      [F.source]: 'Queue chat',
      [F.status]: 'Pending',
      [F.page]: '/events',
      [F.targetTable]: EVENTS,
      [F.targetRecord]: `recDEMONORTHGT00${i + 1}`,
      [F.verdict]: verdict,
      [F.reasons]: `- ${why}`,
      [F.rejectChips]: 'It is fine as it is',
      [F.sourceExcerpt]: `${why}.`,
      ...(file ? { [F.preparedLogo]: [file] } : {}),
      [F.proposal]: JSON.stringify({
        kind: 'change',
        table: EVENTS,
        record: `recDEMONORTHGT00${i + 1}`,
        page: '/events',
        name: `Demo: ${name}`,
        changes: [change],
        chat: {
          by: 'Rob Demo',
          email: 'rob.demo@example.org',
          row: 'recDEMOQUEUE00001',
          at: iso(now - 5 * 3_600_000),
        },
      }),
    })
  const unconference = {
    Name: 'Demo: Harbor City AI Safety Unconference',
    URL: 'https://example.org/unconference',
    Description:
      'A one-day unconference for people working on AI safety, with open sessions chosen on the day.',
    'Host name': 'Harbor City AI Safety (demo)',
    'Start date': inDays(20),
    'End date': inDays(20),
  }
  const readingGroup = {
    Name: 'Demo: Evals Reading Group',
    URL: 'https://example.org/evals-reading',
    Description: 'A weekly reading group on model evaluations.',
    'Host name': 'Evals Circle (demo)',
    'Start date': inDays(9),
    'End date': inDays(9),
    'Newsletter hold': 'Site only',
  }
  const queue = Object.fromEntries([
    row('recDEMOQUEUE00001', 30, {
      [F.title]: unconference.Name,
      [F.type]: 'Add',
      [F.source]: 'Form',
      [F.status]: 'Pending',
      [F.page]: '/events',
      [F.targetTable]: EVENTS,
      [F.targetRecord]: 'recDEMOEVENT00001',
      [F.verdict]: 'Publish',
      [F.reasons]:
        '- Run by a local AI safety group\n- Dates, link and host check out',
      [F.rejectChips]: CHIPS.join('\n'),
      [F.replyDraft]:
        'Hi Sam,\n\nThanks for sending this in. It is now listed at aisafety.com/events.\n\nBest,\nBryce',
      [F.rejectDrafts]: JSON.stringify(
        Object.fromEntries(
          CHIPS.map(c => [
            c,
            `Hi Sam,\n\nThanks for sending this in. It is not one for the site this time (${c.toLowerCase()}).\n\nBest,\nBryce`,
          ])
        )
      ),
      [F.proposal]: JSON.stringify({
        kind: 'add',
        name: unconference.Name,
        url: unconference.URL,
        fields: unconference,
        reply: { to: 'sam.demo@example.org', name: 'Sam Demo' },
        // When Fable last reviewed it: shown beside "Fable says"
        // (queue-reviewed.ts).
        reviewed_at: iso(now - 29 * 3_600_000),
      }),
    }),
    row('recDEMOQUEUE00002', 20, {
      [F.title]: 'Demo: Crypto and AI Builders',
      [F.type]: 'Add',
      [F.source]: 'Comb',
      [F.status]: 'Pending',
      [F.page]: '/communities',
      [F.targetTable]: COMMUNITIES,
      [F.targetRecord]: 'recDEMOCOMMUNITY1',
      [F.verdict]: "Don't publish",
      // Fable links what a reason names (queue-markdown.ts).
      [F.reasons]:
        '- Mostly about crypto trading, not AI safety: its [last ten meetups](https://example.org/meetups) name AI once',
      [F.rejectChips]: ['Not about AI safety', 'Inactive'].join('\n'),
      [F.sourceExcerpt]: 'Source: a made-up community directory',
      [F.proposal]: JSON.stringify({
        kind: 'add',
        name: 'Demo: Crypto and AI Builders',
        fields: { Name: 'Demo: Crypto and AI Builders' },
        // Over two weeks old: the Mac would have Fable look again.
        reviewed_at: iso(now - 20 * 86_400_000),
      }),
    }),
    row('recDEMOQUEUE00003', 10, {
      [F.title]: 'Demo: Open Alignment Fund: deadline moved',
      [F.type]: 'Change',
      [F.source]: 'Broom',
      [F.status]: 'Pending',
      [F.page]: '/funding',
      [F.targetTable]: FUNDING,
      [F.targetRecord]: 'recDEMOFUNDING001',
      [F.verdict]: 'Fix',
      [F.reasons]: `- The fund's page now gives ${inDays(30)} as the deadline`,
      [F.rejectChips]: ['The old date is right', 'Not the same round'].join(
        '\n'
      ),
      [F.proposal]: JSON.stringify({
        name: 'Demo: Open Alignment Fund',
        changes: [{ field: 'Deadline', from: inDays(14), to: inDays(30) }],
        reviewed_at: iso(now - 10 * 3_600_000),
      }),
    }),
    row('recDEMOQUEUE00004', 5, {
      [F.title]: readingGroup.Name,
      [F.type]: 'Add',
      [F.source]: 'Comb',
      [F.status]: 'Pending',
      [F.page]: '/events',
      [F.targetTable]: EVENTS,
      [F.targetRecord]: 'recDEMOEVENT00002',
      [F.verdict]: 'Unsure',
      [F.reasons]: '- Could be a private group; the page does not say',
      [F.rejectChips]: CHIPS.join('\n'),
      // Found in a Slack a teammate may not be in: the post is saved on the
      // row, and Q shows it to anyone but the owner (queue-source.ts).
      [F.sourceExcerpt]:
        'Demo Safety Community (Slack) #events\nhttps://demo-safety.slack.com/archives/C0DEMO0001/p1795550026714199',
      [F.sourceText]:
        "the post · #events\nHi all! We're starting a weekly reading group on model evaluations, open to anyone who has done an intro course. First session in nine days, details and sign-up at https://example.org/evals-reading",
      [F.proposal]: JSON.stringify({
        kind: 'add',
        name: readingGroup.Name,
        fields: readingGroup,
      }),
    }),
    row('recDEMOQUEUE00005', 8, {
      [F.title]: 'Demo: Safety Careers Evening',
      [F.type]: 'Add',
      [F.source]: 'Comb',
      [F.status]: 'Applied',
      [F.page]: '/events',
      [F.targetTable]: EVENTS,
      [F.targetRecord]: 'recDEMOEVENT00003',
      [F.verdict]: 'Publish',
      [F.decidedAt]: iso(now - 2 * 3_600_000),
      [F.appliedAt]: iso(now - 2 * 3_600_000),
      [F.history]: JSON.stringify([
        { at: iso(now - 2 * 3_600_000), by: 'Bryce Demo', did: 'accept' },
      ]),
      [F.proposal]: JSON.stringify({
        kind: 'add',
        name: 'Demo: Safety Careers Evening',
        fields: { Name: 'Demo: Safety Careers Evening' },
      }),
    }),
    // A change to a published listing, proposed in the team's Fable chat
    // (~/Queue/propose_change.py writes this shape: Source "Queue chat",
    // the proposal's `chat` naming who asked and from which item, and the
    // excerpt the reasons alone, with no name or address in it).
    row('recDEMOQUEUE00006', 1, {
      [F.title]: 'Demo: Safety Careers Evening: description',
      [F.type]: 'Change',
      [F.source]: 'Queue chat',
      [F.status]: 'Pending',
      [F.page]: '/events',
      [F.targetTable]: EVENTS,
      [F.targetRecord]: 'recDEMOEVENT00003',
      [F.verdict]: 'Fix',
      [F.reasons]: "- The host's page now says the talks start at 6 pm",
      [F.rejectChips]: ['The description is right', 'Not the same event'].join(
        '\n'
      ),
      [F.sourceExcerpt]: "The host's page now says the talks start at 6 pm.",
      [F.proposal]: JSON.stringify({
        kind: 'change',
        table: EVENTS,
        record: 'recDEMOEVENT00003',
        page: '/events',
        name: 'Demo: Safety Careers Evening',
        changes: [
          {
            field: 'Description',
            from: 'Short talks on AI safety careers, then questions.',
            to: 'Short talks on AI safety careers from 6 pm, then questions.',
          },
        ],
        chat: {
          by: 'Rob Demo',
          email: 'rob.demo@example.org',
          row: 'recDEMOQUEUE00001',
          at: iso(now - 3_600_000),
        },
      }),
    }),
    // One change asked for on several listings at once ("and the same on all
    // their other events"): a row each, which "Apply all" takes together
    // (src/lib/admin/queue-same-change.ts). Six get one new logo, each its
    // own file; Fable is not sure of the last one, so it stays behind. Three
    // get one new host name.
    ...NORTHGATE.map((name, i) =>
      sameChange(`recDEMOQUEUE0004${i + 1}`, i, name, {
        what: 'logo',
        verdict: i === NORTHGATE.length - 1 ? 'Unsure' : 'Fix',
        why: "The host's site has a new logo",
        change: {
          field: 'Logo',
          from: ['northgate-old.png'],
          // The row's own file, which the page reads fresh from the row.
          to: [
            {
              url: 'https://example.org/northgate-new.svg',
              filename: `northgate-${i + 1}.svg`,
            },
          ],
          copy_from: { table: QUEUE, record: `recDEMOQUEUE0004${i + 1}` },
        },
        file: {
          id: `attDEMONORTHG0${i + 1}`,
          url: NORTHGATE_NEW,
          filename: `northgate-${i + 1}.svg`,
          size: 2846,
          width: 128,
          height: 140,
          type: 'image/svg+xml',
        },
      })
    ),
    ...NORTHGATE.slice(0, 3).map((name, i) =>
      sameChange(`recDEMOQUEUE0005${i + 1}`, i, name, {
        what: 'host name',
        verdict: 'Fix',
        why: 'The host now goes by its full name',
        change: {
          field: 'Host name',
          from: 'Northgate (demo)',
          to: 'Northgate AI Safety (demo)',
        },
      })
    ),
    // A rule proposed in a teammate's Fable chat. It carries the mark that
    // only the owner's own Apply, or that teammate's, puts it in
    // (`bryce_applies`; Rob Demo's page offers him Apply rule), so its card
    // is drawn from `edits`, what Apply writes, and the words about them
    // (`summary`, `wording`) are shown only as the chat's own description.
    // Here the two do not quite agree, on purpose: the description speaks
    // of dates, and the edits also add a line about times.
    row('recDEMOQUEUE00007', 2, {
      [F.title]: 'Queue chat lessons: how to write dates',
      [F.type]: 'Rule',
      [F.source]: 'Teach',
      [F.status]: 'Pending',
      [F.rejectChips]: [
        'Not a lesson worth keeping',
        'Say it another way',
      ].join('\n'),
      [F.proposal]: JSON.stringify({
        kind: 'rule',
        file: '~/Queue/chat-lessons.md',
        title: 'How to write dates',
        summary:
          'Write dates in replies as 4 February 2026, never as Feb 4 or 2/4.',
        wording: '- Write dates as 4 February 2026.',
        edits: [
          {
            file: '~/Queue/chat-lessons.md',
            find: '## Replies\n- One line, no greeting.\n',
            replace:
              '## Replies\n- One line, no greeting.\n- Write dates as 4 February 2026, never "Feb 4".\n- Give times with their time zone.\n',
          },
        ],
        based_on: ['recDEMOQUEUE00005'],
        bryce_applies: {
          why: 'Proposed in the Queue chat',
          rows: ['recDEMOQUEUE00005'],
          chat: 'rob.demo@example.org',
          name: 'Rob Demo',
          at: iso(now - 2 * 3_600_000),
        },
        // How it came about, as the Mac's stories duty writes it
        // (~/Queue/rule_story.py): the card shows it at its top, with a
        // button that opens the item it came from (here a decided one).
        story: {
          text: 'The reply drafted for Demo: Safety Careers Evening on /events gave its date as "Feb 4". In the Queue chat it was pointed out that we write dates as 4 February 2026. From now on the chat writes dates that way in every reply, and gives times with their time zone.',
          row: 'recDEMOQUEUE00005',
          listing: 'Demo: Safety Careers Evening',
          page: '/events',
          at: iso(now - 2 * 3_600_000),
        },
      }),
    }),
    // Two rules from Rob Demo's chat while on an open item. The first is one
    // that item waits on, so the Mac let it out ahead of the decision
    // (`instant.held` how "needed", ~/Queue/held_rules.py): it heads From Rob
    // on Bryce's Rules tab. The second waits for the decision: only Rob sees
    // it, with Apply off, until he asks Bryce about it.
    row('recDEMOQUEUE00031', 1, {
      [F.title]: 'Logo Prep: Keep a cream square behind a logo',
      [F.type]: 'Rule',
      [F.source]: 'Teach',
      [F.status]: 'Pending',
      [F.rejectChips]: 'Not a lesson worth keeping',
      [F.proposal]: JSON.stringify({
        kind: 'rule',
        file: '~/Queue/chat-lessons.md',
        title: 'Logo Prep: Keep a cream square behind a logo',
        summary: 'Keep a cream square that is part of the logo.',
        edits: [
          {
            file: '~/Queue/chat-lessons.md',
            find: '## Logos\n',
            replace:
              '## Logos\n- Keep a cream square that is part of the logo.\n',
          },
        ],
        bryce_applies: {
          why: 'Proposed in the Queue chat',
          rows: ['recDEMOQUEUE00008'],
          chat: 'rob.demo@example.org',
          name: 'Rob Demo',
          at: iso(now - 3_600_000),
        },
        instant: {
          from: 'recDEMOQUEUE00008',
          listing: 'Demo: Open Alignment Fund',
          page: '/funding',
          at: iso(now - 3_600_000),
          decided_at: null,
          ready: null,
          held: {
            how: 'needed',
            why: 'Its logo loses the cream square until this is in.',
            at: iso(now - 3_600_000),
          },
        },
      }),
    }),
    row('recDEMOQUEUE00032', 1, {
      [F.title]: 'Queue chat: Read the fund page before a deadline',
      [F.type]: 'Rule',
      [F.source]: 'Teach',
      [F.status]: 'Pending',
      [F.rejectChips]: 'Not a lesson worth keeping',
      [F.proposal]: JSON.stringify({
        kind: 'rule',
        file: '~/Queue/chat-lessons.md',
        title: 'Queue chat: Read the fund page before a deadline',
        summary: 'Read the fund page before proposing a deadline.',
        edits: [
          {
            file: '~/Queue/chat-lessons.md',
            find: '## Logos\n',
            replace:
              '## Logos\n- Read the fund page before proposing a deadline.\n',
          },
        ],
        bryce_applies: {
          why: 'Proposed in the Queue chat',
          rows: ['recDEMOQUEUE00008'],
          chat: 'rob.demo@example.org',
          name: 'Rob Demo',
          at: iso(now - 3_600_000),
        },
      }),
    }),
    // An item back with Rob Demo because the rule it waited on is in
    // (~/Queue/rule_followup.py): it heads their list under From Fable, and
    // the button on its note asks the chat to carry on.
    row('recDEMOQUEUE00033', 2, {
      [F.title]: 'Demo: Open Alignment Fund: logo',
      [F.type]: 'Change',
      [F.source]: 'Broom',
      [F.status]: 'Pending',
      [F.page]: '/funding',
      [F.targetTable]: FUNDING,
      [F.targetRecord]: 'recDEMOFUNDING001',
      [F.verdict]: 'Fix',
      [F.reasons]: '- The logo has lost its cream square',
      [F.rejectChips]: 'The logo is fine as it is',
      [F.proposal]: JSON.stringify({
        kind: 'change',
        table: FUNDING,
        record: 'recDEMOFUNDING001',
        page: '/funding',
        name: 'Demo: Open Alignment Fund',
        changes: [],
      }),
      [F.forBryce]: JSON.stringify({
        kind: 'back',
        by: 'Rob Demo',
        at: iso(now - 600_000),
        sentBy: 'Fable',
        note: 'The rule this waited on is in: “Keep a cream square behind a logo”. Ask Fable to carry on with what waited on it: “Its logo loses the cream square until this is in.”',
        suggested: null,
        reason: null,
        ask: 'The rule “Keep a cream square behind a logo” is in now. Please carry on with what waited on it here: “Its logo loses the cream square until this is in.”',
      }),
    }),
    row('recDEMOQUEUE00008', 3, {
      [F.title]: 'Demo: Open Alignment Fund: deadline',
      [F.type]: 'Change',
      [F.source]: 'Email',
      [F.status]: 'Pending',
      [F.page]: '/funding',
      [F.targetTable]: FUNDING,
      [F.targetRecord]: 'recDEMOFUNDING001',
      [F.verdict]: 'Fix',
      [F.reasons]: "- The fund's page gives the new deadline",
      [F.rejectChips]: ['The old date is right', 'Not the same round'].join(
        '\n'
      ),
      [F.sourceLink]:
        'https://mail.google.com/mail/?authuser=bryce.demo@example.org#all/1a2b3c4d5e6f7a8b',
      [F.sourceExcerpt]: `Alex Demo, ${inDays(-1)}:\nCould you move our deadline back two weeks? Thanks!`,
      [F.sourceText]: `From: Alex Demo <alex.demo@example.org>\nDate: ${inDays(-1)}\nSubject: Open Alignment Fund deadline\n\nHi Bryce,\n\nCould you move our deadline back two weeks? The new date is on our page.\n\nThanks!\nAlex`,
      [F.proposal]: JSON.stringify({
        kind: 'change',
        table: FUNDING,
        record: 'recDEMOFUNDING001',
        page: '/funding',
        name: 'Demo: Open Alignment Fund',
        changes: [{ field: 'Deadline', from: inDays(14), to: inDays(28) }],
        reply: { to: 'alex.demo@example.org', name: 'Alex Demo' },
      }),
    }),
    // A Broom range check on a funder: editing Grant min or max moves the
    // figure in its Grant size wording too (queue-grant-size.ts).
    row('recDEMOQUEUE00011', 4, {
      [F.title]: 'Demo: Northwind Safety Grants: grant size',
      [F.type]: 'Change',
      [F.source]: 'Broom',
      [F.status]: 'Pending',
      [F.page]: '/funding',
      [F.targetTable]: FUNDING,
      [F.targetRecord]: 'recDEMOFUNDING002',
      [F.verdict]: 'Fix',
      [F.reasons]: "- The fund's grants list now runs from $2,140 to $412,500",
      [F.rejectChips]: ['The old range is right'].join('\n'),
      [F.proposal]: JSON.stringify({
        name: 'Demo: Northwind Safety Grants',
        changes: [
          {
            field: 'Grant size (display)',
            from: 'Past grants ~$5k – $250k',
            to: 'Past grants ~$2k – $410k',
          },
          { field: 'Grant min (USD)', from: 5000, to: 2000 },
          { field: 'Grant max (USD)', from: 250000, to: 410000 },
        ],
      }),
    }),
    // Communities and the map under them (PinSpot.tsx): two additions, and a
    // change that moves a pin.
    ...[
      ['recDEMOQUEUE00071', 'recDEMOCOMMUNITY6', 'Maple AI Safety Meetups'],
      ['recDEMOQUEUE00072', 'recDEMOCOMMUNITY7', 'Thames AI Safety Group'],
    ].map(([id, record, name]) =>
      row(id, 90, {
        [F.title]: `Demo: ${name}`,
        [F.type]: 'Add',
        [F.source]: 'Comb',
        [F.status]: 'Pending',
        [F.page]: '/communities',
        [F.targetTable]: COMMUNITIES,
        [F.targetRecord]: record,
        [F.verdict]: 'Publish',
        [F.reasons]: '- It meets regularly and is about AI safety',
        [F.proposal]: JSON.stringify({
          kind: 'add',
          name: `Demo: ${name}`,
          fields: { Name: `Demo: ${name}` },
        }),
      })
    ),
    row('recDEMOQUEUE00073', 95, {
      [F.title]: 'Demo: Northside Alignment Meetup: location',
      [F.type]: 'Change',
      [F.source]: 'Broom',
      [F.status]: 'Pending',
      [F.page]: '/communities',
      [F.targetTable]: COMMUNITIES,
      [F.targetRecord]: 'recDEMOCOMMUNITY4',
      [F.reasons]: '- Its page says it now meets in Reading',
      [F.proposal]: JSON.stringify({
        kind: 'change',
        table: COMMUNITIES,
        record: 'recDEMOCOMMUNITY4',
        page: '/communities',
        name: 'Demo: Northside Alignment Meetup',
        changes: [
          { field: 'Location', from: 'Oxford, UK', to: 'Reading, UK' },
          { field: 'Latitude', from: 51.752, to: 51.4543 },
          { field: 'Longitude', from: -1.2577, to: -0.9781 },
        ],
      }),
    }),
    // Two decided additions he waited on first (queue-asked.ts,
    // waitedBefore): one rejected after no answer, one published once they
    // answered. Done today shows how long each waited.
    row('recDEMOQUEUE00009', 340, {
      [F.title]: 'Demo: Riverside Tech Futures',
      [F.type]: 'Add',
      [F.source]: 'Form',
      [F.status]: 'Rejected',
      [F.page]: '/communities',
      [F.targetTable]: COMMUNITIES,
      [F.targetRecord]: 'recDEMOCOMMUNITY2',
      [F.verdict]: 'Unsure',
      [F.reasons]: '- The page does not say whether it covers AI safety',
      [F.decidedAt]: iso(now - 3 * 3_600_000),
      [F.history]: JSON.stringify([
        {
          at: iso(now - 3 * 3_600_000),
          by: 'Bryce Demo',
          did: 'reject',
          reason: 'Not about AI safety',
        },
      ]),
      [F.proposal]: JSON.stringify({
        kind: 'add',
        name: 'Demo: Riverside Tech Futures',
        fields: { Name: 'Demo: Riverside Tech Futures' },
        reply: {
          to: 'kim.demo@example.org',
          name: 'Kim Demo',
          asked: {
            at: iso(now - 13 * 86_400_000 - 4 * 3_600_000),
            text: 'To what extent does the group discuss risks from advanced AI?',
            to: 'kim.demo@example.org',
            sent: {
              at: iso(now - 13 * 86_400_000 - 4 * 3_600_000),
              link: 'https://mail.google.com/mail/u/0/#all/demo0000000001',
            },
          },
        },
      }),
    }),
    row('recDEMOQUEUE00010', 200, {
      [F.title]: 'Demo: Lakeside AI Safety Circle',
      [F.type]: 'Add',
      [F.source]: 'Form',
      [F.status]: 'Applied',
      [F.page]: '/communities',
      [F.targetTable]: COMMUNITIES,
      [F.targetRecord]: 'recDEMOCOMMUNITY3',
      [F.verdict]: 'Publish',
      [F.reasons]: '- A local group meeting monthly on AI safety',
      [F.decidedAt]: iso(now - 5 * 3_600_000),
      [F.appliedAt]: iso(now - 5 * 3_600_000),
      [F.history]: JSON.stringify([
        { at: iso(now - 5 * 3_600_000), by: 'Bryce Demo', did: 'accept' },
      ]),
      [F.proposal]: JSON.stringify({
        kind: 'add',
        name: 'Demo: Lakeside AI Safety Circle',
        fields: { Name: 'Demo: Lakeside AI Safety Circle' },
        reply: {
          to: 'lee.demo@example.org',
          name: 'Lee Demo',
          asked: {
            at: iso(now - 8 * 86_400_000),
            text: 'Is the group still meeting?',
            to: 'lee.demo@example.org',
            sent: {
              at: iso(now - 8 * 86_400_000),
              link: 'https://mail.google.com/mail/u/0/#all/demo0000000002',
            },
            answer: {
              at: iso(now - 5 * 86_400_000 - 6 * 3_600_000),
              from: 'lee.demo@example.org',
              name: 'Lee Demo',
              text: 'Yes, every first Thursday. Our next one is on the 4th.',
              link: 'https://mail.google.com/mail/u/0/#all/demo0000000003',
            },
          },
        },
      }),
    }),
    // What Rob Demo did himself in the last days, for Bryce Demo's "Rob: 5
    // new" (src/lib/admin/queue-team-done.ts): published, and one of its
    // fields changed since; rejected; two fields of a live listing changed;
    // published; deleted.
    row('recDEMOQUEUE00061', 60, {
      [F.title]: 'Demo: Northside Alignment Meetup',
      [F.type]: 'Add',
      [F.source]: 'Comb',
      [F.status]: 'Applied',
      [F.page]: '/communities',
      [F.targetTable]: COMMUNITIES,
      [F.targetRecord]: 'recDEMOCOMMUNITY4',
      [F.verdict]: 'Publish',
      [F.decidedAt]: iso(now - 26 * 3_600_000),
      [F.appliedAt]: iso(now - 26 * 3_600_000),
      [F.history]: JSON.stringify([
        byRob(26, 'accept'),
        byRob(1, 'fix', { fields: ['Description'] }),
      ]),
      [F.proposal]: JSON.stringify({
        kind: 'add',
        name: 'Demo: Northside Alignment Meetup',
        fields: { Name: 'Demo: Northside Alignment Meetup' },
      }),
    }),
    row('recDEMOQUEUE00062', 80, {
      [F.title]: 'Demo: Prompt Engineering Bootcamp',
      [F.type]: 'Add',
      [F.source]: 'Comb',
      [F.status]: 'Rejected',
      [F.page]: '/events',
      [F.verdict]: 'Reject',
      [F.decidedAt]: iso(now - 27 * 3_600_000),
      [F.history]: JSON.stringify([byRob(27, 'reject')]),
      [F.proposal]: JSON.stringify({
        kind: 'add',
        name: 'Demo: Prompt Engineering Bootcamp',
        fields: { Name: 'Demo: Prompt Engineering Bootcamp' },
      }),
    }),
    row('recDEMOQUEUE00063', 90, {
      [F.title]: 'Demo: Northwind Safety Grants: grant size and deadline',
      [F.type]: 'Change',
      [F.source]: 'Broom',
      [F.status]: 'Applied',
      [F.page]: '/funding',
      [F.targetTable]: FUNDING,
      [F.targetRecord]: 'recDEMOFUNDING002',
      [F.verdict]: 'Fix',
      [F.decidedAt]: iso(now - 52 * 3_600_000),
      [F.appliedAt]: iso(now - 52 * 3_600_000),
      [F.history]: JSON.stringify([
        byRob(52, 'accept', { fields: ['Grant size (display)', 'Deadline'] }),
      ]),
      [F.proposal]: JSON.stringify({
        kind: 'change',
        table: FUNDING,
        record: 'recDEMOFUNDING002',
        page: '/funding',
        name: 'Demo: Northwind Safety Grants',
        changes: [
          {
            field: 'Grant size (display)',
            from: 'Past grants ~$5k – $100k',
            to: 'Past grants ~$5k – $250k',
          },
          { field: 'Deadline', from: inDays(3), to: inDays(30) },
        ],
      }),
    }),
    row('recDEMOQUEUE00064', 130, {
      [F.title]: 'Demo: Campus AI Safety Society',
      [F.type]: 'Add',
      [F.source]: 'Form',
      [F.status]: 'Applied',
      [F.page]: '/communities',
      [F.targetTable]: COMMUNITIES,
      [F.targetRecord]: 'recDEMOCOMMUNITY5',
      [F.verdict]: 'Publish',
      [F.decidedAt]: iso(now - 100 * 3_600_000),
      [F.appliedAt]: iso(now - 100 * 3_600_000),
      [F.history]: JSON.stringify([byRob(100, 'accept')]),
      [F.proposal]: JSON.stringify({
        kind: 'add',
        name: 'Demo: Campus AI Safety Society',
        fields: { Name: 'Demo: Campus AI Safety Society' },
      }),
    }),
    row('recDEMOQUEUE00065', 150, {
      [F.title]: 'Demo: Test Event',
      [F.type]: 'Add',
      [F.source]: 'Form',
      [F.status]: 'Closed',
      [F.page]: '/events',
      [F.history]: JSON.stringify([byRob(101, 'delete')]),
      [F.proposal]: JSON.stringify({
        kind: 'add',
        name: 'Demo: Test Event',
        fields: { Name: 'Demo: Test Event' },
      }),
    }),
  ])
  const records = {
    [EVENTS]: {
      recDEMOEVENT00001: unconference,
      recDEMOEVENT00002: readingGroup,
      recDEMOEVENT00003: {
        Name: 'Demo: Safety Careers Evening',
        URL: 'https://example.org/careers-evening',
        Description: 'Short talks on AI safety careers, then questions.',
        'Host name': 'Careers Club (demo)',
        'Start date': inDays(5),
        'End date': inDays(5),
        'Publish?': true,
      },
      ...Object.fromEntries(
        NORTHGATE.map((name, i) => [
          `recDEMONORTHGT00${i + 1}`,
          {
            Name: `Demo: ${name}`,
            URL: `https://example.org/northgate-${i + 1}`,
            Description:
              'An evening on AI safety, run by the same local group.',
            'Host name': 'Northgate (demo)',
            'Start date': inDays(20 + i * 7),
            'End date': inDays(20 + i * 7),
            Logo: [
              {
                id: `attDEMONORTHO0${i + 1}`,
                url: NORTHGATE_OLD,
                filename: 'northgate-old.png',
              },
            ],
            'Publish?': true,
          },
        ])
      ),
    },
    [COMMUNITIES]: {
      recDEMOCOMMUNITY1: {
        Name: 'Demo: Crypto and AI Builders',
        Link: 'https://example.org/crypto-ai',
        Description: 'A chat for people building trading bots.',
        Platform: ['Discord'],
        Logo: logo('attDEMOCOMMUNITY1', 'pin.svg'),
        'Activity level': 'Active',
        Sort: 15,
      },
      recDEMOCOMMUNITY2: {
        Name: 'Demo: Riverside Tech Futures',
        Link: 'https://example.org/riverside',
        Description: 'Monthly talks on where technology is heading.',
        Platform: ['In person'],
      },
      recDEMOCOMMUNITY3: {
        Name: 'Demo: Lakeside AI Safety Circle',
        Link: 'https://example.org/lakeside',
        Description: 'A local group that meets monthly to discuss AI safety.',
        Platform: ['In person'],
        'Activity level': 'Active',
        Location: 'Canada',
        Latitude: 61.0667,
        Longitude: -107.9917,
        Sort: 10,
        'Publish?': true,
      },
      // Communities keeps a manual order (Sort), so an addition there shows
      // its Position box: these two give it a list to sit in, one of them
      // with no logo.
      recDEMOCOMMUNITY4: {
        Name: 'Demo: Northside Alignment Meetup',
        Link: 'https://example.org/northside',
        Description: 'Evening talks on alignment research, every two weeks.',
        Platform: ['In person', 'Slack'],
        Logo: logo('attDEMOCOMMUNITY4', 'favicon.png'),
        'Activity level': 'Active',
        Location: 'Oxford, UK',
        Latitude: 51.752,
        Longitude: -1.2577,
        Sort: 20,
        'Publish?': true,
      },
      recDEMOCOMMUNITY5: {
        Name: 'Demo: Campus AI Safety Society',
        Link: 'https://example.org/campus',
        Description: 'A student society running reading groups on AI safety.',
        Platform: ['Discord'],
        Sort: 30,
        'Publish?': true,
      },
      // For the map under a community (PinSpot.tsx) and the communities map
      // editor: one on the very spot the Lakeside circle has, one with no
      // spot yet.
      recDEMOCOMMUNITY6: {
        Name: 'Demo: Maple AI Safety Meetups',
        Link: 'https://example.org/maple',
        Description: 'Monthly online meetups for people across Canada.',
        Platform: ['Discord'],
        Logo: logo('attDEMOCOMMUNITY6', 'favicon.png'),
        'Activity level': 'Active',
        Location: 'Canada',
        Latitude: 61.0667,
        Longitude: -107.9917,
        Sort: 12,
      },
      recDEMOCOMMUNITY7: {
        Name: 'Demo: Thames AI Safety Group',
        Link: 'https://example.org/thames',
        Description: 'A group in London that meets weekly.',
        Platform: ['In person'],
        Logo: logo('attDEMOCOMMUNITY7', 'favicon.png'),
        'Activity level': 'Active',
        Location: 'London, UK',
        Sort: 22,
      },
    },
    [FUNDING]: {
      recDEMOFUNDING001: {
        Name: 'Demo: Open Alignment Fund',
        Deadline: inDays(14),
        'Publish?': true,
      },
      recDEMOFUNDING002: {
        Name: 'Demo: Northwind Safety Grants',
        'Grant size (display)': 'Past grants ~$5k – $250k',
        'Grant min (USD)': 5000,
        'Grant max (USD)': 250000,
        'Publish?': true,
      },
    },
    // On the Field map, one of them hidden before it had a place: for the
    // map strip under a listing the search finds.
    [MAP]: Object.fromEntries(
      [
        ['Demo: Foundations Lab', 'Conceptual research', 42.6, 7.8],
        ['Demo: Agent Theory Group', 'Conceptual research', 40.5, 6.4],
        ['Demo: Policy Workshop', 'Governance', 12.4, 14.2],
        ['Demo: Retired Theory Circle', 'Conceptual research', null, null],
      ].map(([name, category, x, y], i) => [
        `recDEMOMAPORG000${i + 1}`,
        {
          'Long name': name,
          'Short name': name.replace('Demo: ', ''),
          Link: `https://example.org/map-${i + 1}`,
          Description: 'A made-up organization for the local demo.',
          Category: [category],
          Status: 'Active',
          Scale: 'Medium',
          ...(x === null ? { 'Hide?': true } : { x, y, 'Publish?': true }),
        },
      ])
    ),
  }
  return { queue, records }
}

/** The people the demo signs in as: one who decides, a teammate who decides
 *  and can have a decision checked, and one whose decisions are all checked
 *  first. None is a real account. */
export const DEMO_USERS = [
  {
    email: 'bryce.demo@example.org',
    name: 'Bryce Demo',
    access: {
      queue: 'edit',
      manageUsers: 'edit',
      mapEditor: 'edit',
      communitiesMapEditor: 'edit',
    },
  },
  {
    email: 'rob.demo@example.org',
    name: 'Rob Demo',
    access: { queue: 'choose' },
  },
  {
    email: 'sam.demo@example.org',
    name: 'Sam Demo',
    access: { queue: 'suggest' },
  },
]
