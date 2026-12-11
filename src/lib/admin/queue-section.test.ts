import { describe, expect, it } from 'vitest'
import {
  finderLabel,
  markFiled,
  sourceSection,
  teamFinder,
} from './queue-section'

// Source lines as the Queue table holds them (11 Dec 2026).
const ROB_DROP =
  'Rob via /drop in the Claude app, posted 3 December 2026 12:08 UTC+09:00'
const BRYCE_DROP =
  'Bryce via /drop in the Claude app, posted 28 November 2026 06:29 UTC+00:00'
const OLD_DROP =
  'Bryce via /drop (Claude app) Claude app, posted 10 September 2026 21:47 UTC+01:00'
const HAND_MADE =
  'Record created from the Kairos Pathfinder groups directory (https://pathfinder.kairos-project.org/) during a check for groups missing from /communities.\nhttps://pathfinder.kairos-project.org/'
const CRAWLED =
  'AI Safety Founders (Slack) #opportunities, posted 2 December 2026\nhttps://example.slack.com/archives/C1/p1'
const DISCORD_ASK =
  "Veronica (@veronica0548) on Discord (DM to Bryce), passed on by the Queue's Discord intake"

const add = (source: string, sourceExcerpt: string | null) => ({
  type: 'Add',
  source,
  sourceExcerpt,
})

describe('teamFinder', () => {
  it('names who filed a change from the Queue chat or /change', () => {
    expect(
      teamFinder({
        type: 'Change',
        source: 'Queue chat',
        chatBy: 'Rob Grayson',
      })
    ).toEqual({ by: 'Rob Grayson' })
  })
  it('is still a team find when a chat row names nobody', () => {
    expect(teamFinder({ type: 'Change', source: 'Queue chat' })).toEqual({
      by: null,
    })
  })
  it('names who dropped a listing from the Claude app', () => {
    expect(teamFinder(add('Comb', ROB_DROP))).toEqual({ by: 'Rob' })
    expect(teamFinder(add('Comb', BRYCE_DROP))).toEqual({ by: 'Bryce' })
    expect(teamFinder(add('Comb', OLD_DROP))).toEqual({ by: 'Bryce' })
  })
  it('counts a listing a Claude session made by hand, naming nobody', () => {
    expect(teamFinder(add('Comb', HAND_MADE))).toEqual({ by: null })
  })
  it('leaves what Comb found, and outside requests, alone', () => {
    expect(teamFinder(add('Comb', CRAWLED))).toBeNull()
    expect(teamFinder(add('Comb', null))).toBeNull()
    expect(teamFinder(add('Discord', DISCORD_ASK))).toBeNull()
    expect(teamFinder(add('Form', 'Please add our group'))).toBeNull()
    expect(teamFinder(add('Email', ROB_DROP))).toBeNull()
  })
  it('reads only the first line, and only on an addition', () => {
    expect(teamFinder(add('Comb', `${CRAWLED}\n${ROB_DROP}`))).toBeNull()
    // Fable Review's "Also fix" rows are Comb changes: Comb's, not the team's.
    expect(
      teamFinder({ type: 'Change', source: 'Comb', sourceExcerpt: ROB_DROP })
    ).toBeNull()
  })
})

describe('sourceSection', () => {
  it('puts what the team filed in Team finds', () => {
    expect(sourceSection({ type: 'Change', source: 'Queue chat' })).toBe(
      'teamFinds'
    )
    expect(sourceSection(add('Comb', BRYCE_DROP))).toBe('teamFinds')
    expect(sourceSection(add('Comb', HAND_MADE))).toBe('teamFinds')
  })
  it('keeps the other sections as they were', () => {
    expect(sourceSection({ type: 'Rule', source: 'Teach' })).toBe('rules')
    expect(sourceSection({ type: 'Change', source: 'Teach' })).toBe('rules')
    expect(sourceSection({ type: 'Change', source: 'Broom' })).toBe('broom')
    expect(sourceSection(add('Comb', CRAWLED))).toBe('comb')
    expect(sourceSection({ type: 'Change', source: 'Comb' })).toBe('comb')
    expect(sourceSection(add('Form', null))).toBe('requests')
    expect(sourceSection(add('Email', null))).toBe('requests')
    expect(sourceSection(add('Discord', DISCORD_ASK))).toBe('requests')
  })
})

describe('a change filed with "Change a listing"', () => {
  // Site corrections row id → who filed it (change-filed.ts filedChanges).
  const NAMES = { recCORRECTION0001: 'Rob Grayson' }
  const form = (correction: string | null) => ({
    type: 'Change',
    source: 'Form',
    sourceExcerpt: 'Filed by Rob Grayson with "Change a listing" …',
    correction,
  })

  it('is a team find, by whoever the popup noted', () => {
    const [item] = markFiled([form('recCORRECTION0001')], NAMES)
    expect(item.filedBy).toBe('Rob Grayson')
    expect(teamFinder(item)).toEqual({ by: 'Rob Grayson' })
    expect(sourceSection(item)).toBe('teamFinds')
  })
  it('stays a request when the popup noted nothing for its row', () => {
    // A visitor who types "Filed by Rob" into the public form gets no note.
    const [visitor] = markFiled([form('recSOMEONEELSE001')], NAMES)
    expect(visitor.filedBy).toBeUndefined()
    expect(sourceSection(visitor)).toBe('requests')
    const [noRow] = markFiled([form(null)], NAMES)
    expect(sourceSection(noRow)).toBe('requests')
    expect(sourceSection(markFiled([form('constructor')], NAMES)[0])).toBe(
      'requests'
    )
  })
  it('marks only Form items', () => {
    const email = { ...form('recCORRECTION0001'), source: 'Email' }
    expect(markFiled([email], NAMES)[0]).toBe(email)
  })
})

describe('finderLabel', () => {
  it('gives the first name, or says it was made by hand', () => {
    expect(finderLabel('Rob Grayson')).toBe('by Rob')
    expect(finderLabel('Bryce')).toBe('by Bryce')
    expect(finderLabel(null)).toBe('by hand')
    expect(finderLabel('  ')).toBe('by hand')
  })
})
