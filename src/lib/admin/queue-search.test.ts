import { describe, expect, it } from 'vitest'

import type { QueueItem } from './queue'
import {
  itemParts,
  markRanges,
  matchDoc,
  parseQuery,
  recordIdsIn,
  searchDoc,
  textsOf,
} from './queue-search'

const rid = (n: string) => `rec${n.padStart(14, '0')}`

function item(over: Partial<QueueItem>): QueueItem {
  return {
    id: rid('q1'),
    createdAt: '2026-09-17T00:00:00.000Z',
    title: 'PauseAI South Korea',
    type: 'Add',
    source: 'Comb',
    status: 'Pending',
    page: '/events',
    targetTable: 'tblAAAAAAAAAAAAAA',
    targetRecord: rid('live'),
    issueRow: null,
    sourceLink: null,
    sourceExcerpt: null,
    logo: null,
    fields: {
      Name: 'PauseAI South Korea',
      URL: 'https://luma.com/pauseai-smi8',
      Description: 'Casual session in Zürich for people concerned about AI.',
      Type: ['Meetup'],
      'Publish?': false,
    },
    name: 'PauseAI South Korea',
    url: 'https://luma.com/pauseai-smi8',
    changes: [],
    diff: null,
    summary: null,
    appliesTo: null,
    ruleWording: null,
    ruleWas: null,
    ruleTest: null,
    rulePublicPolicy: false,
    ruleInstant: null,
    rulePublic: null,
    rulePublicChoice: null,
    verdict: 'Publish',
    reasons: ['Fits the events page: an in-person meetup on AI risk.'],
    rejectChips: [],
    replyDraft: null,
    replyStatus: null,
    replyBox: 'bryce',
    saidBy: null,
    replyTo: null,
    replyAlso: [],
    noReply: null,
    alreadyReplied: null,
    asked: null,
    rejectReply: null,
    rejectDrafts: {},
    rejectReason: null,
    note: null,
    edits: null,
    decidedAt: null,
    appliedAt: null,
    error: null,
    reviewAgainOn: null,
    cameBackOn: null,
    flagUndo: false,
    flagWas: null,
    declined: false,
    reopening: null,
    pushback: null,
    reopened: null,
    declinedBefore: null,
    passed: null,
    ...over,
  }
}

function hit(i: QueueItem, query: string) {
  const doc = searchDoc(
    itemParts(i, { title: i.name ?? i.title, heading: i.title, page: i.page }),
    [i.id, i.targetRecord ?? '']
  )
  const q = parseQuery(query)
  if (!q) throw new Error('empty query')
  return matchDoc(doc, q)
}

describe('parseQuery', () => {
  it('is null for an empty box and folds each word once', () => {
    expect(parseQuery('')).toBeNull()
    expect(parseQuery('   ')).toBeNull()
    expect(parseQuery('  Zürich  zurich AI ')?.words).toEqual(['zurich', 'ai'])
  })

  it('drops a lone hyphen, which is no word', () => {
    expect(parseQuery('co - founding')?.words).toEqual(['co', 'founding'])
    expect(parseQuery(' - ')).toBeNull()
  })
})

describe('hyphens', () => {
  const sprint = item({
    name: 'AI Safety Co-founding Sprint',
    title: 'AI Safety Co-founding Sprint',
    fields: { Description: 'Meet a cofounder in San Francisco.' },
  })

  it('finds a hyphenated word typed without its hyphen, and back', () => {
    expect(hit(sprint, 'cofounding')?.inName).toBe(true)
    expect(hit(sprint, 'co-founding')?.inName).toBe(true)
    expect(hit(sprint, 'co-founder')).not.toBeNull()
    expect(hit(sprint, 'cof')?.inName).toBe(true)
  })

  it('still finds the part after a hyphen as a word of its own', () => {
    expect(hit(sprint, 'founding')?.inName).toBe(true)
    // A hyphen typed where none can sit finds nothing new.
    expect(hit(sprint, 'sprin-t')?.inName).toBe(true)
    expect(hit(sprint, 'ounding')).toBeNull()
  })

  it('marks the whole stretch, hyphen and all', () => {
    expect(markRanges('AI Safety Co-founding Sprint', ['cofounding'])).toEqual([
      [10, 21],
    ])
    expect(markRanges('Cofounder', ['co-founder'])).toEqual([[0, 9]])
  })
})

