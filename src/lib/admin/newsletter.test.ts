import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  addRowsRaw,
  cardBlocks,
  cardGroups,
  contentChecks,
  contentDigest,
  designOf,
  DraftProblemError,
  FieldError,
  FitError,
  formatLocal,
  isLiveCampaign,
  lastIssueSent,
  liveCampaignsNamed,
  previewText,
  RemoveCardError,
  PutBackError,
  removalCopy,
  removeCardHtml,
  removedCards,
  removedSections,
  removeSectionHtml,
  restoreSectionHtml,
  sectionRemovalCopy,
  type RemovedSectionCopy,
  ReorderError,
  restoreCardHtml,
  reorderHtml,
  sendTestCopy,
  setFieldsHtml,
  setFitHtml,
  setNoteHtml,
  setHeadingHtml,
  setIntroHtml,
  slotIcon,
  TestSendError,
  baseIssueName,
  editLockFor,
  groupSends,
  holdsAt,
  parseWaveSegments,
  scheduleWaves,
  sdateInstant,
  sendDelayMinutes,
  stopActionsFor,
  sumIssues,
  waveCampaignName,
  waveList,
  waveOf,
  waveProgress,
  waveSchedule,
  wavesStillToGo,
  waveTags,
  waveTiming,
} from './newsletter'
import { createHash } from 'node:crypto'
import cardEdit from './__fixtures__/newsletter-card-edit.json'
import cardRemove from './__fixtures__/newsletter-card-remove.json'
import cardPutBack from './__fixtures__/newsletter-card-put-back.json'
import siteCardEdit from './__fixtures__/newsletter-site-card-edit.json'
import headingEdit from './__fixtures__/newsletter-heading-edit.json'
import introEdit from './__fixtures__/newsletter-intro-edit.json'
import sectionRemove from './__fixtures__/newsletter-section-remove.json'
import addRow from './__fixtures__/newsletter-card-add-row.json'
import addRowOld from './__fixtures__/newsletter-card-add-row-old-rows.json'
import noteEdit from './__fixtures__/newsletter-note-edit.json'

// Fixtures generated with the pipeline's own function
// (~/Newsletter/ac.py content_digest) on 3 September 2026. The two sides
// MUST agree, or every draft would fail verification on the admin page.
describe('contentDigest (mirrors ac.py)', () => {
  it('matches the pipeline for plain content', () => {
    expect(contentDigest('plain')).toBe('a116c9ed46d62077')
  })
  it('ignores the marker itself and the trailing newline AC adds', () => {
    expect(
      contentDigest('<!--aisafety-issue:0000000000000000--><p>x &amp; y</p>\n')
    ).toBe('941b23541f13318e')
  })
  it('treats &amp; at any escaping depth as & (AC decodes one level per save)', () => {
    expect(contentDigest('<p>a &amp; b</p>')).toBe('a47ca84b5587983a')
    expect(contentDigest('<p>a &amp;amp; b</p>\n\n')).toBe('a47ca84b5587983a')
  })
  it('changes when the content changes', () => {
    expect(contentDigest('<p>a &amp; c</p>')).not.toBe('a47ca84b5587983a')
  })
})

describe('formatLocal', () => {
  it('renders the instant in the account offset, AC v1 sdate format', () => {
    const at = new Date('2026-09-03T11:44:54Z')
    expect(formatLocal(at, '-05:00')).toBe('2026-09-03 06:44:54')
    expect(formatLocal(at, '+00:00')).toBe('2026-09-03 11:44:54')
    expect(formatLocal(at, '+05:30')).toBe('2026-09-03 17:14:54')
  })
  it('crosses the date line correctly', () => {
    expect(formatLocal(new Date('2026-09-03T02:10:00Z'), '-05:00')).toBe(
      '2026-09-02 21:10:00'
    )
  })
})

/* ─── Reorderable cards (mirrors ~/Newsletter/render.py reorder_cards) ── */

function issue(groups: Array<{ id: string; label: string; keys: string[] }>) {
  // The shape render.py writes: markers around each card, one base64 JSON
  // manifest (groups + titles + the plain text as keyed segments) at the end.
  const cards = groups.flatMap(g =>
    g.keys.map(k => `<!--card:${g.id}:${k}--><div>${k}</div><!--/card-->`)
  )
  const manifest = {
    v: 1,
    groups: groups.map(g => ({
      id: g.id,
      label: g.label,
      cards: g.keys.map(k => ({ key: k, title: `Title ${k}` })),
    })),
    text: [
      { t: 'HEAD\n' },
      ...groups.flatMap(g => [
        { t: `== ${g.label} ==\n` },
        ...g.keys.map(k => ({ c: `${g.id}:${k}`, t: `* ${k}\n` })),
      ]),
      { t: 'TAIL\n' },
    ],
  }
  const b64 = Buffer.from(JSON.stringify(manifest)).toString('base64')
  const body = groups
    .map(
      g =>
        `<h2>${g.label}</h2>` +
        cards.filter(c => c.includes(`<!--card:${g.id}:`)).join('')
    )
    .join('')
  return `<html><body><p>intro</p>${body}<p>footer</p><!--aisafety-cards:${b64}-->\n</body></html>`
}

