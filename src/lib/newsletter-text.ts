/* The text version of a sent newsletter issue (10 Oct 2026).

   aisafety.com/newsletter/<key>/<issue>/text: the issue as simple text with
   links, and a "Copy text version" button, so a reader can paste it into a
   chat or a doc. The card emails don't paste well (tables, logo tiles); the
   Substack emails did, and community organizers reposted them that way
   (Yanni Kyriacos, TARA, 10 Oct 2026). The email's footer links here, and so
   does the web version's.

   Everything comes from the email as sent, which already carries it:
   - the intro: the email's own paragraphs, links kept, styles dropped;
   - the cards: the card manifest's plain-text blocks (kept in step with
     every edit, reorder and removal on /admin/newsletter), in its order;
   - each card's link: the email's own link for that card
     (/api/nl/<list>/<n>), so a click from a pasted copy counts as the
     newsletter's, like any other click on the issue (Bryce's call).
   The migration note sits in the email's header, not its intro, so it never
   comes along; nor does the footer.

   An Updates issue has no cards: it is a few paragraphs, section headings
   and boxes about what's new (~/Newsletter/updates.py). Its text version is
   read from the email's own body instead (proseBlocks): the same words and
   links, in the same order.

   This module is pure; the read is src/lib/newsletter-web-copy.ts, the
   route src/app/newsletter/[key]/[issue]/text/route.ts. */

import { createHash } from 'node:crypto'
import { WEB_NEWSLETTERS, type WebKey } from '@/lib/newsletter-web'

export interface TextCard {
  title: string
  /** The email's link for the card, else the plain text's own. */
  href: string | null
  /** The lines under the title, as the plain text has them. */
  lines: string[]
}

export interface TextGroup {
  label: string
  notes: string[]
  cards: TextCard[]
}

/** The line a copy starts with, so a paste says where it's from:
 *  "AI Safety Training · Week 41, 2026", linking the issue's web version. */
export interface TextTitle {
  text: string
  href: string
}

/** A piece of an intro paragraph: plain characters (entities already
 *  decoded), with the link, bold and italics they sit in. "\n" is a line
 *  break. Turned back into HTML only by inlineHtml(), which escapes. */
export interface Run {
  text: string
  href?: string
  strong?: boolean
  em?: boolean
}

/** A piece of a cardless issue's body, in the email's order. */
export type TextBlock =
  | { kind: 'paragraph'; runs: Run[] }
  | { kind: 'heading'; text: string }
  /** A box: its title (the link, when it has one) and its description. */
  | { kind: 'item'; title: Run[]; desc: Run[] }

export interface TextVersion {
  /** The intro paragraphs, each as runs. */
  intro: Run[][]
  groups: TextGroup[]
  /** A cardless issue (Updates): everything in its body, in order, in place
   *  of `intro` and `groups` (both empty then). */
  body?: TextBlock[]
}

interface Manifest {
  groups: { id: string; label: string; cards: { key: string }[] }[]
  text: { c?: string; t: string }[]
}

const MANIFEST_RE = /<!--aisafety-cards:([A-Za-z0-9+/=]+)-->/
const CARD_RE = /<!--card:(g\d+):([A-Za-z0-9_-]+)-->([\s\S]*?)<!--\/card-->/g
const URL_LINE_RE = /^https?:\/\/\S+$/
const HEADING_RE = /^== .+ ==$/

/** Pure: the manifest, or null when there's none or it doesn't read. */
function manifest(email: string): Manifest | null {
  const m = MANIFEST_RE.exec(email)
  if (!m) return null
  let raw: unknown
  try {
    raw = JSON.parse(Buffer.from(m[1], 'base64').toString('utf8'))
  } catch {
    return null
  }
  const man = raw as Partial<Manifest> | null
  if (!man || !Array.isArray(man.groups) || !Array.isArray(man.text))
    return null
  const groupsOk = man.groups.every(
    g =>
      g &&
      typeof g.id === 'string' &&
      typeof g.label === 'string' &&
      Array.isArray(g.cards) &&
      g.cards.every(c => c && typeof c.key === 'string')
  )
  const textOk = man.text.every(s => s && typeof s.t === 'string')
  return groupsOk && textOk ? (man as Manifest) : null
}

