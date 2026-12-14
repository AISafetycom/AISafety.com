import { describe, expect, it } from 'vitest'
import {
  editBoxText,
  editChanges,
  HAND_EDIT,
  handEditOf,
  ownChatRule,
  RULE_CHAT_BY,
  ruleChatByOf,
  ruleEditsOf,
  ruleMarkOf,
  rewriteRuleEdit,
  shownEdit,
  withOwnRules,
} from './queue-rule-edits'

describe('ruleMarkOf', () => {
  it('reads a rule proposed in a teammate’s chat, with the name beside it', () => {
    expect(
      ruleMarkOf({
        why: 'Proposed in the Queue chat by Rob Grayson (rob@example.org): …',
        rows: [],
        at: '2026-11-30T03:00:00Z',
        chat: 'rob@example.org',
        name: 'Rob Grayson',
      })
    ).toEqual({ chat: true, name: 'Rob Grayson' })
  })
  it('reads one drafted from a teammate’s decision', () => {
    expect(ruleMarkOf({ why: 'x', rows: ['recA'], at: 'y' })).toEqual({
      chat: false,
      name: null,
    })
  })
  it('never reads the address out, and shows a name as a name', () => {
    const mark = ruleMarkOf({ chat: 'rob@example.org', name: 'Rob <b>"x"</b>' })
    expect(mark).toEqual({ chat: true, name: 'Rob b x b' })
    expect(JSON.stringify(mark)).not.toContain('@')
    expect(ruleMarkOf({ chat: 'rob@example.org', name: 7 })?.name).toBeNull()
  })
  it('is nothing for a rule with no mark', () => {
    for (const none of [undefined, null, true, 'yes', ['x']]) {
      expect(ruleMarkOf(none)).toBeNull()
    }
  })
})

describe('ruleEditsOf', () => {
  it('reads the edits the worker would carry out', () => {
    const edits = [{ file: '~/Comb/review-rules.md', find: 'a', replace: 'b' }]
    expect(ruleEditsOf(edits)).toEqual(edits)
    // Only what an edit is: nothing else rides along.
    expect(ruleEditsOf([{ ...edits[0], note: 'x' }])).toEqual(edits)
  })
  it('is null when there are none, or one is not an edit', () => {
    for (const bad of [
      undefined,
      null,
      [],
      'edits',
      [{ file: 'f', find: 'a' }],
      [{ file: 'f', find: 'a', replace: 7 }],
      [{ file: 'f', find: 'a', replace: 'b' }, 'x'],
    ]) {
      expect(ruleEditsOf(bad)).toBeNull()
    }
  })
})

describe('shownEdit', () => {
  it('shows the lines an edit adds, leaving out the lines that only place it', () => {
    expect(
      shownEdit({
        file: '~/Queue/chat-lessons.md',
        find: '## Dates\n',
        replace: '## Dates\n- Write 4 February 2026, never "Feb 4".\n',
      })
    ).toEqual({
      file: 'Queue/chat-lessons.md',
      out: '',
      in: '- Write 4 February 2026, never "Feb 4".',
    })
  })
  it('shows what a rewrite takes out and what it puts in', () => {
    expect(
      shownEdit({
        file: '~/Comb/review-rules.md',
        find: 'Before.\n- List every meetup.\n- Skip paid courses.\nAfter.',
        replace:
          'Before.\n- List every public meetup.\n- List paid courses too.\n- Never list a private group.\nAfter.',
      })
    ).toEqual({
      file: 'Comb/review-rules.md',
      out: '- List every meetup.\n- Skip paid courses.',
      in: '- List every public meetup.\n- List paid courses too.\n- Never list a private group.',
    })
  })
  it('shows a line changed in the middle as the whole old and new line', () => {
    expect(
      shownEdit({
        file: 'f.md',
        find: 'a\nLimit 180.\nc',
        replace: 'a\nLimit 220.\nc',
      })
    ).toEqual({ file: 'f.md', out: 'Limit 180.', in: 'Limit 220.' })
  })
  it('shows an edit that only takes words out', () => {
    expect(
      shownEdit({
        file: 'f.md',
        find: 'keep\ndrop this\nkeep too',
        replace: 'keep\nkeep too',
      })
    ).toEqual({ file: 'f.md', out: 'drop this', in: '' })
  })
  it('hides nothing that changes', () => {
    // A line that both texts start and end with is counted once: the
    // middle is what differs.
    expect(
      shownEdit({ file: 'f.md', find: 'x\nx', replace: 'x\nnew\nx' })
    ).toEqual({ file: 'f.md', out: '', in: 'new' })
    expect(
      shownEdit({ file: 'f', find: 'same\nsame\nsame', replace: 'same\nsame' })
    ).toEqual({ file: 'f', out: 'same', in: '' })
    // Nothing in common: the whole of both.
    expect(
      shownEdit({ file: 'f', find: 'one line', replace: 'another line' })
    ).toEqual({ file: 'f', out: 'one line', in: 'another line' })
    expect(
      shownEdit({ file: 'f', find: '', replace: 'all new\ntext' })
    ).toEqual({
      file: 'f',
      out: '',
      in: 'all new\ntext',
    })
    // What is left out is the same on both sides: with the cut lines put
    // back around them, `out` and `in` are the edit's own two texts.
    const edit = {
      file: 'f',
      find: 'a\nb\nc\nd\ne',
      replace: 'a\nB\nC\nC2\nd\ne',
    }
    const shown = shownEdit(edit)
    expect(`a\n${shown.out}\nd\ne`).toBe(edit.find)
    expect(`a\n${shown.in}\nd\ne`).toBe(edit.replace)
  })
})