describe('cardGroups', () => {
  it('lists the cards per section in document order, with titles', () => {
    const html = issue([
      { id: 'g0', label: 'New events', keys: ['a', 'b', 'c'] },
    ])
    expect(cardGroups(html)).toEqual([
      {
        id: 'g0',
        label: 'New events',
        builtLabel: 'New events',
        heading: null,
        cards: [
          {
            key: 'a',
            title: 'Title a',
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
            key: 'b',
            title: 'Title b',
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
            key: 'c',
            title: 'Title c',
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
    ])
  })
  it('is null for emails without markers (built before 10 Sept 2026)', () => {
    expect(cardGroups('<html><body><p>old</p></body></html>')).toBeNull()
  })
})

describe('cardBlocks', () => {
  const block = (html: string, raw: string, gid: string, key: string) => {
    const start = html.indexOf(raw)
    return { gid, key, start, end: start + raw.length, raw }
  }
  it('finds each block with its section, key and place', () => {
    const a = '<!--card:g0:a--><div>a</div><!--/card-->'
    const b = '<!--card:g12:b_c-9-->\n<p>b</p>\n<!--/card-->'
    const html = `<p>intro</p>${a}<h2>Next</h2>${b}<p>footer</p>`
    expect(cardBlocks(html)).toEqual([
      block(html, a, 'g0', 'a'),
      block(html, b, 'g12', 'b_c-9'),
    ])
    expect(cardBlocks('<p>no cards</p>')).toEqual([])
    expect(cardBlocks('')).toEqual([])
  })
  it('ends a block at the first closing marker', () => {
    const first = '<!--card:g0:a-->x<!--card:g1:b-->y<!--/card-->'
    const html = `${first}z<!--/card-->`
    expect(cardBlocks(html)).toEqual([block(html, first, 'g0', 'a')])
  })
  it('keeps every character before the closing dashes in the key', () => {
    const dash = '<!--card:g0:a--->x<!--/card-->'
    expect(cardBlocks(dash)).toEqual([block(dash, dash, 'g0', 'a-')])
    const inner = '<!--card:g0:<!--card:g1:b-->x<!--/card-->'
    expect(cardBlocks(inner)).toEqual([
      block(inner, inner, 'g0', '<!--card:g1:b'),
    ])
  })
  it('skips markers that aren’t a whole card', () => {
    for (const html of [
      '<!--card:gx:a-->x<!--/card-->', // no section number
      '<!--card:g:a-->x<!--/card-->',
      '<!--card:g1a-->x<!--/card-->', // no colon after it
      '<!--card:g1:-->x<!--/card-->', // no key
      '<!--card:g1:a>x<!--/card-->', // opening marker not closed
      '<!--card:g1:a',
      '<!--card:g1:a-->x', // no closing marker
      '<!--card:g1',
    ])
      expect(cardBlocks(html)).toEqual([])
  })
  it('carries on after a marker that isn’t a card', () => {
    const good = '<!--card:g1:b-->x<!--/card-->'
    for (const bad of [
      '<!--card:g0:a>',
      '<!--card:g0:-->',
      '<!--card:gx:a-->',
      '<!--card:g0',
    ]) {
      const html = `${bad}${good}`
      expect(cardBlocks(html)).toEqual([block(html, good, 'g1', 'b')])
    }
  })
})

describe('reorderHtml', () => {
  const html = issue([
    { id: 'g0', label: 'Closing soon', keys: ['a', 'b', 'c'] },
    { id: 'g1', label: 'New', keys: ['x', 'y'] },
  ])
  it('moves the cards and rebuilds the text to match', () => {
    const out = reorderHtml(html, { g0: ['c', 'a', 'b'] })
    expect(cardGroups(out.html)?.map(g => g.cards.map(c => c.key))).toEqual([
      ['c', 'a', 'b'],
      ['x', 'y'],
    ])
    expect(out.text).toBe(
      'HEAD\n== Closing soon ==\n* c\n* a\n* b\n== New ==\n* x\n* y\nTAIL\n'
    )
    // Everything around the cards is untouched.
    expect(
      out.html.startsWith('<html><body><p>intro</p><h2>Closing soon</h2>')
    ).toBe(true)
    expect(out.html).toContain('<h2>New</h2><!--card:g1:x-->')
    expect(out.html.length).toBe(html.length)
  })
  it('round-trips back to the original', () => {
    const once = reorderHtml(html, { g0: ['c', 'a', 'b'], g1: ['y', 'x'] })
    const back = reorderHtml(once.html, { g0: ['a', 'b', 'c'], g1: ['x', 'y'] })
    expect(back.html).toBe(html)
    expect(back.text).toBe(
      'HEAD\n== Closing soon ==\n* a\n* b\n* c\n== New ==\n* x\n* y\nTAIL\n'
    )
  })
  it('refuses anything that is not a permutation of the section', () => {
    expect(() => reorderHtml(html, { g0: ['a', 'b'] })).toThrow(ReorderError)
    expect(() => reorderHtml(html, { g0: ['a', 'b', 'b'] })).toThrow(
      ReorderError
    )
    expect(() => reorderHtml(html, { g0: ['a', 'b', 'x'] })).toThrow(
      ReorderError
    )
    expect(() => reorderHtml(html, { g7: ['a'] })).toThrow(ReorderError)
  })
  it('refuses an email without a manifest', () => {
    expect(() => reorderHtml('<p>x</p>', { g0: ['a'] })).toThrow(ReorderError)
  })
})

describe('removeCardHtml (mirrors ~/Newsletter/render.py remove_card)', () => {
  const html = issue([
    { id: 'g0', label: 'Closing soon', keys: ['a', 'b', 'c'] },
    { id: 'g1', label: 'New', keys: ['x', 'y'] },
  ])
  const removedList = (email: string) =>
    JSON.parse(
      Buffer.from(
        /<!--aisafety-cards:([A-Za-z0-9+/=]+)-->/.exec(email)![1],
        'base64'
      ).toString('utf8')
    ).removed
  it('takes out the card, its text and its manifest entry', () => {
    const out = removeCardHtml(html, 'g0', 'b')
    expect(cardGroups(out.html)?.map(g => g.cards.map(c => c.key))).toEqual([
      ['a', 'c'],
      ['x', 'y'],
    ])
    expect(out.text).toBe(
      'HEAD\n== Closing soon ==\n* a\n* c\n== New ==\n* x\n* y\nTAIL\n'
    )
    expect(out.html).not.toContain('<!--card:g0:b-->')
    expect(
      out.html.startsWith(
        '<html><body><p>intro</p><h2>Closing soon</h2><!--card:g0:a-->'
      )
    ).toBe(true)
  })
  it('rebuilds the text in the current order after a reorder', () => {
    const moved = reorderHtml(html, { g0: ['c', 'a', 'b'] })
    expect(removeCardHtml(moved.html, 'g0', 'a').text).toBe(
      'HEAD\n== Closing soon ==\n* c\n* b\n== New ==\n* x\n* y\nTAIL\n'
    )
  })
  it('records every removal in the manifest, so a rebuild leaves them out', () => {
    const once = removeCardHtml(html, 'g0', 'b')
    const twice = removeCardHtml(once.html, 'g1', 'x')
    expect(removedList(html)).toBeUndefined()
    expect(removedList(twice.html)).toEqual([
      {
        g: 'g0',
        key: 'b',
        title: 'Title b',
        p: 1,
        d: 1,
        b: removalCopy(html, 'g0', 'b').b,
      },
      {
        g: 'g1',
        key: 'x',
        title: 'Title x',
        p: 0,
        d: 0,
        b: removalCopy(once.html, 'g1', 'x').b,
      },
    ])
  })
  it('refuses the last card of a section, an unknown card and an email without a manifest', () => {
    const one = removeCardHtml(html, 'g1', 'x')
    expect(() => removeCardHtml(one.html, 'g1', 'y')).toThrow(RemoveCardError)
    expect(() => removeCardHtml(html, 'g0', 'zz')).toThrow(RemoveCardError)
    expect(() => removeCardHtml(html, 'g1', 'a')).toThrow(RemoveCardError)
    expect(() => removeCardHtml('<p>x</p>', 'g0', 'a')).toThrow(RemoveCardError)
  })
  it('gives byte-identical output to the pipeline (render.py remove_card)', () => {
    const moved = reorderHtml(cardEdit.input, cardRemove.order)
    const out = removeCardHtml(moved.html, cardRemove.group, cardRemove.key)
    expect(createHash('sha256').update(out.html, 'utf8').digest('hex')).toBe(
      cardRemove.expectedHtmlSha256
    )
    expect(out.text).toBe(cardRemove.expectedText)
  })
})

describe('restoreCardHtml (mirrors ~/Newsletter/render.py restore_card)', () => {
  const html = issue([
    { id: 'g0', label: 'Closing soon', keys: ['a', 'b', 'c', 'd', 'e'] },
    { id: 'g1', label: 'New', keys: ['x', 'y'] },
  ])
  const sha = (s: string) =>
    createHash('sha256').update(s, 'utf8').digest('hex')
  /** The copy as Put back reads it back from the Blob store. */
  const copyOf = (email: string, gid: string, key: string) =>
    JSON.parse(removalCopy(email, gid, key).body)
  const textOf = (email: string) =>
    JSON.parse(
      Buffer.from(
        /<!--aisafety-cards:([A-Za-z0-9+/=]+)-->/.exec(email)![1],
        'base64'
      ).toString('utf8')
    )
      .text.map((s: { t: string }) => s.t)
      .join('')
  it('names the copy by its content and keeps what goes in it', () => {
    const c = removalCopy(html, 'g0', 'b')
    expect(c.b).toBe(sha(c.body).slice(0, 16))
    expect(c.path).toBe(`newsletter/removed/${c.b}.json`)
    expect(JSON.parse(c.body)).toEqual({
      v: 1,
      g: 'g0',
      key: 'b',
      block: '<!--card:g0:b--><div>b</div><!--/card-->',
      card: { key: 'b', title: 'Title b' },
      text: '* b\n',
    })
  })
  it('undoes a removal byte for byte', () => {
    for (const key of ['a', 'c', 'e']) {
      const out = removeCardHtml(html, 'g0', key)
      const back = restoreCardHtml(out.html, copyOf(html, 'g0', key))
      expect(back.html).toBe(html)
      expect(back.text).toBe(textOf(html))
      expect(removedCards(back.html)).toEqual([])
    }
  })
  it('puts cards back where they were, in any order', () => {
    for (const gone of [
      ['b', 'c'],
      ['c', 'b'],
      ['b', 'd'],
      ['e', 'a', 'c'],
    ]) {
      let email = html
      const copies: Record<string, ReturnType<typeof copyOf>> = {}
      for (const key of gone) {
        copies[key] = copyOf(email, 'g0', key)
        email = removeCardHtml(email, 'g0', key).html
      }
      expect(removedCards(email).map(r => r.key)).toEqual(gone)
      for (const order of [gone, [...gone].reverse()]) {
        let out = email
        for (const key of order) out = restoreCardHtml(out, copies[key]).html
        expect(out).toBe(html)
      }
    }
  })
  it('keeps Pen’s order in the manifest when the cards moved meanwhile', () => {
    const moved = reorderHtml(html, { g0: ['c', 'b', 'a', 'd', 'e'] }).html
    const copy = copyOf(moved, 'g0', 'b')
    const out = reorderHtml(removeCardHtml(moved, 'g0', 'b').html, {
      g0: ['a', 'c', 'd', 'e'],
    })
    const back = restoreCardHtml(out.html, copy)
    expect(cardGroups(back.html)?.[0].cards.map(c => c.key)).toEqual([
      'a',
      'b',
      'c',
      'd',
      'e',
    ])
    expect(back.text).toBe(
      'HEAD\n== Closing soon ==\n* a\n* b\n* c\n* d\n* e\n== New ==\n* x\n* y\nTAIL\n'
    )
  })
  it('says which removed cards can be put back', () => {
    const out = removeCardHtml(html, 'g1', 'x')
    expect(removedCards(out.html)).toEqual([
      { group: 'g1', key: 'x', title: 'Title x', canPutBack: true },
    ])
    expect(removedCards(html)).toEqual([])
  })
  it('refuses what it can’t bring back', () => {
    const copy = copyOf(html, 'g0', 'b')
    const out = removeCardHtml(html, 'g0', 'b').html
    // Removed before Put back existed: no place or copy recorded.
    const manifest = JSON.parse(
      Buffer.from(
        /<!--aisafety-cards:([A-Za-z0-9+/=]+)-->/.exec(out)![1],
        'base64'
      ).toString('utf8')
    )
    manifest.removed = [{ g: 'g0', key: 'b', title: 'Title b' }]
    const old = out.replace(
      /<!--aisafety-cards:[A-Za-z0-9+/=]+-->/,
      `<!--aisafety-cards:${Buffer.from(JSON.stringify(manifest)).toString('base64')}-->`
    )
    expect(removedCards(old)[0].canPutBack).toBe(false)
    for (const [email, c] of [
      [html, copy], // not removed
      [old, copy],
      [out, { ...copy, block: '<!--card:g0:a--><div>a</div><!--/card-->' }],
      [out, { ...copy, block: copy.block + copy.block }],
      ['<p>x</p>', copy],
    ] as const)
      expect(() => restoreCardHtml(email, c)).toThrow(PutBackError)
    const back = restoreCardHtml(out, copy).html
    expect(() => restoreCardHtml(back, copy)).toThrow(PutBackError)
  })
  it('gives byte-identical output to the pipeline (render.py restore_card)', () => {
    let email = reorderHtml(cardEdit.input, cardPutBack.order).html
    const copies: Record<string, string> = {}
    for (const step of cardPutBack.steps) {
      const copy = removalCopy(email, cardPutBack.group, step.remove)
      expect(copy.b).toBe(step.b)
      expect(sha(copy.body)).toBe(step.copySha256)
      copies[step.remove] = copy.body
      const out = removeCardHtml(email, cardPutBack.group, step.remove)
      expect(sha(out.html)).toBe(step.htmlSha256)
      expect(out.text).toBe(step.text)
      email = out.html
    }
    email = reorderHtml(email, cardPutBack.orderAfter).html
    for (const step of cardPutBack.steps) {
      const out = restoreCardHtml(email, JSON.parse(copies[step.remove]))
      expect(sha(out.html)).toBe(step.putBack.htmlSha256)
      expect(out.text).toBe(step.putBack.text)
      email = out.html
    }
  })
})

describe('previewText', () => {
  it('reads the hidden preheader and drops the invisible padding (entity form)', () => {
    const html =
      '<body><div style="display:none;max-height:0;overflow:hidden;font-size:1px;line-height:1px;color:#00191b;">This is a weekly newsletter that lists newly announced events.&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;</div><p>x</p></body>'
    expect(previewText(html)).toBe(
      'This is a weekly newsletter that lists newly announced events.'
    )
  })
  it('handles the armoured form: colour wrapper inside, padding as characters, entities resolved', () => {
    const html =
      '<div style="display:none;max-height:0;overflow:hidden;font-size:1px;line-height:1px;"><span style="color:#00191b;color:rgb(0 25 27 / 0.99);">Funding &amp; more &ndash; it’s open. ‌ ‌</span></div>'
    expect(previewText(html)).toBe('Funding & more – it’s open.')
  })
  it('is null without a preheader', () => {
    expect(previewText('<p>no preheader</p>')).toBeNull()
  })
  it('drops tags and keeps a "<" that never closes', () => {
    const html =
      '<div style="display:none;">Grants <b>under</b> $5k <br/>when 3 < 5</div>'
    expect(previewText(html)).toBe('Grants under $5k when 3 < 5')
  })
})

describe('designOf (the stamp ~/Newsletter/design.py writes)', () => {
  it('reads the fingerprint before </body>', () => {
    const html =
      '<body><p>x</p><!--aisafety-cards:eyJ2IjoxfQ==-->\n<!--aisafety-design:0a1b2c3d4e5f-->\n</body>'
    expect(designOf(html)).toBe('0a1b2c3d4e5f')
  })
  it('is null for an email built before the stamp, or a malformed one', () => {
    expect(designOf('<body><p>x</p></body>')).toBeNull()
    expect(designOf('<!--aisafety-design:XYZ-->')).toBeNull()
  })
})

describe('lastIssueSent', () => {
  const c = (id: string, name: string, status: string, sent = '0') => ({
    id,
    name,
    status,
    send_amt: sent,
  })
  const campaigns = [
    c('300', 'Events · Week 47, 2026', '0'),
    c('290', 'Training · Week 46, 2026', '5', '3100'),
    c('285', 'Events · Week 46, 2026 · wave 2/2', '1'),
    c('284', 'Events · Week 46, 2026 · wave 1/2', '5', '1500'),
    c('270', 'Events · Week 45, 2026', '5', '3000'),
    c('260', 'Funding · Issue #26, 2026', '5', '850'),
  ]
  it('names the newest issue that reached readers in the same newsletter, without its wave', () => {
    expect(lastIssueSent(campaigns, 'Events · Week 47, 2026', '6')).toBe(
      'Events · Week 46, 2026'
    )
    expect(lastIssueSent(campaigns, 'Training · Week 47, 2026', '7')).toBe(
      'Training · Week 46, 2026'
    )
  })
  it('skips the draft’s own issue (a wave still to go) and sends that never started', () => {
    expect(lastIssueSent(campaigns, 'Events · Week 46, 2026', '6')).toBe(
      'Events · Week 45, 2026'
    )
    expect(
      lastIssueSent(
        [c('9', 'Funding · Issue #27, 2026', '1')],
        'Funding · Issue #28, 2026',
        '8'
      )
    ).toBeNull()
  })
  it('is null on a test list', () => {
    expect(lastIssueSent(campaigns, 'Events · Week 47, 2026', '5')).toBeNull()
  })
})

/* ─── "Consider applying if" (mirrors ~/Newsletter/render.py set_fit) ── */

const FIT = (html: string) =>
  `<div style="margin-top:12px;"><span style="font-weight:600;">Consider applying if</span>: ${html}</div>`
const SUB =
  '<div style="margin-top:8px;"><a href="https://x.test/t">Track</a>: a track</div>'

/** A funding issue the way render.py writes it: description block with the
 *  fit line (and maybe sub-links), a manifest whose cards carry Pen's fit. */
function fundingIssue(
  cards: Array<{ key: string; fit: string | null; sub?: boolean }>
) {
  const card = (c: (typeof cards)[number]) =>
    `<!--card:g0:${c.key}--><table><tr><td><div class="pb" style="margin-bottom:24px;">Desc of ${c.key}.${
      c.fit ? FIT(c.fit) : ''
    }${c.sub ? SUB : ''}</div><div class="meta">rows</div></td></tr></table><!--/card-->`
  const seg = (c: (typeof cards)[number]) => ({
    c: `g0:${c.key}`,
    t:
      `* Title ${c.key}\n  Desc of ${c.key}.\n` +
      (c.fit
        ? `  Consider applying if: ${c.fit.replace(/<[^>]+>/g, '')}\n`
        : '') +
      (c.sub ? '  - Track: a track  https://x.test/t\n' : '') +
      `  https://x.test/${c.key}\n\n`,
  })
  const manifest = {
    v: 1,
    groups: [
      {
        id: 'g0',
        label: 'Newly announced',
        cards: cards.map(c => ({
          key: c.key,
          title: `Title ${c.key}`,
          fit: c.fit ?? '',
        })),
      },
    ],
    text: [{ t: 'HEAD\n' }, ...cards.map(seg), { t: 'TAIL\n' }],
  }
  const b64 = Buffer.from(JSON.stringify(manifest)).toString('base64')
  return `<html><body><p>intro</p>${cards.map(card).join('')}<p>footer</p><!--aisafety-cards:${b64}-->\n</body></html>`
}

describe('cardGroups: fit fields', () => {
  it('reads the current line and Pen’s original as plain text', () => {
    const html = fundingIssue([
      { key: 'a', fit: 'you run a <em>lab</em> &amp; need compute' },
      { key: 'b', fit: null },
    ])
    const cards = cardGroups(html)![0].cards
    expect(cards[0].fit).toBe('you run a lab & need compute')
    expect(cards[0].pipelineFit).toBe('you run a lab & need compute')
    // A funding card Pen gave no line: editable (''), original ''.
    expect(cards[1].fit).toBe('')
    expect(cards[1].pipelineFit).toBe('')
  })
  it('older funding drafts (no fit in the manifest) still expose the line', () => {
    const html = fundingIssue([{ key: 'a', fit: 'old' }]).replace(
      /<!--aisafety-cards:[^>]+-->/,
      () => {
        const m = {
          v: 1,
          groups: [{ id: 'g0', label: 'x', cards: [{ key: 'a', title: 'A' }] }],
          text: [{ c: 'g0:a', t: '* A\n' }],
        }
        return `<!--aisafety-cards:${Buffer.from(JSON.stringify(m)).toString('base64')}-->`
      }
    )
    expect(cardGroups(html)![0].cards[0]).toMatchObject({
      fit: 'old',
      pipelineFit: null,
    })
  })
})

describe('setFitHtml', () => {
  const html = fundingIssue([
    { key: 'a', fit: 'you run a lab' },
    { key: 'b', fit: null },
    { key: 'c', fit: null, sub: true },
  ])
  it('replaces the line in the card, the manifest and the text', () => {
    const out = setFitHtml(html, 'g0', 'a', '  you  have <5 people & a plan ')
    expect(out.html).toContain(FIT('you have &lt;5 people &amp; a plan'))
    expect(out.html).not.toContain('you run a lab')
    const cards = cardGroups(out.html)![0].cards
    expect(cards[0].fit).toBe('you have <5 people & a plan')
    expect(cards[0].pipelineFit).toBe('you run a lab')
    expect(out.text).toBe(
      'HEAD\n* Title a\n  Desc of a.\n  Consider applying if: you have <5 people & a plan\n  https://x.test/a\n\n' +
        '* Title b\n  Desc of b.\n  https://x.test/b\n\n' +
        '* Title c\n  Desc of c.\n  - Track: a track  https://x.test/t\n  https://x.test/c\n\nTAIL\n'
    )
    // Only that card and the manifest changed.
    expect(out.html.replace(/<!--aisafety-cards:[^>]+-->/, '')).toBe(
      html
        .replace(/<!--aisafety-cards:[^>]+-->/, '')
        .replace(
          FIT('you run a lab'),
          FIT('you have &lt;5 people &amp; a plan')
        )
    )
  })
  it('adds the line to a card without one, before any sub-links', () => {
    const plain = setFitHtml(html, 'g0', 'b', 'new line')
    expect(plain.html).toContain(`Desc of b.${FIT('new line')}</div>`)
    expect(plain.text).toContain(
      '* Title b\n  Desc of b.\n  Consider applying if: new line\n  https://x.test/b\n'
    )
    const sub = setFitHtml(html, 'g0', 'c', 'with tracks')
    expect(sub.html).toContain(`Desc of c.${FIT('with tracks')}${SUB}</div>`)
    expect(sub.text).toContain(
      '* Title c\n  Desc of c.\n  Consider applying if: with tracks\n  - Track: a track'
    )
  })
  it('removes the line when the text is empty', () => {
    const out = setFitHtml(html, 'g0', 'a', '  ')
    expect(out.html).not.toContain('Consider applying if')
    expect(out.text).not.toContain('Consider applying if')
    expect(cardGroups(out.html)![0].cards[0]).toMatchObject({
      fit: '',
      pipelineFit: 'you run a lab',
    })
  })
  it('keeps a manual card order in the rebuilt text', () => {
    const moved = reorderHtml(html, { g0: ['c', 'a', 'b'] })
    const out = setFitHtml(moved.html, 'g0', 'a', 'later')
    expect(cardGroups(out.html)![0].cards.map(c => c.key)).toEqual([
      'c',
      'a',
      'b',
    ])
    expect(out.text.indexOf('* Title c')).toBeLessThan(
      out.text.indexOf('* Title a')
    )
    expect(out.text).toContain('  Consider applying if: later\n')
    // A later reorder still sees the edited text (the manifest was updated).
    const back = reorderHtml(out.html, { g0: ['a', 'b', 'c'] })
    expect(back.text).toContain('  Consider applying if: later\n')
    expect(back.text).not.toContain('you run a lab')
  })
  it('refuses unknown cards and emails without a manifest', () => {
    expect(() => setFitHtml(html, 'g0', 'zz', 'x')).toThrow(FitError)
    expect(() => setFitHtml(html, 'g9', 'a', 'x')).toThrow(FitError)
    expect(() => setFitHtml('<p>x</p>', 'g0', 'a', 'x')).toThrow(FitError)
  })
})

describe('liveCampaignsNamed', () => {
  const name = 'Events · Week 40, 2026'
  const c = (id: string, status: string, n = name, send_amt?: string) => ({
    id,
    name: n,
    status,
    send_amt,
  })

  it('finds live campaigns of the same issue: scheduled, sending, paused, sent, held', () => {
    const found = liveCampaignsNamed(
      [c('1', '1'), c('2', '2'), c('3', '3'), c('5', '5'), c('7', '7')],
      '99',
      name
    )
    expect(found.map(x => x.id)).toEqual(['1', '2', '3', '5', '7'])
  })

  it('ignores the draft itself, other drafts, sends stopped before anyone got them, and other issues', () => {
    const found = liveCampaignsNamed(
      [
        c('99', '1'),
        c('10', '0'),
        c('11', '4', name, '0'),
        c('12', '6', name, '0'),
        c('13', '5', 'Events · Week 39, 2026'),
      ],
      '99',
      name
    )
    expect(found).toEqual([])
  })

  it('counts a stop that already reached people, an unknown send count and unknown statuses', () => {
    const found = liveCampaignsNamed(
      [
        c('20', '4', name, '1200'),
        c('21', '6'),
        c('22', '9'),
        c('23', '4', name, ''),
      ],
      '99',
      name
    )
    expect(found.map(x => x.id)).toEqual(['20', '21', '22', '23'])
  })

  it('matches every wave of the issue by its base name', () => {
    const campaigns = [
      c('30', '5', `${name} · wave 1/4`),
      c('31', '1', `${name} · wave 2/4`),
      c('32', '5', 'Events · Week 41, 2026 · wave 1/4'),
    ]
    expect(liveCampaignsNamed(campaigns, '99', name).map(x => x.id)).toEqual([
      '30',
      '31',
    ])
    // A wave send only clashes with the same wave or a whole-list send.
    expect(liveCampaignsNamed(campaigns, '99', name, 2).map(x => x.id)).toEqual(
      ['31']
    )
    expect(
      liveCampaignsNamed([...campaigns, c('33', '5')], '99', name, 3).map(
        x => x.id
      )
    ).toEqual(['33'])
  })
})

describe('isLiveCampaign', () => {
  it('only a draft, or a stop/disable that provably reached nobody, is not live', () => {
    expect(isLiveCampaign({ status: '0' })).toBe(false)
    expect(isLiveCampaign({ status: '4', send_amt: '0' })).toBe(false)
    expect(isLiveCampaign({ status: '6', send_amt: '0' })).toBe(false)
    expect(isLiveCampaign({ status: '4', send_amt: '3' })).toBe(true)
    expect(isLiveCampaign({ status: '4', send_amt: null })).toBe(true)
    for (const s of ['1', '2', '3', '5', '7', '8', '42'])
      expect(isLiveCampaign({ status: s, send_amt: '0' })).toBe(true)
  })
})

describe('wave names', () => {
  it('builds and strips the wave suffix', () => {
    const issue = 'Events · Week 41, 2026'
    expect(waveCampaignName(issue, 2, 4)).toBe(
      'Events · Week 41, 2026 · wave 2/4'
    )
    expect(baseIssueName('Events · Week 41, 2026 · wave 2/4')).toBe(issue)
    expect(baseIssueName(issue)).toBe(issue)
    expect(waveOf('Events · Week 41, 2026 · wave 2/4')).toEqual({
      wave: 2,
      waves: 4,
    })
    expect(waveOf(issue)).toBeNull()
    // Only the exact suffix counts.
    expect(baseIssueName('Events · Week 41, 2026 · wave 2')).toBe(
      'Events · Week 41, 2026 · wave 2'
    )
  })
})

/* ─── Card text edits (mirrors ~/Newsletter/render.py set_fields) ─────── */

describe('card text fields', () => {
  const { input, group, key, values } = cardEdit

  it('lists every piece of text on a card, labelled by what it is', () => {
    const card = cardGroups(input)![0].cards.find(c => c.key === key)!
    expect(card.fields.map(f => [f.name, f.label])).toEqual([
      ['title', 'Title'],
      ['m0', 'Location'],
      ['m1', 'Dates'],
      ['desc', 'Description'],
      ['b0', 'Stipend'],
      ['b1', 'Time commitment'],
      ['b2', 'Entry bar'],
      ['b3', 'Applications'],
    ])
    expect(card.fields[2].value).toBe('1 week · Starts 5–11 October')
    expect(card.fields.every(f => f.original === null)).toBe(true)
  })

  it('gives byte-identical output to the pipeline (render.py set_fields)', () => {
    const out = setFieldsHtml(input, group, key, values)
    expect(createHash('sha256').update(out.html, 'utf8').digest('hex')).toBe(
      cardEdit.expectedHtmlSha256
    )
    expect(out.text).toBe(cardEdit.expectedText)
  })

  it('remembers the text as built, so the edit shows and can be undone', () => {
    const out = setFieldsHtml(input, group, key, values)
    const card = cardGroups(out.html)![0].cards.find(c => c.key === key)!
    expect(card.title).toBe('Lens Academy: Deep Learning Theory')
    const desc = card.fields.find(f => f.name === 'desc')!
    expect(desc.value).toBe('A new description & more <b>.')
    expect(desc.original).toMatch(/^Studies the mathematics/)
    // Putting Pen's text back clears the "edited" state.
    const back = setFieldsHtml(out.html, group, key, {
      desc: desc.original!,
    })
    const again = cardGroups(back.html)![0].cards.find(c => c.key === key)!
    expect(again.fields.find(f => f.name === 'desc')!.original).toBeNull()
  })

  it('leaves the other cards alone', () => {
    const before = cardGroups(input)![0].cards.filter(c => c.key !== key)
    const out = setFieldsHtml(input, group, key, values)
    const after = cardGroups(out.html)![0].cards.filter(c => c.key !== key)
    expect(after).toEqual(before)
  })

  it('refuses empty text, unknown fields and unknown cards', () => {
    expect(() => setFieldsHtml(input, group, key, { title: '  ' })).toThrow(
      FieldError
    )
    expect(() => setFieldsHtml(input, group, key, { b9: 'x' })).toThrow(
      FieldError
    )
    expect(() =>
      setFieldsHtml(input, group, 'recNope', { title: 'x' })
    ).toThrow(FieldError)
  })
})

/* ─── Lines added to a card (2 Dec 2026) ─────────────────────────────── */

// Twice: with one table per group of lines, and with the table-per-line emails
// built before January 2027, which must stay editable.
describe.each([
  ['one table per group', addRow],
  ['a table per line', addRowOld],
])('lines a card lacks (render.py add_rows), %s', (_, addRow) => {
  const sha = (html: string) =>
    createHash('sha256').update(html, 'utf8').digest('hex')
  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  interface AddRowEmail {
    input: string
    cases: Array<{
      group: string
      key: string
      rows: Record<string, { icon: string; text: string }>
      expectedHtmlSha256: string
      expectedText: string
    }>
  }
  // JSON imports type each case's rows separately; they share one shape.
  const fixture = addRow as unknown as Record<
    'funding' | 'training' | 'events',
    AddRowEmail
  >
  const emails = [fixture.funding, fixture.training, fixture.events]
  const cardOf = (html: string, key: string) =>
    cardGroups(html)!
      .flatMap(g => g.cards)
      .find(c => c.key === key)!
  const plainRows = (c: {
    rows: Record<string, { icon: string; text: string }>
  }) =>
    Object.fromEntries(
      Object.entries(c.rows).map(([n, r]) => [n, r.text])
    ) as Record<string, string>

  it('adds them byte for byte like the pipeline, case after case', () => {
    for (const email of emails) {
      let html = email.input
      for (const c of email.cases) {
        const rows = Object.fromEntries(
          Object.entries(c.rows).map(([n, r]) => [
            n,
            { icon: r.icon, html: esc(r.text) },
          ])
        )
        const out = addRowsRaw(html, c.group, c.key, rows)
        expect(sha(out.html)).toBe(c.expectedHtmlSha256)
        expect(out.text).toBe(c.expectedText)
        html = out.html
      }
    }
  })

  it('adds them from the editor with the icon the site would pick', () => {
    for (const email of emails) {
      let html = email.input
      for (const c of email.cases) {
        for (const [n, r] of Object.entries(c.rows))
          expect(slotIcon(n, r.text)).toBe(r.icon)
        const out = setFieldsHtml(html, c.group, c.key, plainRows(c))
        expect(sha(out.html)).toBe(c.expectedHtmlSha256)
        html = out.html
      }
    }
  })

  it('offers each missing line where it would go', () => {
    const lightcone = cardOf(fixture.funding.input, 'recgJ8r2zWoOkmZbe')
    expect(lightcone.fields.map(f => f.name)).toEqual([
      'title',
      'desc',
      'b0',
      'b1',
    ])
    expect(lightcone.slots).toEqual([
      { name: 'bgrant', label: 'Grant size', at: 4 },
      { name: 'bfocus', label: 'Focus', at: 4 },
    ])
    expect(cardOf(fixture.funding.input, 'recMjI8b5pKstyGHP').slots).toEqual([
      { name: 'bfocus', label: 'Focus', at: 5 },
    ])
    const training = cardOf(fixture.training.input, 'rec5Nm1iL4lUnEytz')
    expect(training.fields.map(f => f.name)).toEqual([
      'title',
      'm0',
      'desc',
      'b0',
      'b1',
      'b2',
      'b3',
    ])
    expect(training.slots).toEqual([
      { name: 'mplace', label: 'Location', at: 1 },
      { name: 'bstipend', label: 'Stipend', at: 3 },
    ])
    const event = cardOf(fixture.events.input, 'recUvpAOxpxBiZHnV')
    expect(event.slots).toEqual([
      { name: 'mtime', label: 'Time', at: 3 },
      { name: 'bhost', label: 'Host', at: 4 },
      { name: 'bcost', label: 'Cost', at: 4 },
      { name: 'bapply', label: 'Applications', at: 4 },
    ])
  })

  it('shows an added line as an edit named after what it is', () => {
    const [c] = fixture.funding.cases
    const out = setFieldsHtml(fixture.funding.input, c.group, c.key, {
      bgrant: 'Grant size: Up to $1M & more',
    })
    const card = cardOf(out.html, c.key)
    expect(card.slots).toEqual([{ name: 'bfocus', label: 'Focus', at: 5 }])
    expect(card.fields.at(-1)).toEqual({
      name: 'bgrant',
      label: 'Grant size',
      value: 'Grant size: Up to $1M & more',
      original: '',
      hasLink: false,
      icon: 'grant-size',
      added: true,
      site: 'grant',
    })
    expect(card.fields.filter(f => f.added).map(f => f.name)).toEqual([
      'bgrant',
    ])
  })

  it('takes an added line out again, leaving the email as it was', () => {
    for (const email of emails) {
      let html = email.input
      const keys = new Set<string>()
      for (const c of email.cases) {
        html = setFieldsHtml(html, c.group, c.key, plainRows(c)).html
        keys.add(`${c.group}:${c.key}:${Object.keys(c.rows).join(',')}`)
      }
      for (const c of [...email.cases].reverse()) {
        const cleared = Object.fromEntries(
          Object.keys(c.rows).map(n => [n, ''])
        )
        html = setFieldsHtml(html, c.group, c.key, cleared).html
      }
      expect(html).toBe(email.input)
    }
  })

  it('gives an added line the icon its text calls for', () => {
    const [c] = fixture.training.cases
    let html = setFieldsHtml(fixture.training.input, c.group, c.key, {
      bstipend: 'Stipend',
    }).html
    expect(html).toContain('<!--f:bstipend:money-->Stipend<!--/f-->')
    html = setFieldsHtml(html, c.group, c.key, {
      bstipend: 'No stipend',
    }).html
    expect(html).toContain('<!--f:bstipend:money-off-->No stipend<!--/f-->')
    expect(html).toContain('/icons/money-off.png')
    expect(html).not.toContain('/icons/money.png')
  })

  it('still refuses to empty a line the card was built with, or an unknown one', () => {
    const [c] = fixture.funding.cases
    expect(() =>
      setFieldsHtml(fixture.funding.input, c.group, c.key, { b1: ' ' })
    ).toThrow(FieldError)
    expect(() =>
      setFieldsHtml(fixture.funding.input, c.group, c.key, {
        bstipend: 'Stipend',
      })
    ).toThrow(FieldError)
    expect(() =>
      setFieldsHtml(fixture.funding.input, c.group, c.key, {
        bstatus: 'Applications open',
      })
    ).toThrow(FieldError)
    // An empty box left empty changes nothing.
    expect(
      setFieldsHtml(fixture.funding.input, c.group, c.key, { bgrant: '' }).html
    ).toBe(fixture.funding.input)
  })
})

describe('the first line of a group', () => {
  const card = 'recUvpAOxpxBiZHnV'
  const { input } = addRow.events
  const count = (html: string) => html.split('<!--/f--></td></tr>').length

  it('opens a table for a card with no lines at the bottom, and closes it again', () => {
    const added = setFieldsHtml(input, 'g0', card, { bcost: 'Free' }).html
    expect(count(added)).toBe(count(input) + 1)
    expect(added).toContain(
      'color:#aab2b3"><tr><td valign="top" style="padding-top:3px">'
    )
    expect(added).not.toContain('color:#aab2b3"></table>')
    expect(setFieldsHtml(added, 'g0', card, { bcost: '' }).html).toBe(input)
  })

  it('gets its own icon when the line it copies has the old tag icon', () => {
    const old = input.replace('/icons/pin.png', '/icons/v2/tag.png')
    const added = setFieldsHtml(old, 'g0', card, { bcost: 'Free' }).html
    expect(added.split('/icons/v2/tag.png').length).toBe(
      old.split('/icons/v2/tag.png').length
    )
    expect(added).toContain('/icons/money-off.png')
  })
})

/* ─── Card text edits on site cards (sitecards.py layout, 3 Oct 2026) ─── */

describe('the intro (mirrors ~/Newsletter/render.py set_intro)', () => {
  const [funding, updates] = introEdit.emails
  const sha = (html: string) => createHash('sha256').update(html).digest('hex')

  it('gives the same bytes as the builder, with cards and without', () => {
    for (const email of introEdit.emails) {
      let { input: html } = email
      let text = email.text ?? ''
      for (const c of email.cases) {
        ;({ html, text } = setIntroHtml(html, c.intro, text))
        expect(sha(html)).toBe(c.expectedHtmlSha256)
        expect(text).toBe(c.expectedText)
        expect(previewText(html)).toBe(c.expectedPreview)
      }
      expect(cardGroups(html)).toEqual(cardGroups(email.input))
    }
  })

  it('refuses an empty intro, an email without one, and a text version without it', () => {
    expect(() => setIntroHtml(funding.input, [], '')).toThrow(/empty/)
    expect(() => setIntroHtml(funding.input, ['x', ' '], '')).toThrow(/empty/)
    expect(() => setIntroHtml('<p>x</p>', ['Hi.'], '')).toThrow(/no intro/)
    expect(() => setIntroHtml(updates.input, ['Hi.'], 'other\n')).toThrow(
      /plain-text/
    )
  })
})

describe('section headings (mirrors ~/Newsletter/render.py set_heading)', () => {
  const sha = (html: string) =>
    createHash('sha256').update(html, 'utf8').digest('hex')

  it('gives byte-identical output to the pipeline, edit after edit', () => {
    let html = headingEdit.input
    for (const c of headingEdit.cases) {
      const out = setHeadingHtml(html, c.group, c.heading)
      expect(sha(out.html)).toBe(c.expectedHtmlSha256)
      expect(out.text).toBe(c.expectedText)
      html = out.html
    }
  })

  it('shows each heading, and the heading as built once it was edited', () => {
    const before = cardGroups(headingEdit.input)!
    expect(before.map(g => [g.id, g.label, g.builtLabel, g.heading])).toEqual([
      [
        'g0',
        'Closing in the next two weeks',
        'Closing in the next two weeks',
        { value: 'Closing in the next two weeks', original: null },
      ],
      [
        'g1',
        'Always open',
        'Always open',
        { value: 'Always open', original: null },
      ],
    ])
    const [first] = headingEdit.cases
    const after = cardGroups(
      setHeadingHtml(headingEdit.input, first.group, first.heading).html
    )!
    expect(after[0].label).toBe('Closing soon & in the next two weeks')
    expect(after[0].builtLabel).toBe('Closing in the next two weeks')
    expect(after[0].heading).toEqual({
      value: 'Closing soon & in the next two weeks',
      original: 'Closing in the next two weeks',
    })
    // The card text edit made before the fixture's cases stays.
    expect(after[0].cards[0].fields.find(f => f.name === 'desc')?.value).toBe(
      'Grants & prizes for corrigibility research.'
    )
  })

  it('puts a heading back as built as not edited', () => {
    let html = headingEdit.input
    for (const c of headingEdit.cases)
      html = setHeadingHtml(html, c.group, c.heading).html
    const groups = cardGroups(html)!
    expect(groups[0].heading).toEqual({
      value: 'Closing in the next two weeks',
      original: null,
    })
    expect(groups[1].heading?.original).toBe('Always open')
  })

  it('refuses an empty heading and a section without one', () => {
    expect(() => setHeadingHtml(headingEdit.input, 'g0', '   ')).toThrow(
      FieldError
    )
    expect(() => setHeadingHtml(headingEdit.input, 'g5', 'x')).toThrow(
      FieldError
    )
  })

  it('has no heading to edit in an email built without the markers', () => {
    const groups = cardGroups(siteCardEdit.funding.input)!
    expect(groups.every(g => g.heading === null)).toBe(true)
  })
})

describe('removed sections (mirrors ~/Newsletter/render.py remove_section)', () => {
  const sha = (s: string) =>
    createHash('sha256').update(s, 'utf8').digest('hex')
  const body = (html: string) => html.split('<!--aisafety-cards:')[0]

  it('gives byte-identical output and copies to the pipeline, section after section', () => {
    let html = sectionRemove.input
    for (const c of sectionRemove.cases) {
      const copy = sectionRemovalCopy(html, c.group)
      expect([copy.b, copy.path, sha(copy.body)]).toEqual([
        c.expectedCopy.b,
        c.expectedCopy.path,
        c.expectedCopy.sha256,
      ])
      const out = removeSectionHtml(html, c.group)
      expect(sha(out.html)).toBe(c.expectedHtmlSha256)
      expect(out.text).toBe(c.expectedText)
      expect(cardGroups(out.html)!.map(g => [g.id, g.label])).toEqual(
        c.expectedSections
      )
      html = out.html
    }
  })

  it('lists what went, and keeps the cards removed one by one before', () => {
    const [first, second] = sectionRemove.cases
    const once = removeSectionHtml(sectionRemove.input, first.group).html
    const twice = removeSectionHtml(once, second.group).html
    const sections = removedSections(twice)
    expect(sections.map(s => [s.group, s.label])).toEqual([
      ['g1', 'Closing soon'],
      ['g0', 'Newly announced'],
    ])
    expect(sections.every(s => s.titles.length > 0)).toBe(true)
    expect(removedCards(twice)).toEqual(removedCards(sectionRemove.input))
    expect(body(twice)).toContain('<!--x:g1-->')
    expect(body(twice)).not.toContain('<!--h:g1-->')
  })

  it('puts sections back byte for byte, last out first in', () => {
    let html = sectionRemove.input
    const copies: RemovedSectionCopy[] = []
    const steps = [html]
    for (const c of sectionRemove.cases) {
      copies.push(JSON.parse(sectionRemovalCopy(html, c.group).body))
      html = removeSectionHtml(html, c.group).html
      steps.push(html)
    }
    for (let i = copies.length - 1; i >= 0; i--) {
      const back = restoreSectionHtml(html, copies[i])
      expect(back.html).toBe(steps[i])
      html = back.html
    }
    expect(removedSections(html)).toEqual([])
  })

  it('puts a section back where it was whatever the order', () => {
    const [a, b] = sectionRemove.cases
    const copyA = JSON.parse(
      sectionRemovalCopy(sectionRemove.input, a.group).body
    ) as RemovedSectionCopy
    const once = removeSectionHtml(sectionRemove.input, a.group).html
    const copyB = JSON.parse(
      sectionRemovalCopy(once, b.group).body
    ) as RemovedSectionCopy
    const twice = removeSectionHtml(once, b.group).html
    // First out, first in: the email is as it was all the same.
    const out = restoreSectionHtml(restoreSectionHtml(twice, copyA).html, copyB)
    expect(out.html).toBe(sectionRemove.input)
  })

  it('refuses what it can’t take out or bring back', () => {
    const [a, b] = sectionRemove.cases
    expect(() => removeSectionHtml(sectionRemove.input, 'g9')).toThrow(
      RemoveCardError
    )
    const twice = removeSectionHtml(
      removeSectionHtml(sectionRemove.input, a.group).html,
      b.group
    ).html
    // The last section with cards stays.
    expect(() => removeSectionHtml(twice, 'g2')).toThrow(RemoveCardError)
    // An email built before the heading markers.
    expect(() => removeSectionHtml(siteCardEdit.funding.input, 'g0')).toThrow(
      /rebuild it first/
    )
    const copyA = JSON.parse(
      sectionRemovalCopy(sectionRemove.input, a.group).body
    ) as RemovedSectionCopy
    // Not removed (or put back already).
    expect(() => restoreSectionHtml(sectionRemove.input, copyA)).toThrow(
      PutBackError
    )
    // Someone else's copy.
    const once = removeSectionHtml(sectionRemove.input, a.group).html
    expect(() => restoreSectionHtml(once, { ...copyA, g: 'g0' })).toThrow(
      PutBackError
    )
  })
})

describe('card text fields on site cards', () => {
  const { group, training, events } = siteCardEdit

  it('gives byte-identical output to the pipeline for both issues', () => {
    for (const c of [training, events]) {
      const out = setFieldsHtml(c.input, group, c.key, c.values)
      expect(createHash('sha256').update(out.html, 'utf8').digest('hex')).toBe(
        c.expectedHtmlSha256
      )
      expect(out.text).toBe(c.expectedText)
    }
  })

  it('never rewrites the title line for an edit to another field', () => {
    // "Hong Kong" is both the location and part of the program's name.
    const out = setFieldsHtml(
      training.input,
      group,
      training.key,
      training.values
    )
    expect(out.text).toContain('* ML4Good Governance: Hong Kong October 2026\n')
    expect(out.text).toContain(
      '  Bootcamp · Hong Kong & Shenzhen · 9 days · Starts 12 Oct 2026\n'
    )
  })

  it('swaps a whole part of a detail line before a match inside another part', () => {
    const out = setFieldsHtml(events.input, group, events.key, events.values)
    expect(out.text).toContain(
      '  By Free Software Foundation · Free (donations welcome) · Register by 7 Oct 2026\n'
    )
  })

  it("labels an event's time of day as Time, not Time commitment", () => {
    const card = cardGroups(events.input)![0].cards.find(
      c => c.key === events.key
    )!
    expect(card.fields.map(f => [f.name, f.label])).toEqual([
      ['title', 'Title'],
      ['m0', 'Location'],
      ['m1', 'Dates'],
      ['m2', 'Time'],
      ['desc', 'Description'],
      ['b0', 'Host'],
      ['b1', 'Cost'],
      ['b2', 'Applications'],
    ])
    const program = cardGroups(training.input)![0].cards[0]
    expect(program.fields.find(f => f.name === 'b1')!.label).toBe(
      'Time commitment'
    )
  })

  it("labels an event's money row as Cost and a program's as Stipend", () => {
    // Since 26 Nov 2026 the site draws an event's cost with the money icon.
    const input = events.input.replace(
      /<!--f:b1:tag-->/g,
      '<!--f:b1:money-off-->'
    )
    expect(input).not.toBe(events.input)
    const card = cardGroups(input)![0].cards.find(c => c.key === events.key)!
    expect(card.fields.find(f => f.name === 'b1')!.label).toBe('Cost')
    const stipend = cardGroups(training.input)![0]
      .cards.flatMap(c => c.fields)
      .find(f => f.icon === 'money' || f.icon === 'money-off')
    expect(stipend?.label).toBe('Stipend')
  })

  describe("a line's icon follows its text", () => {
    const { icons } = siteCardEdit
    const cardIn = (html: string, key: string) =>
      cardGroups(html)!
        .flatMap(g => g.cards)
        .find(c => c.key === key)!
    const field = (html: string, key: string, name: string) =>
      cardIn(html, key).fields.find(f => f.name === name)!
    /** The card's markup alone: the email's hidden record left out. */
    const markup = (html: string) =>
      html.replace(/<!--aisafety-cards:[^>]+-->/, '')

    it('uncrosses the money when "Free" gets a price, and still calls it the cost', () => {
      // 1 Jan 2027: the crossed-out money stayed, and the box turned into
      // "Stipend".
      expect(field(icons.input, icons.key, 'b1').icon).toBe('money-off')
      const { html } = setFieldsHtml(icons.input, group, icons.key, {
        b1: '$20',
      })
      expect(field(html, icons.key, 'b1')).toMatchObject({
        label: 'Cost',
        value: '$20',
        original: 'Free',
        icon: 'money',
        builtIcon: 'money-off',
        site: 'cost',
      })
      expect(html).toContain('<!--f:b1:money-->$20<!--/f-->')
      expect(html).toContain('/icons/money.png')
      expect(html).not.toContain('/icons/money-off.png')
    })

    it('gives the same bytes as the pipeline (render.py swap_icon)', () => {
      const out = setFieldsHtml(icons.input, group, icons.key, icons.values)
      expect(createHash('sha256').update(out.html, 'utf8').digest('hex')).toBe(
        icons.expectedHtmlSha256
      )
      expect(out.text).toBe(icons.expectedText)
    })

    it('puts the icon as built back with the text as built', () => {
      let { html } = setFieldsHtml(icons.input, group, icons.key, icons.values)
      html = setFieldsHtml(html, group, icons.key, {
        m0: 'Online & Berlin, Germany',
        b1: 'Pay to attend',
      }).html
      const back = setFieldsHtml(html, group, icons.key, {
        m0: 'Online & Berlin, Germany',
        b1: 'Free',
      })
      expect(markup(back.html)).toBe(markup(icons.input))
      const card = cardIn(back.html, icons.key)
      expect(card.fields.every(f => f.original === null)).toBe(true)
      expect(card.fields.every(f => f.builtIcon === undefined)).toBe(true)
    })

    it('leaves the other lines and cards alone', () => {
      const { html } = setFieldsHtml(icons.input, group, icons.key, {
        b1: '$20',
      })
      const others = (h: string) =>
        cardIn(h, icons.key).fields.filter(f => f.name !== 'b1')
      expect(others(html)).toEqual(others(icons.input))
      const same = setFieldsHtml(icons.input, group, icons.key, { b1: 'Free' })
      expect(same.html).toBe(icons.input)
    })

    it('does the same on a training program', () => {
      const edit = (values: Record<string, string>) =>
        setFieldsHtml(training.input, group, training.key, values).html
      const html = edit({
        m0: 'Online',
        b0: 'No stipend',
        b1: 'Part-time',
        b2: 'Entry bar: high',
        b4: 'Applications closed',
      })
      expect(
        cardIn(html, training.key).fields.map(f => [f.name, f.label, f.icon])
      ).toEqual([
        ['title', 'Title', null],
        ['m0', 'Location', 'computer'],
        ['m1', 'Dates', 'calendar'],
        ['desc', 'Description', null],
        ['b0', 'Stipend', 'money-off'],
        ['b1', 'Time commitment', 'timer-half'],
        ['b2', 'Entry bar', 'entry-high'],
        ['b3', 'Detail', 'target'],
        ['b4', 'Applications', 'paper-closed'],
      ])
      // Words that don't say: the icon stays.
      const kept = edit({ b1: 'About 10 hours a week', b2: 'Entry bar: none' })
      expect(field(kept, training.key, 'b1').icon).toBe('timer')
      expect(field(kept, training.key, 'b2').icon).toBe('entry-low')
    })

    it("does the same on a funder's status line", () => {
      const { funding } = siteCardEdit
      const edit = (html: string, b0: string) =>
        setFieldsHtml(html, funding.group, funding.key, { b0 }).html
      const closed = edit(funding.input, 'Not currently accepting applications')
      expect(field(closed, funding.key, 'b0').icon).toBe('form-pause')
      const reopens = edit(closed, 'Reopens in March')
      expect(field(reopens, funding.key, 'b0').icon).toBe('form-pause')
      const open = edit(reopens, 'Applications close 9 Jan 2027')
      expect(field(open, funding.key, 'b0').icon).toBe('form-check')
    })

    it('leaves the old tag icon of a cost alone', () => {
      const { html } = setFieldsHtml(events.input, group, events.key, {
        b1: '$20',
      })
      expect(field(html, events.key, 'b1')).toMatchObject({
        label: 'Cost',
        icon: 'tag',
      })
    })

    it.each([
      ['bcost', 'Free', 'money-off'],
      ['bcost', 'Free (cash prize available)', 'money-off'],
      ['bcost', 'Free ($500 in prizes)', 'money-off'],
      ['bcost', 'Free, registration required', 'money-off'],
      ['bcost', 'No cost', 'money-off'],
      ['bcost', 'Free, Pay to attend', 'money'],
      ['bcost', 'Free for students, $20 for everyone else', 'money'],
      ['bcost', '$20', 'money'],
      ['bcost', '€15 – €30', 'money'],
      ['bcost', 'Pay to attend (assistance available)', 'money'],
      ['bstipend', 'No stipend', 'money-off'],
      ['bstipend', 'Unpaid', 'money-off'],
      ['bstipend', 'Travel covered, no stipend', 'money-off'],
      ['bstipend', 'Expenses covered', 'money'],
      ['bstipend', '$2,000 a month', 'money'],
      ['mplace', 'Online', 'computer'],
      ['mplace', 'Online (US evenings)', 'computer'],
      ['mplace', 'Online & Berlin, Germany', 'pin'],
      ['mplace', 'Online or London, UK', 'pin'],
      ['mplace', 'Berlin, Germany', 'pin'],
      ['bapply', 'Apply by 9 Jan 2027', 'paper'],
      ['bapply', 'Applications open until 9 Jan 2027', 'paper'],
      ['bapply', 'Applications close 9 Jan 2027', 'paper'],
      ['bapply', 'Applications open 5 February', 'paper-closed'],
      ['bapply', 'Registration opens in March', 'paper-closed'],
      ['bapply', 'Registration not yet open', 'paper-closed'],
      ['bapply', 'Applications closed', 'paper-closed'],
      ['bhours', 'Part-time', 'timer-half'],
      ['bhours', 'Full-time', 'timer'],
      ['bentry', 'Entry bar: mid', 'entry-mid'],
    ])('%s "%s" gets %s', (name, text, icon) => {
      expect(slotIcon(name, text)).toBe(icon)
    })
  })

  it('never flags Events and Training cards as site-drawn Funding cards', () => {
    for (const c of [training, events])
      expect(cardGroups(c.input)![0].cards.every(k => !k.site)).toBe(true)
  })
})

/* ─── Funding cards drawn by the site (funderCardProps, 28 Oct 2026) ──── */

describe('funding cards drawn by the site', () => {
  const { funding } = siteCardEdit
  const CORRIGIBILITY = 'recMjI8b5pKstyGHP'
  const LIGHTCONE = 'recgJ8r2zWoOkmZbe'

  it('labels the status, Who can apply and Grant size rows', () => {
    const [closing, open] = cardGroups(funding.input)!
    expect(closing.cards[0].fields.map(f => [f.name, f.label])).toEqual([
      ['title', 'Title'],
      ['desc', 'Description'],
      ['b0', 'Accepting applications'],
      ['b1', 'Who can apply'],
      ['b2', 'Grant size'],
    ])
    // No grant size: the rows close up, as on the site.
    expect(open.cards[0].fields.map(f => [f.name, f.icon])).toEqual([
      ['title', null],
      ['desc', null],
      ['b0', 'form-check'],
      ['b1', 'team'],
    ])
  })

  it('labels an invite-only status row like the other two', () => {
    const html = funding.input.replace(
      '<!--f:b0:form-check-->Applications close 31 Oct 2026',
      '<!--f:b0:paper-with-x-->Invite only, no applications'
    )
    const card = cardGroups(html)![0].cards[0]
    expect(card.fields.find(f => f.name === 'b0')).toMatchObject({
      label: 'Accepting applications',
      icon: 'paper-with-x',
      value: 'Invite only, no applications',
    })
  })

  it('reads the site flag and Pen’s “Consider applying if” from the manifest', () => {
    const cards = cardGroups(funding.input)!.flatMap(g => g.cards)
    expect(cards.map(c => [c.key, c.site, c.fit === c.pipelineFit])).toEqual([
      [CORRIGIBILITY, true, true],
      [LIGHTCONE, true, true],
    ])
    expect(cards[0].fit).toMatch(/^you need around \$5k–\$35k/)
    // Lightcone has no line yet, but can be given one.
    expect(cards[1].fit).toBe('')
    // A Pen-worded funding card (no flag) is not one the site drew.
    expect(
      cardGroups(fundingIssue([{ key: 'a', fit: 'x' }]))![0].cards[0].site
    ).toBe(false)
  })

  it('gives byte-identical output to the pipeline for a text edit', () => {
    const out = setFieldsHtml(
      funding.input,
      funding.group,
      funding.key,
      funding.values
    )
    expect(createHash('sha256').update(out.html, 'utf8').digest('hex')).toBe(
      funding.expectedHtmlSha256
    )
    expect(out.text).toBe(funding.expectedText)
    // The edit keeps Pen's line and the flag.
    const card = cardGroups(out.html)![0].cards[0]
    expect(card.site).toBe(true)
    expect(card.fit).toBe(card.pipelineFit)
  })

  it('gives byte-identical output to the pipeline for “Consider applying if”', () => {
    expect(funding.fit.map(c => c.key)).toEqual([CORRIGIBILITY, LIGHTCONE])
    // Each case's `fit` is the plain text the page sends; setFitHtml escapes
    // it itself.
    for (const c of funding.fit) {
      const out = setFitHtml(funding.input, c.group, c.key, c.fit)
      expect(createHash('sha256').update(out.html, 'utf8').digest('hex')).toBe(
        c.expectedHtmlSha256
      )
      expect(out.text).toBe(c.expectedText)
      const card = cardGroups(out.html)!
        .flatMap(g => g.cards)
        .find(k => k.key === c.key)!
      expect(card.fit).toBe(c.fit)
    }
  })

  it('refuses a “Consider applying if” line on a card with no description', () => {
    // A funder whose Airtable Description is empty: the site card has no
    // description block for the line to sit in.
    const start = funding.input.indexOf(`<!--card:g1:${LIGHTCONE}-->`)
    const end = funding.input.indexOf('<!--/card-->', start)
    const card = funding.input
      .slice(start, end)
      .replace(
        /<div class="pb"[^>]*><!--f:desc-->[\s\S]*?<!--\/f--><\/div>/,
        ''
      )
    expect(card).not.toContain('<!--f:desc-->')
    const html = funding.input.slice(0, start) + card + funding.input.slice(end)
    expect(() => setFitHtml(html, 'g1', LIGHTCONE, 'x')).toThrow(FitError)
  })

  it('still warns about a status row whose deadline has passed', () => {
    const checks = contentChecks({
      name: 'Funding · Issue #24, 2026',
      listId: '8',
      subject: 'Issue #24, 2026',
      html: funding.input,
      text: funding.expectedText,
      fromEmail: 'funding@news.aisafety.com',
      replyTo: null,
      now: new Date('2026-11-02T09:00:00Z'),
    })
    expect(
      checks.warnings.filter(w => w.kind === 'date').map(w => w.text)
    ).toEqual([
      '“Corrigibility Research Fund” – Accepting applications: “Applications close 31 Oct 2026” (31 October 2026 has passed)',
    ])
  })
})

describe('contentChecks size limit', () => {
  const footer = ' %UNSUBSCRIBELINK% %SENDER-INFO-SINGLELINE%'
  const sizeBlocks = (name: string, html: string, sentHtml?: string) =>
    contentChecks({
      name,
      listId: '6',
      subject: 'Week 47, 2026',
      html,
      sentHtml,
      text: '%UNSUBSCRIBELINK% %SENDER-INFO-SINGLELINE%',
      fromEmail: 'events@news.aisafety.com',
      replyTo: null,
      now: new Date('2026-11-19T12:00:00Z'),
    }).blocks.filter(b => b.includes('KB limit'))

  it('blocks an email over 100,000 bytes', () => {
    expect(
      sizeBlocks(
        'Events · Week 47, 2026',
        `<p>${'a'.repeat(100_000)}</p>${footer}`
      )
    ).toEqual([
      'the email is 100 KB, over the 100 KB limit (Gmail cuts emails off at about 102 KB) – shorten the issue',
    ])
  })

  it('no longer lets the week 46 trial issue through (16 November 2026)', () => {
    expect(
      sizeBlocks(
        'Events · Week 46, 2026',
        `<p>${'a'.repeat(110 * 1024)}</p>${footer}`
      )
    ).toHaveLength(1)
  })

  it('measures the email as sent, without its card data', () => {
    // Inline card data that won't go out doesn't count…
    const body = `<p>${'a'.repeat(95_000)}</p>${footer}`
    const inline = `${body}<!--aisafety-cards:${'Q'.repeat(20_000)}-->`
    const sent = `${body}<!--aisafety-cards-ref:0123456789abcdef-->`
    expect(sizeBlocks('Events · Week 47, 2026', inline, sent)).toEqual([])
    // …and without a separate sent copy, the email is measured as it is.
    expect(sizeBlocks('Events · Week 47, 2026', inline)).toHaveLength(1)
  })
})

/* ─── Test copies ───────────────────────────────────────────────────── */

describe('sendTestCopy', () => {
  // A pretend ActiveCampaign: one draft (campaign 42, message 77, list 6)
  // and the v1 endpoint, which records what it was asked to do.
  const body = '<p>Week 40</p>'
  let html = ''
  let v1calls: URLSearchParams[] = []
  let v1answer: Record<string, unknown> = {}
  const env = { ...process.env }

  beforeEach(() => {
    process.env.ACTIVECAMPAIGN_URL = 'https://ac.example'
    process.env.ACTIVECAMPAIGN_KEY = 'key'
    html = `<!--aisafety-issue:${contentDigest(body)}-->${body}`
    v1calls = []
    v1answer = { result_code: 1, result_message: 'Message sent' }
    const reads: Record<string, unknown> = {
      'campaigns/42': {
        campaign: { id: '42', name: 'Events · Week 40, 2026', status: '0' },
      },
      'campaigns/42/campaignLists': { campaignLists: [{ list: '6' }] },
      'campaigns/42/campaignMessages': {
        campaignMessages: [{ messageid: '77' }],
      },
    }
    vi.stubGlobal('fetch', async (input: unknown, init?: RequestInit) => {
      const url = new URL(String(input))
      if (url.pathname === '/admin/api.php') {
        const call = new URLSearchParams(String(init?.body ?? ''))
        call.set('api_action', url.searchParams.get('api_action') ?? '')
        v1calls.push(call)
        return Response.json(v1answer)
      }
      const path = url.pathname.replace('/api/3/', '')
      if (path === 'messages/77')
        return Response.json({
          message: { id: '77', subject: 'Week 40, 2026', html },
        })
      return path in reads
        ? Response.json(reads[path])
        : new Response('not found', { status: 404 })
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    process.env = { ...env }
  })

  it('mails ActiveCampaign’s test copy to the one address, and does nothing else', async () => {
    await expect(sendTestCopy('42', 'owner@example.com')).resolves.toEqual({
      to: 'owner@example.com',
    })
    expect(v1calls).toHaveLength(1)
    const [call] = v1calls
    expect(call.get('api_action')).toBe('campaign_send')
    expect(call.get('action')).toBe('test')
    expect(call.get('email')).toBe('owner@example.com')
    expect(call.get('campaignid')).toBe('42')
    expect(call.get('messageid')).toBe('77')
  })

  it('refuses a draft that fails the approval checks, before asking ActiveCampaign', async () => {
    html = body // the marker is gone: someone saved it in AC's designer
    await expect(sendTestCopy('42', 'owner@example.com')).rejects.toThrow(
      DraftProblemError
    )
    expect(v1calls).toHaveLength(0)
  })

  it('passes on ActiveCampaign’s reason when it won’t send', async () => {
    v1answer = { result_code: 0, result_message: 'Daily test limit reached' }
    const err = await sendTestCopy('42', 'owner@example.com').catch(e => e)
    expect(err).toBeInstanceOf(TestSendError)
    expect((err as TestSendError).detail).toContain('Daily test limit reached')
  })
})

/* ─── Waves and stopping (pure parts) ─────────────────────────────────── */

const U = (n: number) =>
  `${String(n).repeat(8)}-${String(n).repeat(4)}-4${String(n).repeat(3)}-8${String(n).repeat(3)}-${String(n).repeat(12)}`

describe('parseWaveSegments', () => {
  const P = 'Newsletter wave '
  it('finds the waves by name, in order, and ignores other segments', () => {
    expect(
      parseWaveSegments(P, [
        { name: 'Newsletter wave 2', segmentId: U(2) },
        { name: 'Engaged readers', segmentId: U(9) },
        { name: 'Newsletter wave 3 (everyone else)', segmentId: U(3) },
        { name: 'Newsletter wave 1', segmentId: U(1) },
        { name: 'Newsletter waves old', segmentId: U(8) },
      ])
    ).toEqual([
      { wave: 1, name: 'Newsletter wave 1', segmentId: U(1), last: false },
      { wave: 2, name: 'Newsletter wave 2', segmentId: U(2), last: false },
      {
        wave: 3,
        name: 'Newsletter wave 3 (everyone else)',
        segmentId: U(3),
        last: true,
      },
    ])
    expect(parseWaveSegments(P, [])).toEqual([])
  })

  it('refuses a set that isn’t 1…N with only the last one “(everyone else)”', () => {
    const bad = [
      // a gap
      [
        { name: 'Newsletter wave 1', segmentId: U(1) },
        { name: 'Newsletter wave 3 (everyone else)', segmentId: U(3) },
      ],
      // no catch-all
      [
        { name: 'Newsletter wave 1', segmentId: U(1) },
        { name: 'Newsletter wave 2', segmentId: U(2) },
      ],
      // the catch-all not last
      [
        { name: 'Newsletter wave 1 (everyone else)', segmentId: U(1) },
        { name: 'Newsletter wave 2', segmentId: U(2) },
      ],
      // one wave twice
      [
        { name: 'Newsletter wave 1', segmentId: U(1) },
        { name: 'Newsletter wave 1', segmentId: U(4) },
        { name: 'Newsletter wave 2 (everyone else)', segmentId: U(2) },
      ],
      // only one
      [{ name: 'Newsletter wave 1 (everyone else)', segmentId: U(1) }],
    ]
    for (const saved of bad)
      expect(parseWaveSegments(P, saved)).toEqual({
        error: expect.stringMatching(/aren’t numbered 1 to N/),
      })
    expect(
      parseWaveSegments(P, [
        { name: 'Newsletter wave 1', segmentId: '12' },
        { name: 'Newsletter wave 2 (everyone else)', segmentId: U(2) },
      ])
    ).toEqual({ error: expect.stringMatching(/unexpected id/) })
  })
})

describe('waveTags', () => {
  const def = (
    wave: number,
    last: boolean,
    conditions: Array<[string, string, string]>,
    groupOps = ['and', 'AND']
  ) => ({
    wave,
    name: `Newsletter wave ${wave}`,
    last,
    conditions: conditions.map(([field, op, value]) => ({ field, op, value })),
    groupOps,
  })

  it('reads each wave’s tag; the last wave has none', () => {
    expect(
      waveTags([
        def(1, false, [['tagid', '=', '101']]),
        def(2, false, [['tagid', '=', '102']]),
        def(3, true, [
          ['tagid', '!=', '102'],
          ['tagid', '!=', '101'],
        ]),
      ])
    ).toEqual({ tags: ['101', '102', null] })
  })

  it('refuses conditions that could send an issue twice or never', () => {
    const cases = [
      // wave 1 isn't "has tag X"
      [
        def(1, false, [['tagid', '!=', '101']]),
        def(2, true, [['tagid', '!=', '101']]),
      ],
      // two conditions on a tagged wave
      [
        def(1, false, [
          ['tagid', '=', '101'],
          ['tagid', '=', '102'],
        ]),
        def(2, true, [['tagid', '!=', '101']]),
      ],
      // the last wave misses a tag
      [
        def(1, false, [['tagid', '=', '101']]),
        def(2, false, [['tagid', '=', '102']]),
        def(3, true, [['tagid', '!=', '101']]),
      ],
      // the last wave's conditions joined with OR
      [
        def(1, false, [['tagid', '=', '101']]),
        def(2, false, [['tagid', '=', '102']]),
        def(
          3,
          true,
          [
            ['tagid', '!=', '101'],
            ['tagid', '!=', '102'],
          ],
          ['or', 'AND']
        ),
      ],
      // something other than a tag (fields read back as "list.listid")
      [
        def(1, false, [['list.listid', '=', '6']]),
        def(2, true, [['tagid', '!=', '101']]),
      ],
      // two waves on one tag
      [
        def(1, false, [['tagid', '=', '101']]),
        def(2, false, [['tagid', '=', '101']]),
        def(3, true, [['tagid', '!=', '101']]),
      ],
    ]
    for (const c of cases) expect(waveTags(c)).toHaveProperty('error')
  })
})

describe('waveProgress', () => {
  const ISSUE = 'Events · Week 41, 2026'
  const w = (
    id: string,
    k: number,
    status: string,
    more: { send_amt?: string; ldate?: string | null; n?: number } = {}
  ) => ({
    id,
    name: `${ISSUE} · wave ${k}/${more.n ?? 4}`,
    status,
    send_amt: more.send_amt ?? '500',
    ldate: more.ldate === undefined ? '2026-10-08T09:30:00-05:00' : more.ldate,
  })

  it('starts at wave 1, then the wave after the last one sent', () => {
    expect(waveProgress(4, [])).toMatchObject({
      next: 1,
      notBefore: null,
      holds: [],
      wait: null,
      blocked: null,
      done: false,
    })
    const p = waveProgress(4, [w('2', 2, '5'), w('1', 1, '5')])
    expect(p).toMatchObject({ next: 3, done: false })
    expect(p.notBefore).toBe(Date.parse('2026-10-09T08:30:00Z'))
    expect(p.byWave.map(c => c?.id ?? null)).toEqual(['1', '2', null, null])
  })

  it('waits while an earlier wave is scheduled, sending, paused or held', () => {
    for (const s of ['1', '2', '3', '7']) {
      const p = waveProgress(4, [w('1', 1, s, { ldate: null })])
      expect(p.wait).toMatch(
        /^waves 2–4 can go once wave 1 has finished sending/
      )
      expect(p.going).toBe(true)
    }
    // The one to wait for is the last unfinished one before the next wave.
    expect(
      waveProgress(4, [
        w('1', 1, '5'),
        w('2', 2, '1', { ldate: null }),
        w('3', 3, '1', { ldate: null }),
      ]).wait
    ).toBe(
      'wave 4 can go once wave 3 has finished sending (it is scheduled now)'
    )
  })

  it('every wave scheduled at once (approve once): going, nothing next, not done', () => {
    const p = waveProgress(4, [
      w('1', 1, '5'),
      w('2', 2, '1', { ldate: null }),
      w('3', 3, '1', { ldate: null }),
      w('4', 4, '7', { ldate: null }),
    ])
    expect(p).toMatchObject({
      next: null,
      going: true,
      done: false,
      wait: null,
      blocked: null,
    })
  })

  it('a wave stopped after reaching people ends the run', () => {
    const p = waveProgress(4, [w('1', 1, '4', { send_amt: '300' })])
    expect(p.next).toBeNull()
    expect(p.blocked).toMatch(/wave 1 was stopped after reaching 300 people/)
    // …whatever was scheduled after it, which should be canceled.
    const later = waveProgress(4, [
      w('1', 1, '5'),
      w('2', 2, '4', { send_amt: '120' }),
      w('3', 3, '1', { ldate: null }),
      w('4', 4, '1', { ldate: null }),
    ])
    expect(later.next).toBeNull()
    expect(later.blocked).toMatch(
      /wave 2 was stopped after reaching 120 people.* – cancel the waves still scheduled$/
    )
  })

  it('is done after the last wave, or after a whole-list send', () => {
    const all = [1, 2, 3, 4].map(k => w(String(k), k, '5'))
    expect(waveProgress(4, all)).toMatchObject({ done: true, next: null })
    const whole = waveProgress(4, [
      { id: '9', name: ISSUE, status: '5', send_amt: '3' },
    ])
    expect(whole).toMatchObject({ done: true, next: null })
    expect(whole.blocked).toMatch(
      /already went to the whole list as campaign 9/
    )
  })

  it('refuses mixed-up sends: another number of waves, a wave twice, a gap', () => {
    expect(waveProgress(3, [w('1', 1, '5', { n: 4 })]).blocked).toMatch(
      /the waves changed/
    )
    expect(waveProgress(4, [w('1', 1, '5'), w('5', 1, '1')]).blocked).toMatch(
      /wave 1 of this issue went out twice \(campaigns 1 and 5\)/
    )
    expect(waveProgress(4, [w('2', 2, '5')]).blocked).toMatch(
      /wave 1 of this issue never went out, but wave 2 did/
    )
    expect(waveProgress(4, [w('7', 7, '5')]).blocked).toMatch(/can’t be/)
  })

  it('holds the next wave on a red verdict (not a small sample), or when the finish time is unknown', () => {
    const red = new Map([
      ['1', { verdict: 'red', reasons: ['spam complaints 0.3%'] }],
    ])
    expect(waveProgress(4, [w('1', 1, '5')], red).holds).toEqual([
      'the send watcher flagged wave 1 red: spam complaints 0.3%',
    ])
    const small = new Map([['1', { verdict: 'red', smallSample: true }]])
    expect(waveProgress(4, [w('1', 1, '5')], small).holds).toEqual([])
    const amber = new Map([['1', { verdict: 'amber', reasons: ['x'] }]])
    expect(waveProgress(4, [w('1', 1, '5')], amber).holds).toEqual([])
    expect(waveProgress(4, [w('1', 1, '5', { ldate: null })]).holds[0]).toMatch(
      /doesn’t say when wave 1 finished/
    )
  })

  it('the 18-hour gap sets when the next wave starts, plus room for the verdict until it is in', () => {
    // Wave 1 finished 8 October, 14:30 UTC.
    const pending = waveProgress(4, [w('1', 1, '5')])
    expect(pending.notBefore).toBe(Date.parse('2026-10-09T08:30:00Z'))
    expect(pending.verdictPending).toBe(true)
    expect(pending.startFrom).toBe(Date.parse('2026-10-09T10:00:00Z'))
    const judged = waveProgress(
      4,
      [w('1', 1, '5')],
      new Map([['1', { verdict: 'green', reasons: [] }]])
    )
    expect(judged.verdictPending).toBe(false)
    expect(judged.startFrom).toBe(Date.parse('2026-10-09T08:30:00Z'))
    // Funding is judged too since its move: the same room for the verdict.
    const funding = waveProgress(
      4,
      [w('1', 1, '5')],
      new Map(),
      '-05:00',
      waveTiming('8')
    )
    expect(funding.verdictPending).toBe(true)
    expect(funding.startFrom).toBe(Date.parse('2026-10-09T10:00:00Z'))
    // A test list waits ten minutes after the wave before it finished.
    const test = waveProgress(
      4,
      [w('1', 1, '5')],
      new Map(),
      '-05:00',
      waveTiming('5')
    )
    expect(test.startFrom).toBe(Date.parse('2026-10-08T14:40:00Z'))
  })

  it('holdsAt: the gap holds nothing; a verdict that should be in but isn’t does', () => {
    const p = waveProgress(4, [w('1', 1, '5')])
    // Before the 18 hours, and while there is still room for the verdict.
    expect(holdsAt(p, new Date('2026-10-09T08:29:00Z'))).toEqual([])
    expect(holdsAt(p, new Date('2026-10-09T08:49:00Z'))).toEqual([])
    // Once wave 2 would start inside the watcher's hour with no verdict.
    expect(holdsAt(p, new Date('2026-10-09T08:50:00Z'))).toEqual([
      'the send watcher hasn’t checked wave 1 yet (it was due 9 October 2026, 08:30 UTC), so it would cancel wave 2 before it starts',
    ])
    const judged = waveProgress(
      4,
      [w('1', 1, '5')],
      new Map([['1', { verdict: 'amber', reasons: ['x'] }]])
    )
    expect(holdsAt(judged, new Date('2026-10-10T08:00:00Z'))).toEqual([])
  })
})

/* ─── Approve once: when the waves start (8 Oct 2026) ─────────────────── */

describe('waveSchedule: when each wave of one approval starts', () => {
  const at = (iso: string) => Date.parse(iso)
  const times = (slots: Array<{ wave: number; startsAt: number }>) =>
    slots.map(s => [s.wave, new Date(s.startsAt).toISOString()])

  it('nothing sent yet: wave 1 a minute out, then a day apart', () => {
    expect(
      times(scheduleWaves('6', 1, 4, at('2026-10-08T21:00:00Z'), null))
    ).toEqual([
      [1, '2026-10-08T21:01:00.000Z'],
      [2, '2026-10-09T21:01:00.000Z'],
      [3, '2026-10-10T21:01:00.000Z'],
      [4, '2026-10-11T21:01:00.000Z'],
    ])
  })

  it('wave 1 already sent tonight: waves 2–4 from the 18-hour gap, plus room for the verdict', () => {
    // Wave 1 (the old one-press flow) finished 8 October, 21:40 UTC; Bryce
    // approves the rest the next morning, before its verdict is in.
    const p = waveProgress(4, [
      {
        id: '180',
        name: 'Events · Week 41, 2026 · wave 1/4',
        status: '5',
        send_amt: '541',
        ldate: '2026-10-08T16:40:00-05:00',
      },
    ])
    expect(new Date(p.startFrom!).toISOString()).toBe(
      '2026-10-09T17:10:00.000Z'
    )
    expect(
      times(scheduleWaves('6', 2, 4, at('2026-10-09T09:00:00Z'), p.startFrom))
    ).toEqual([
      [2, '2026-10-09T17:10:00.000Z'],
      [3, '2026-10-10T17:10:00.000Z'],
      [4, '2026-10-11T17:10:00.000Z'],
    ])
    // Pressed later than that: a minute from the press.
    expect(
      times(scheduleWaves('6', 2, 4, at('2026-10-09T18:00:00Z'), p.startFrom))
    ).toEqual([
      [2, '2026-10-09T18:01:00.000Z'],
      [3, '2026-10-10T18:01:00.000Z'],
      [4, '2026-10-11T18:01:00.000Z'],
    ])
  })

  it('one wave left: just that one', () => {
    expect(
      times(scheduleWaves('7', 4, 4, at('2026-10-11T12:00:00Z'), null))
    ).toEqual([[4, '2026-10-11T12:01:00.000Z']])
  })

  it('test lists: two minutes out, then ten minutes apart', () => {
    for (const list of ['4', '5'])
      expect(
        times(scheduleWaves(list, 1, 3, at('2026-10-08T21:00:00Z'), null))
      ).toEqual([
        [1, '2026-10-08T21:02:00.000Z'],
        [2, '2026-10-08T21:12:00.000Z'],
        [3, '2026-10-08T21:22:00.000Z'],
      ])
  })

  it('is the plain rule underneath: the later of now + delay and notBefore, then the spacing', () => {
    expect(
      waveSchedule({
        from: 2,
        waves: 3,
        now: 1000,
        notBefore: 5000,
        delayMs: 100,
        spacingMs: 10,
      })
    ).toEqual([
      { wave: 2, startsAt: 5000 },
      { wave: 3, startsAt: 5010 },
    ])
    expect(
      waveSchedule({
        from: 1,
        waves: 1,
        now: 1000,
        notBefore: 500,
        delayMs: 100,
        spacingMs: 10,
      })
    ).toEqual([{ wave: 1, startsAt: 1100 }])
  })

  it('timing per list: real lists 18 hours + verdict room on Events, Training and Funding', () => {
    expect(waveTiming('6')).toEqual({
      gapMs: 18 * 3_600_000,
      leadMs: 90 * 60_000,
      judged: true,
      delayMs: 1 * 60_000,
      spacingMs: 24 * 3_600_000,
    })
    expect(waveTiming('8')).toEqual(waveTiming('6'))
    expect(waveTiming('5')).toEqual({
      gapMs: 10 * 60_000,
      leadMs: 0,
      judged: false,
      delayMs: 2 * 60_000,
      spacingMs: 10 * 60_000,
    })
  })
})

describe('stopActionsFor', () => {
  it('cancel before it starts, pause while sending, stop or resume once paused', () => {
    expect(stopActionsFor('1', ['6'])).toEqual(['cancel'])
    expect(stopActionsFor('7', ['7'])).toEqual(['cancel'])
    expect(stopActionsFor('2', ['8'])).toEqual(['pause'])
    expect(stopActionsFor('3', ['5'])).toEqual(['stop', 'resume'])
    for (const s of ['0', '4', '5', '6', '9'])
      expect(stopActionsFor(s, ['6'])).toEqual([])
  })

  it('only for single-list sends on lists 5–9', () => {
    expect(stopActionsFor('1', ['4'])).toEqual([])
    expect(stopActionsFor('1', ['3'])).toEqual([])
    // Updates (list 9) since its move.
    expect(stopActionsFor('1', ['9'])).toEqual(['cancel'])
    expect(stopActionsFor('1', ['6', '7'])).toEqual([])
    expect(stopActionsFor('1', [])).toEqual([])
  })
})

describe('editLockFor', () => {
  it('locks card edits while a send of the issue is still going out', () => {
    const c = (status: string, name = 'Events · Week 41, 2026 · wave 1/4') => ({
      id: '5',
      name,
      status,
      send_amt: '10',
    })
    for (const s of ['1', '2', '3', '7', '9'])
      expect(editLockFor([c(s)])).toMatch(
        /^Wave 1 of this issue \(campaign 5\) is /
      )
    for (const s of ['4', '5', '6']) expect(editLockFor([c(s)])).toBeNull()
    expect(editLockFor([c('1', 'Events · Week 41, 2026')])).toMatch(
      /^This issue \(campaign 5\) is scheduled/
    )
    expect(editLockFor([])).toBeNull()
  })

  it('locks them from the approval until the last wave has gone (approve once)', () => {
    const wave = (id: string, k: number, status: string) => ({
      id,
      name: `Events · Week 41, 2026 · wave ${k}/4`,
      status,
      send_amt: status === '5' ? '500' : '0',
    })
    expect(
      editLockFor([
        wave('1', 1, '5'),
        wave('2', 2, '1'),
        wave('3', 3, '1'),
        wave('4', 4, '1'),
      ])
    ).toBe(
      'Waves 2–4 of this issue are scheduled or going out and send this draft’s email as it was approved, so card edits are off until the last of them has gone (or the rest are canceled)'
    )
    expect(
      editLockFor([1, 2, 3, 4].map(k => wave(String(k), k, '5')))
    ).toBeNull()
  })
})

describe('wavesStillToGo', () => {
  it('keeps the draft while a wave of the issue is still to go, not after', () => {
    const wave = (k: number, status: string) => ({
      id: String(k),
      name: `Events · Week 41, 2026 · wave ${k}/4`,
      status,
      send_amt: '10',
    })
    expect(wavesStillToGo([wave(1, '5'), wave(2, '1'), wave(3, '7')])).toMatch(
      /^Waves 2–3 of this issue are still to go out/
    )
    expect(wavesStillToGo([wave(1, '5'), wave(2, '5')])).toBeNull()
    // A whole-list send isn't a wave: the draft isn't needed after it.
    expect(
      wavesStillToGo([
        { id: '9', name: 'Events · Week 41, 2026', status: '1', send_amt: '0' },
      ])
    ).toBeNull()
  })

  it('waveList names a run, a gap or one', () => {
    expect(waveList([4, 2, 3])).toBe('waves 2–4')
    expect(waveList([2, 4])).toBe('waves 2, 4')
    expect(waveList([3])).toBe('wave 3')
  })
})

describe('send delay', () => {
  it('one minute on the real lists, two on the test lists', () => {
    for (const l of ['6', '7', '8']) expect(sendDelayMinutes(l)).toBe(1)
    for (const l of ['4', '5']) expect(sendDelayMinutes(l)).toBe(2)
  })
})

describe('sdateInstant', () => {
  it('reads AC’s send date as an instant, in the account’s offset when it has none', () => {
    expect(sdateInstant('2026-10-09 09:00:00', '-05:00')).toBe(
      '2026-10-09T14:00:00.000Z'
    )
    expect(sdateInstant('2026-10-09T09:00:00-05:00', '+02:00')).toBe(
      '2026-10-09T14:00:00.000Z'
    )
    expect(sdateInstant(null, '-05:00')).toBeNull()
    expect(sdateInstant('soon', '-05:00')).toBeNull()
  })
})

describe('grouping by issue', () => {
  it('groupSends puts an issue’s rows together where its newest stands, highest wave first', () => {
    const r = (id: string, group: string, wave: number | null) => ({
      id,
      group,
      wave: wave == null ? null : { wave },
    })
    expect(
      groupSends([
        r('9', 'a', 2),
        r('8', 'b', null),
        r('7', 'a', 1),
        r('6', 'c', null),
        r('5', 'a', 3),
      ]).map(x => x.id)
    ).toEqual(['5', '9', '7', '8', '6'])
  })

  it('sumIssues groups per list and base name, newest first', () => {
    const s = (name: string, listId: string, ldate: string) => ({
      c: { name, ldate },
      listId,
      list: `list ${listId}`,
    })
    const out = sumIssues([
      s('Events · Week 41, 2026 · wave 1/2', '6', '2026-10-08T10:00:00Z'),
      s('Training · Week 41, 2026', '7', '2026-10-08T12:00:00Z'),
      s('Events · Week 41, 2026 · wave 2/2', '6', '2026-10-09T10:00:00Z'),
      s('Events · Week 41, 2026 · wave 1/2', '5', '2026-10-07T10:00:00Z'),
    ])
    expect(out.map(g => g.rows.map(r => `${r.listId}:${r.c.name}`))).toEqual([
      [
        '6:Events · Week 41, 2026 · wave 2/2',
        '6:Events · Week 41, 2026 · wave 1/2',
      ],
      ['7:Training · Week 41, 2026'],
      ['5:Events · Week 41, 2026 · wave 1/2'],
    ])
  })
})

/* ─── Pen's line on a funder that takes no applications ─────────────── */

describe('setNoteHtml', () => {
  const cardsOf = (html: string) => cardGroups(html)!.flatMap(g => g.cards)
  const [waiting, shut] = [noteEdit.cases[0], noteEdit.cases[3]]
  const NOTE = 'We’ll let you know when public RFPs open.'
  const CLOSED = 'Stopped taking public applications on 15 November 2026.'

  it('reads the line on the cards built with one, and only there', () => {
    expect(
      cardsOf(noteEdit.input).map(c => [c.key, c.note, c.pipelineNote])
    ).toEqual([
      ['recDu3i1y445KRj9w', null, null],
      [waiting.key, NOTE, NOTE],
      [shut.key, CLOSED, CLOSED],
    ])
  })

  it('is no field, so the listing check can’t report it as changed', () => {
    const before = cardsOf(noteEdit.input).map(c => c.fields)
    const out = setNoteHtml(noteEdit.input, 'g0', waiting.key, 'New line.')
    expect(cardsOf(out.html).map(c => c.fields)).toEqual(before)
  })

  it('gives byte-identical output to the pipeline, case after case', () => {
    let html = noteEdit.input
    for (const c of noteEdit.cases) {
      const out = setNoteHtml(html, c.group, c.key, c.note)
      expect(createHash('sha256').update(out.html, 'utf8').digest('hex')).toBe(
        c.expectedHtmlSha256
      )
      expect(out.text).toBe(c.expectedText)
      expect(cardsOf(out.html).find(k => k.key === c.key)).toMatchObject({
        note: c.note,
        pipelineNote: c.key === waiting.key ? NOTE : CLOSED,
      })
      html = out.html
    }
  })

  it('refuses a card built without the line, and unknown cards', () => {
    const set = (key: string) => () =>
      setNoteHtml(noteEdit.input, 'g0', key, 'x')
    expect(set('recDu3i1y445KRj9w')).toThrow(FitError)
    expect(set('recNope')).toThrow(FitError)
    expect(() => setNoteHtml('<p>x</p>', 'g0', 'a', 'x')).toThrow(FitError)
  })
})