/** Pure: "<a href="x">" style attribute text back to the address. */
function unescapeAttr(s: string): string {
  return s
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
}

export function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

const NAMED: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  middot: '·',
  ndash: '–',
  mdash: '—',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  hellip: '…',
}

/** Pure: HTML text to plain characters. */
export function decode(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, ent: string) => {
    if (ent[0] === '#') {
      const n =
        ent[1] === 'x' || ent[1] === 'X'
          ? parseInt(ent.slice(2), 16)
          : parseInt(ent.slice(1), 10)
      return Number.isFinite(n) && n > 0 && n <= 0x10ffff
        ? String.fromCodePoint(n)
        : all
    }
    return NAMED[ent.toLowerCase()] ?? all
  })
}

/** Pure: an email paragraph's inside as runs, keeping only text, links
 *  (http(s) only, unless `links` allows more; one to an ActiveCampaign tag
 *  keeps just its words), bold, italics and line breaks. Every other tag is
 *  dropped; no HTML survives as HTML. */
export function parseInline(
  html: string,
  links: RegExp = /^https?:\/\//i
): Run[] {
  const runs: Run[] = []
  let href: string | undefined
  let strong = 0
  let em = 0
  const add = (text: string) => {
    const run: Run = {
      text,
      ...(href ? { href } : {}),
      ...(strong ? { strong: true } : {}),
      ...(em ? { em: true } : {}),
    }
    const last = runs[runs.length - 1]
    if (
      last &&
      last.text !== '\n' &&
      text !== '\n' &&
      last.href === run.href &&
      last.strong === run.strong &&
      last.em === run.em
    )
      last.text += text
    else runs.push(run)
  }
  for (const m of html.matchAll(
    /<(\/?)([a-zA-Z][a-zA-Z0-9]*)\b([^>]*)>|([^<]+)|</g
  )) {
    if (m[2] === undefined) {
      add(decode(m[4] ?? '<'))
      continue
    }
    const close = m[1] === '/'
    const t = m[2].toLowerCase()
    if (t === 'a') {
      const found = close ? null : /\bhref\s*=\s*"([^"]*)"/i.exec(m[3])
      const url = found ? decode(found[1]) : ''
      href = links.test(url) ? url : undefined
    } else if (t === 'br') {
      if (!close) add('\n')
    } else if (t === 'strong' || t === 'b')
      strong = Math.max(0, strong + (close ? -1 : 1))
    else if (t === 'em' || t === 'i') em = Math.max(0, em + (close ? -1 : 1))
  }
  return runs
}

/** Pure: runs as HTML — every character escaped, each link one <a>. */
export function inlineHtml(runs: Run[]): string {
  let out = ''
  let open: string | undefined
  for (const r of runs) {
    if (r.href !== open) {
      if (open) out += '</a>'
      if (r.href) out += `<a href="${esc(r.href)}">`
      open = r.href
    }
    if (r.text === '\n') {
      out += '<br>'
      continue
    }
    let piece = esc(r.text)
    if (r.em) piece = `<em>${piece}</em>`
    if (r.strong) piece = `<strong>${piece}</strong>`
    out += piece
  }
  return open ? out + '</a>' : out
}

/** Pure: runs as plain text. A link whose words are already its address
 *  ("AISafety.com/training") stays as the words; any other gets its address
 *  after it in brackets. */
export function inlinePlain(runs: Run[]): string {
  let out = ''
  for (let i = 0; i < runs.length; ) {
    const href = runs[i].href
    let words = ''
    for (; i < runs.length && runs[i].href === href; i++) words += runs[i].text
    out +=
      href && !/^[\w.-]+\.[a-z]{2,}(\/\S*)?$/i.test(words.trim())
        ? `${words} (${href})`
        : words
  }
  return out.trim()
}

/** Pure: the intro paragraphs of the email (render.py intro_paragraphs():
 *  the <p>s that open the body cell, before its first section or card). */
function introOf(email: string): Run[][] {
  const cell = /<td\b[^>]*class="inner"[^>]*>/.exec(email)
  if (!cell) return []
  const from = cell.index + cell[0].length
  const ends = ['<div', '<!--card:', '</td>']
    .map(s => email.indexOf(s, from))
    .filter(i => i >= 0)
  const region = email.slice(from, ends.length ? Math.min(...ends) : undefined)
  return [...region.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/g)]
    .map(m => {
      const runs = parseInline(m[1])
      if (runs.length) {
        runs[0].text = runs[0].text.trimStart()
        runs[runs.length - 1].text = runs[runs.length - 1].text.trimEnd()
      }
      return runs.filter(r => r.text)
    })
    .filter(runs => runs.some(r => r.text.trim()))
}