describe('editChanges', () => {
  it('says when an edit would change nothing', () => {
    expect(editChanges({ file: 'f', find: 'a', replace: 'a' })).toBe(false)
    expect(editChanges({ file: 'f', find: 'a', replace: 'a ' })).toBe(true)
  })
})

describe('whose own chat drafted a rule', () => {
  const MARK = {
    why: 'Proposed in the Queue chat by Rob Grayson (rob@example.org): …',
    rows: [],
    at: '2026-12-07T03:00:00Z',
    chat: ' Rob@Example.org ',
    name: 'Rob Grayson',
  }

  it('reads the address the mark holds, in lower case', () => {
    expect(ruleChatByOf(MARK)).toBe('rob@example.org')
    // A rule drafted from a decision names no chat; nothing else counts.
    expect(ruleChatByOf({ ...MARK, chat: '' })).toBeNull()
    expect(ruleChatByOf({ ...MARK, chat: 'Rob Grayson' })).toBeNull()
    expect(ruleChatByOf({ ...MARK, chat: 7 })).toBeNull()
    expect(ruleChatByOf(null)).toBeNull()
  })

  it('makes it theirs alone, and only a rule', () => {
    const rule = { type: 'Rule', [RULE_CHAT_BY]: 'rob@example.org' }
    expect(ownChatRule(rule, 'ROB@example.org ')).toBe(true)
    expect(ownChatRule(rule, 'mel@example.org')).toBe(false)
    expect(ownChatRule(rule, null)).toBe(false)
    expect(ownChatRule(rule, '')).toBe(false)
    expect(ownChatRule({ ...rule, type: 'Change' }, 'rob@example.org')).toBe(
      false
    )
    expect(
      ownChatRule({ type: 'Rule', [RULE_CHAT_BY]: null }, 'rob@example.org')
    ).toBe(false)
  })

  it('marks it for that person’s page, leaving the items read as they were', () => {
    const mark = { chat: true, name: 'Rob Grayson' }
    const items = [
      {
        id: 'a',
        type: 'Rule',
        ruleMark: mark,
        [RULE_CHAT_BY]: 'rob@example.org',
      },
      {
        id: 'b',
        type: 'Rule',
        ruleMark: mark,
        [RULE_CHAT_BY]: 'mel@example.org',
      },
      { id: 'c', type: 'Rule', ruleMark: null, [RULE_CHAT_BY]: null },
    ]
    const out = withOwnRules(items, 'rob@example.org')
    expect(out.map(i => i.ruleMark)).toEqual([
      { chat: true, name: 'Rob Grayson', own: true },
      mark,
      null,
    ])
    expect(items[0].ruleMark).toEqual(mark)
    expect(out[1]).toBe(items[1])
    // The address stays off the page: JSON leaves the symbol out.
    expect(JSON.stringify(out)).not.toContain('example.org')
  })
})