describe('matchDoc', () => {
  it('finds a word at the start of a word, in any case, accents aside', () => {
    expect(hit(item({}), 'pause')).not.toBeNull()
    expect(hit(item({}), 'KOREA')).not.toBeNull()
    expect(hit(item({}), 'zurich')).not.toBeNull()
    expect(hit(item({}), 'zür')).not.toBeNull()
    // "ai" starts no word here except "AI" itself; "sai" starts none.
    expect(hit(item({}), 'sai')).toBeNull()
  })

  it('needs every word, each found anywhere', () => {
    expect(hit(item({}), 'pause meetup')).not.toBeNull()
    expect(hit(item({}), 'pause jobs')).toBeNull()
  })

  it('puts a match in the name ahead of one elsewhere', () => {
    expect(hit(item({}), 'pause korea')?.inName).toBe(true)
    expect(hit(item({}), 'pause meetup')?.inName).toBe(false)
    expect(hit(item({}), 'events')?.inName).toBe(false)
    const i = item({})
    expect(hit(i, `pause ${i.id}`)?.inName).toBe(true)
  })

  it('finds the page and the verdict, which the row shows already', () => {
    expect(hit(item({}), '/events')?.excerpt).toBeNull()
    expect(hit(item({}), 'events')?.excerpt).toBeNull()
    expect(hit(item({}), 'publish')?.excerpt).toBeNull()
    expect(hit(item({}), '/jobs')).toBeNull()
  })

  it('gives an excerpt when a word is found off the row', () => {
    const h = hit(item({}), 'pause casual')
    expect(h?.excerpt?.label).toBe('Description')
    expect(h?.excerpt?.text).toMatch(/^Casual session/)
    expect(h?.excerpt?.marks).toEqual([[0, 6]])
    expect(hit(item({}), 'risk')?.excerpt?.label).toBe('Fable')
  })

  it('searches a Change by its field and both values', () => {
    const change = item({
      type: 'Change',
      source: 'Broom',
      title: 'Apart Research: deadline has passed',
      name: 'Apart Research',
      fields: null,
      changes: [
        { field: 'Deadline', from: '2026-09-01', to: '2026-10-15' },
        { field: 'Location', from: 'London, UK', to: 'Berlin, Germany' },
      ],
    })
    expect(hit(change, 'berlin')?.excerpt?.label).toBe('Location')
    expect(hit(change, 'london')?.excerpt?.label).toBe('Location (now)')
    expect(hit(change, 'deadline')?.excerpt?.label).toBe('Finding')
    expect(hit(change, 'apart')?.excerpt).toBeNull()
  })

  it('finds the sender of a request and the edits already made', () => {
    const request = item({
      source: 'Discord',
      saidBy: {
        name: 'Mick Zijdel',
        handle: 'harhux',
        when: null,
        how: null,
        where: null,
        avatar: null,
      },
      sourceExcerpt: 'Could you add our reading group?',
      edits: { Name: 'Reading group Utrecht' },
    })
    expect(hit(request, 'harhux')?.excerpt?.label).toBe('From')
    expect(hit(request, 'reading')?.excerpt?.label).toBe('Name')
    expect(hit(request, 'utrecht')).not.toBeNull()
    expect(hit(request, 'could')?.excerpt?.label).toBe('Message')
  })

  it('finds what Fable checked on a requested change', () => {
    const correction = item({
      type: 'Change',
      source: 'Form',
      verdict: 'Dismiss',
      checked: [
        {
          claim: 'The group is not focused on AI safety',
          found: 'Its site says it covers the full spectrum of AI safety.',
          supports: 'no',
          sources: ['https://aisafetybrazil.org/'],
        },
      ],
    })
    expect(hit(correction, 'spectrum')?.excerpt?.label).toBe('Fable checked')
    expect(hit(item({}), 'spectrum')).toBeNull()
  })

  it('reads the source text the way the page words it', () => {
    const comb = item({
      sourceExcerpt:
        'BlueDot Slack #05, posted 7 September 2026 00:06 UTC+01:00',
    })
    const doc = searchDoc(
      itemParts(comb, {
        title: comb.title,
        heading: comb.title,
        page: comb.page,
        source: 'BlueDot Slack #05, posted 7 September 2026',
      }),
      [comb.id]
    )
    const found = matchDoc(doc, parseQuery('bluedot')!)
    expect(found?.excerpt?.label).toBe('Found')
    expect(found?.excerpt?.text).toBe(
      'BlueDot Slack #05, posted 7 September 2026'
    )
    expect(matchDoc(doc, parseQuery('utc')!)).toBeNull()
  })

  it('matches a record id only in full', () => {
    const i = item({})
    expect(hit(i, i.id)).not.toBeNull()
    expect(hit(i, rid('live'))).not.toBeNull()
    expect(hit(i, rid('other'))).toBeNull()
    // A bare "rec" is an ordinary word, found nowhere here.
    expect(hit(i, 'rec')).toBeNull()
  })

  it('finds a record id in the brackets or the link it was copied with', () => {
    const i = item({})
    expect(hit(i, `(${rid('live')})`)).not.toBeNull()
    expect(hit(i, `${rid('live')},`)).not.toBeNull()
    expect(
      hit(i, `https://airtable.com/appX/tblY/viwZ/${rid('live')}?blocks=hide`)
    ).not.toBeNull()
    expect(hit(i, `https://aisafety.com/events#${rid('live')}`)).not.toBeNull()
    expect(hit(i, `(${rid('other')})`)).toBeNull()
    // Longer than an id: an ordinary word.
    expect(hit(i, `${rid('live')}x`)).toBeNull()
  })
})