/** Pure: each card's own link in the email, by "gN:KEY". */
function cardLinks(email: string): Map<string, string> {
  const out = new Map<string, string>()
  for (const m of email.matchAll(CARD_RE)) {
    const href = /\bhref="(https?:\/\/[^"]+)"/i.exec(m[3])
    if (href) out.set(`${m[1]}:${m[2]}`, unescapeAttr(href[1]))
  }
  return out
}

/** Pure: a card's plain-text block (render.py render_text(): "* Title", the
 *  lines under it indented by two, the link last). */
function cardOf(block: string, href: string | undefined): TextCard | null {
  const lines = block
    .split('\n')
    .map(l => l.trim())
    .filter(Boolean)
  if (!lines.length || !lines[0].startsWith('* ')) return null
  const rest = lines.slice(1)
  const own = rest.length && URL_LINE_RE.test(rest[rest.length - 1])
  return {
    title: lines[0].slice(2).trim(),
    href: href ?? (own ? rest[rest.length - 1] : null),
    lines: own ? rest.slice(0, -1) : rest,
  }
}

/** Pure: an email fragment's runs, trimmed at both ends, empty ones gone. */
function trimmedRuns(html: string): Run[] {
  const runs = parseInline(html)
  if (runs.length) {
    runs[0].text = runs[0].text.trimStart()
    runs[runs.length - 1].text = runs[runs.length - 1].text.trimEnd()
  }
  return runs.filter(r => r.text)
}

const hasWords = (runs: Run[]) => runs.some(r => r.text.trim())

/** Pure: the body of a cardless issue (~/Newsletter/updates.py
 *  render_html()): what sits in the body cell before the footer, in order.
 *  A <p> is a paragraph, a <div> a section heading, and a box (the cell
 *  with class "card") an item whose first <div> is its title and the rest
 *  its description. Empty when the body cell isn't found. */
export function proseBlocks(email: string): TextBlock[] {
  const cell = /<td\b[^>]*class="inner"[^>]*>/.exec(email)
  if (!cell) return []
  const from = cell.index + cell[0].length
  const footer = email.indexOf('<!--web:hide-->', from)
  const region = email.slice(from, footer >= 0 ? footer : undefined)
  const out: TextBlock[] = []
  for (const m of region.matchAll(
    /<td\b[^>]*class="card"[^>]*>([\s\S]*?)<\/td>|<p\b[^>]*>([\s\S]*?)<\/p>|<div\b[^>]*>([\s\S]*?)<\/div>/g
  )) {
    if (m[1] !== undefined) {
      const parts = [...m[1].matchAll(/<div\b[^>]*>([\s\S]*?)<\/div>/g)].map(
        d => trimmedRuns(d[1])
      )
      // A box without a title is its description alone.
      const [title, ...rest] = parts.length > 1 ? parts : [[], ...parts]
      const desc = rest.flatMap((runs, i) =>
        i > 0 && hasWords(runs) ? [{ text: '\n' }, ...runs] : runs
      )
      if (hasWords(title) || hasWords(desc))
        out.push({ kind: 'item', title, desc })
    } else if (m[2] !== undefined) {
      const runs = trimmedRuns(m[2])
      if (hasWords(runs)) out.push({ kind: 'paragraph', runs })
    } else {
      const text = inlinePlain(
        trimmedRuns(m[3]).map(({ text: t }) => ({ text: t }))
      )
      if (text) out.push({ kind: 'heading', text })
    }
  }
  return out
}

/** Pure: the text version of a sent email, or null when there's nothing to
 *  build one from: the card manifest for a card email, the body itself for
 *  a cardless one (Updates). An email that has cards but no readable
 *  manifest gets none. */