// Bryce, 9 Dec 2026: "Let's make the exact rules editable manually."
describe('a rule’s wording typed on its card', () => {
  const ANCHOR = '## Grants'
  const OLD = '- Grant min and max are\n  the page’s exact amounts.'
  const MINE = '- Grant min and max are the card’s rounded figures.'
  const edit = {
    file: '~/Broom/review-rules.md',
    find: `${ANCHOR}\nAfter.`,
    replace: `${ANCHOR}\n${OLD}\nAfter.`,
  }
  const HAND = { at: '2026-12-09T10:00:00.000Z', by: 'Bryce Robertson' }
  const rule = (over: Record<string, unknown> = {}) => ({
    kind: 'rule',
    title: 'Grant min and max',
    summary: 'Use the card’s figures.',
    applies_to: 'Fable Review of Broom’s flags (Broom/review-rules.md)',
    wording: '- Grant min and max are the page’s exact amounts.',
    was: null,
    diff: '--- a/Broom/review-rules.md',
    edits: [edit],
    replay: { for: 'rule:Broom/review-rules.md:abc', checked: 42 },
    based_on: ['recA'],
    ...over,
  })

  it('opens the box on the lines the edit puts in, as written in the file', () => {
    expect(editBoxText(edit)).toBe(OLD)
    // A rewrite: only its new lines, not the ones that place it.
    expect(
      editBoxText({ file: 'f', find: 'a\nold\nc', replace: 'a\nnew\nc' })
    ).toBe('new')
    // Nothing to type over in an edit that only takes words out.
    expect(
      editBoxText({ file: 'f', find: 'a\ndrop\nc', replace: 'a\nc' })
    ).toBeNull()
  })

  it('puts his words where the old ones were, after the same anchor', () => {
    const out = rewriteRuleEdit(rule(), 0, MINE, HAND)
    expect(out?.edits).toEqual([
      { ...edit, replace: `${ANCHOR}\n${MINE}\nAfter.` },
    ])
    expect(out?.[HAND_EDIT]).toEqual(HAND)
    // The card says what the edits now write; the old test and diff go.
    expect(out?.wording).toBe(MINE)
    expect(out?.was).toBeNull()
    expect(out).not.toHaveProperty('replay')
    expect(out).not.toHaveProperty('diff')
    // The rest of the rule stays as it was.
    expect(out?.title).toBe('Grant min and max')
    expect(out?.summary).toBe('Use the card’s figures.')
    expect(out?.based_on).toEqual(['recA'])
  })

  it('tidies the box’s line ends and keeps indentation', () => {
    const out = rewriteRuleEdit(
      rule(),
      0,
      '\r\n- First line   \r\n    still the first\n\n',
      HAND
    )
    expect((out?.edits as { replace: string }[])[0].replace).toBe(
      `${ANCHOR}\n- First line\n    still the first\nAfter.`
    )
    expect(out?.wording).toBe('- First line still the first')
  })

  it('leaves a marked rule’s card text for the Mac to write from the edits', () => {
    const out = rewriteRuleEdit(
      rule({ bryce_applies: { why: 'x', chat: 'rob@example.org' } }),
      0,
      MINE,
      HAND
    )
    expect(out).not.toHaveProperty('wording')
    expect(out).not.toHaveProperty('was')
    expect(out).not.toHaveProperty('diff')
    expect(out?.bryce_applies).toEqual({ why: 'x', chat: 'rob@example.org' })
  })

  it('changes only the edit it was typed in, keeping what rides on each', () => {
    const second = {
      file: '~/Broom/review-rules.md',
      find: 'x\nold\ny',
      replace: 'x\nnew\ny',
      sha: 'abc',
    }
    const out = rewriteRuleEdit(
      rule({ edits: [edit, second] }),
      1,
      'newer',
      HAND
    )
    expect(out?.edits).toEqual([edit, { ...second, replace: 'x\nnewer\ny' }])
    expect(out?.wording).toBe(`${readableOld()}\n\nnewer`)
    expect(out?.was).toBe('old')
  })

  it('is nothing when the words are the same', () => {
    expect(rewriteRuleEdit(rule(), 0, `${OLD}\n`, HAND)).toBeNull()
  })

  it('refuses what can’t go in, with a sentence for the page', () => {
    expect(() => rewriteRuleEdit(rule(), 0, '  \n ', HAND)).toThrow(/empty/)
    expect(() => rewriteRuleEdit(rule(), 0, 'x'.repeat(20001), HAND)).toThrow(
      /longer/
    )
    // Typed back to what the file says: Apply would change nothing.
    expect(() =>
      rewriteRuleEdit(
        rule({
          edits: [{ file: 'f', find: 'a\nold\nc', replace: 'a\nnew\nc' }],
        }),
        0,
        'old',
        HAND
      )
    ).toThrow(/says already/)
    expect(() =>
      rewriteRuleEdit(
        rule({ edits: [{ file: 'f', find: 'a\ndrop\nc', replace: 'a\nc' }] }),
        0,
        'x',
        HAND
      )
    ).toThrow(/only takes words out/)
    expect(() => rewriteRuleEdit(rule(), 3, 'x', HAND)).toThrow(
      /could not be read/
    )
    expect(() =>
      rewriteRuleEdit(rule({ edits: [{ file: 'f' }] }), 0, 'x', HAND)
    ).toThrow(/could not be read/)
    // The public page holds its text in a template literal.
    expect(() =>
      rewriteRuleEdit(
        rule({
          edits: [
            { file: '~/Comb/listing-policy.md', find: 'a', replace: 'a\nb' },
          ],
        }),
        0,
        'Use `code`.',
        HAND
      )
    ).toThrow(/backtick/)
  })

  it('reads who typed it, as a name only', () => {
    expect(handEditOf(HAND)).toEqual(HAND)
    expect(handEditOf({ at: 'x', by: 7 })).toEqual({ at: 'x', by: null })
    for (const none of [undefined, null, 'yes', { by: 'Bryce' }]) {
      expect(handEditOf(none)).toBeNull()
    }
  })

  function readableOld() {
    return '- Grant min and max are the page’s exact amounts.'
  }
})