describe('recordIdsIn', () => {
  it('gives the ids as written, each once', () => {
    expect(recordIdsIn('recLfD9z9MnrA9987')).toEqual(['recLfD9z9MnrA9987'])
    expect(
      recordIdsIn('the 2027 round (reckjoC9BgXtFz1I9) and recLfD9z9MnrA9987')
    ).toEqual(['reckjoC9BgXtFz1I9', 'recLfD9z9MnrA9987'])
    expect(recordIdsIn('recLfD9z9MnrA9987 recLfD9z9MnrA9987')).toEqual([
      'recLfD9z9MnrA9987',
    ])
    expect(
      recordIdsIn('https://aisafety.com/training#recLfD9z9MnrA9987')
    ).toEqual(['recLfD9z9MnrA9987'])
  })

  it('leaves ordinary words alone', () => {
    expect(recordIdsIn('')).toEqual([])
    expect(recordIdsIn('record recurring pauseai')).toEqual([])
    // One character short, and one too many.
    expect(recordIdsIn('recLfD9z9MnrA998 recLfD9z9MnrA99870')).toEqual([])
  })
})

describe('markRanges', () => {
  it('marks each match, merging overlaps', () => {
    expect(markRanges('PauseAI South Korea', ['pause', 'so'])).toEqual([
      [0, 5],
      [8, 10],
    ])
    expect(markRanges('Pause pause', ['pau', 'pause'])).toEqual([
      [0, 5],
      [6, 11],
    ])
    expect(markRanges('Anything', [])).toEqual([])
  })

  it('marks the original characters when accents are folded', () => {
    expect(markRanges('Café Zürich', ['zurich'])).toEqual([[5, 11]])
    // Decomposed input: the accent is its own code unit, and stays marked.
    const text = 'Zu\u0308rich'
    expect(markRanges(text, ['zurich'])).toEqual([[0, text.length]])
  })
})

describe('textsOf', () => {
  it('reads text, numbers, lists and file names, not ticks', () => {
    expect(textsOf(' ')).toEqual([])
    expect(textsOf(['Course', 'Online'])).toEqual(['Course', 'Online'])
    expect(textsOf(42)).toEqual(['42'])
    expect(textsOf(true)).toEqual([])
    expect(textsOf([{ url: 'https://x', filename: 'logo.png' }])).toEqual([
      'logo.png',
    ])
  })
})

describe('a change proposed in the Queue chat', () => {
  const proposed = item({
    type: 'Change',
    source: 'Queue chat',
    chatBy: 'Rob Grayson',
    sourceExcerpt: 'The page now gives 12 December.',
  })
  it('is found by its words, labelled as the chat’s', () => {
    expect(hit(proposed, 'december')?.excerpt?.label).toBe('Queue chat')
  })
  it('is found by who proposed it', () => {
    expect(hit(proposed, 'grayson')).not.toBeNull()
    expect(
      hit(item({ source: 'Queue chat', chatBy: 'Rob Grayson' }), 'gray')
    ).not.toBeNull()
    // And an item nobody proposed in the chat has no such part.
    expect(hit(item({}), 'grayson')).toBeNull()
  })
})

describe('a change filed with "Change a listing"', () => {
  it('is found by who filed it', () => {
    const filed = item({
      type: 'Change',
      source: 'Form',
      filedBy: 'Rob Grayson',
    })
    expect(hit(filed, 'grayson')?.excerpt?.label).toBe('Filed by')
    expect(hit(item({ type: 'Change', source: 'Form' }), 'grayson')).toBeNull()
  })
})

describe('an item whose listing goes by another name now', () => {
  const doc = searchDoc(
    itemParts(item({}), {
      title: 'PauseAI Seoul (Boston)',
      was: 'PauseAI South Korea',
      heading: null,
      page: '/events',
    }),
    []
  )
  const find = (text: string) => {
    const q = parseQuery(text)
    return q && matchDoc(doc, q)
  }

  it('is found by the name on its row', () => {
    expect(find('seoul boston')).toEqual({ inName: true, excerpt: null })
  })

  it('is still found by the name it arrived with, which says so', () => {
    const hit = find('south korea')
    expect(hit?.inName).toBe(false)
    expect(hit?.excerpt?.label).toBe('Earlier name')
  })
})