export function textVersion(email: string): TextVersion | null {
  const man = manifest(email)
  if (!man) {
    if (/<!--card:|<!--aisafety-cards/.test(email)) return null
    const body = proseBlocks(email)
    return body.length ? { intro: [], groups: [], body } : null
  }
  const links = cardLinks(email)
  const blocks = new Map<string, string>()
  const notes: string[][] = man.groups.map(() => [])
  let heading = -1
  for (const seg of man.text) {
    if (seg.c) {
      blocks.set(seg.c, seg.t)
      continue
    }
    // A section's own notes follow its "== LABEL ==" line, up to the next
    // card; what comes before the first heading is the title and intro, and
    // a segment without a heading is the footer.
    let inSection = false
    for (const line of seg.t.split('\n').map(l => l.trim())) {
      if (HEADING_RE.test(line)) {
        heading++
        inSection = true
      } else if (inSection && line && heading < notes.length)
        notes[heading].push(line)
    }
  }
  const groups = man.groups
    .map((g, i) => ({
      label: g.label,
      notes: notes[i],
      cards: g.cards
        .map(c => {
          const id = `${g.id}:${c.key}`
          const block = blocks.get(id)
          return block === undefined ? null : cardOf(block, links.get(id))
        })
        .filter((c): c is TextCard => c !== null),
    }))
    .filter(g => g.cards.length)
  return groups.length ? { intro: introOf(email), groups } : null
}

/** Pure: bare addresses in a line of plain text as links (funding's
 *  sub-programs carry theirs inline). */
function linkify(line: string): string {
  return esc(line).replace(
    /https?:\/\/[^\s<]+[^\s<.,;:!?)'"]/g,
    url => `<a href="${url}">${url}</a>`
  )
}

/** Pure: the text version as simple HTML — what the page shows and the
 *  button copies. The title first, in bold; one paragraph per card, so a
 *  paste keeps each listing together; detail rows (joined with " · ") in
 *  italics, like the Substack emails had them. */
export function textHtml(tv: TextVersion, title?: TextTitle): string {
  const out: string[] = title
    ? [
        `<p><strong><a href="${esc(title.href)}">${esc(title.text)}</a></strong></p>`,
      ]
    : []
  out.push(...tv.intro.map(p => `<p><em>${inlineHtml(p)}</em></p>`))
  for (const b of tv.body ?? []) {
    if (b.kind === 'paragraph') out.push(`<p>${inlineHtml(b.runs)}</p>`)
    else if (b.kind === 'heading')
      out.push(`<p><strong>${esc(b.text)}</strong></p>`)
    else
      out.push(
        `<p>• ${[b.title, b.desc]
          .filter(hasWords)
          .map(inlineHtml)
          .join('<br>')}</p>`
      )
  }
  for (const g of tv.groups) {
    out.push(`<p><strong>${esc(g.label)}</strong></p>`)
    for (const n of g.notes) out.push(`<p>${linkify(n)}</p>`)
    for (const c of g.cards) {
      const title = c.href
        ? `<a href="${esc(c.href)}">${esc(c.title)}</a>`
        : esc(c.title)
      const rows = c.lines.map(l =>
        l.includes(' · ') ? `<em>${linkify(l)}</em>` : linkify(l)
      )
      out.push(`<p>• ${[title, ...rows].join('<br>')}</p>`)
    }
  }
  return out.join('\n')
}

/** Pure: the text version as plain text, for apps that paste no
 *  formatting: the same title and listings, each link written out under
 *  its line. */
export function textPlain(tv: TextVersion, title?: TextTitle): string {
  const out: string[] = title ? [`${title.text}\n${title.href}`] : []
  out.push(...tv.intro.map(inlinePlain))
  for (const b of tv.body ?? []) {
    if (b.kind === 'paragraph') out.push(inlinePlain(b.runs))
    else if (b.kind === 'heading') out.push(b.text)
    else
      out.push(
        `• ${[b.title, b.desc].filter(hasWords).map(inlinePlain).join('\n')}`
      )
  }
  for (const g of tv.groups) {
    out.push(g.label, ...g.notes)
    for (const c of g.cards)
      out.push(
        [`• ${c.title}`, ...c.lines, ...(c.href ? [c.href] : [])].join('\n')
      )
  }
  return out.join('\n\n') + '\n'
}

/* The button: copies the HTML and the plain text together, so each app
   pastes the one it takes. The copy event works in every browser in a
   click; the Clipboard API is the second try. Allowed by its hash in the
   page's policy, which allows no other script. */
export const TEXT_SCRIPT = `(function () {
  var button = document.getElementById('copy')
  var shown = document.getElementById('text')
  var plain = document.getElementById('plain')
  var label = button.textContent
  var timer
  function say(words) {
    button.textContent = words
    clearTimeout(timer)
    timer = setTimeout(function () { button.textContent = label }, 2500)
  }
  button.addEventListener('click', function () {
    var html = '<meta charset="utf-8">' + shown.innerHTML
    var copied = false
    function onCopy(e) {
      e.clipboardData.setData('text/html', html)
      e.clipboardData.setData('text/plain', plain.value)
      e.preventDefault()
      copied = true
    }
    document.addEventListener('copy', onCopy)
    try { document.execCommand('copy') } catch (e) {}
    document.removeEventListener('copy', onCopy)
    if (copied) return say('Copied')
    var failed = function () { say('Select the text below to copy it') }
    if (!navigator.clipboard || !window.ClipboardItem) return failed()
    navigator.clipboard.write([new ClipboardItem({
      'text/html': new Blob([html], { type: 'text/html' }),
      'text/plain': new Blob([plain.value], { type: 'text/plain' })
    })]).then(function () { say('Copied') }, failed)
  })
})()`

export const TEXT_SCRIPT_HASH =
  'sha256-' + createHash('sha256').update(TEXT_SCRIPT).digest('base64')

/** Pure: the text version's page. `emailHref` is the issue's web version
 *  (a path on the site); the copy's title links it in full. `seen` is the
 *  image that counts the view (seenImage in newsletter-web.ts). */
export function textPage(
  tv: TextVersion,
  key: WebKey,
  subject: string,
  emailHref: string,
  seen = ''
): string {
  const sender = WEB_NEWSLETTERS[key].sender
  const title = {
    text: `${sender} · ${subject}`,
    href: `https://aisafety.com${emailHref}`,
  }
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<meta name="color-scheme" content="dark">
<title>${esc(subject)} – text version – ${esc(sender)}</title>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;600&display=swap" rel="stylesheet">
<style>
  body { margin:0; background:#00191b; color:#aab2b3; font-family:Inter, -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif; }
  main { max-width:576px; margin:0 auto; padding:72px 32px 96px; }
  .label { font-size:13px; line-height:22px; margin:0 0 8px; color:#8e999a; }
  h1 { font-size:32px; line-height:40px; font-weight:400; letter-spacing:-1px; color:#fff; margin:0 0 12px; }
  .lede { font-size:15px; line-height:25px; font-weight:300; margin:0 0 24px; }
  .actions { display:flex; flex-wrap:wrap; align-items:center; gap:12px 24px; margin:0 0 40px; }
  button { height:48px; padding:0 20px; border:none; border-radius:24px; background:#fff; color:#00191b; font-family:inherit; font-size:15px; font-weight:600; letter-spacing:-0.3px; cursor:pointer; }
  button:hover { background:#f3f3f3; }
  button:focus-visible, a:focus-visible { outline:2px solid #a6dad9; outline-offset:3px; }
  .actions a { font-size:14px; }
  a { color:#a6dad9; text-decoration-color:#325354; text-underline-offset:2px; }
  .text { border-top:1px solid #1c3334; padding-top:32px; font-size:15px; line-height:25px; font-weight:300; color:#e3e5e6; overflow-wrap:anywhere; }
  .text p { margin:0 0 20px; }
  .text strong { font-weight:600; color:#fff; }
  textarea { display:none; }
  @media (max-width:660px) { main { padding:48px 16px 72px; } }
</style>
</head>
<body>
<main>
<p class="label">${esc(sender)} · Text version</p>
<h1>${esc(subject)}</h1>
<p class="lede">This issue as simple text with links, ready to paste anywhere.</p>
<div class="actions">
<button type="button" id="copy">Copy text version</button>
<a href="${esc(emailHref)}">View the email</a>
</div>
<div class="text" id="text">
${textHtml(tv, title)}
</div>
<textarea id="plain" readonly aria-hidden="true" tabindex="-1">${esc(textPlain(tv, title))}</textarea>
</main>${seen}
<script>${TEXT_SCRIPT}</script>
</body>
</html>`
}
