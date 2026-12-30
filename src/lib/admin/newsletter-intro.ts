/*
  The intro of a newsletter as its box on /admin/newsletter holds it (30 Dec
  2026, Bryce: "please make the intro paragraph editable", "Same for all
  newsletters", and of adding links there: "I need to be able to"): its
  paragraphs, each a list of runs (plain characters, with the link, bold and
  italics they sit in). Links are the addresses a reader ends up at, never
  the click counter's: newsletter.ts turns them into those on saving.

  Pure, for the page and the server alike.
*/

import type { TiptapNode } from '@/lib/donation-guide/tiptap-map'
import { cleanLink } from '@/lib/admin/newsletter-site-rows'
import type { Run } from '@/lib/newsletter-text'

export type Intro = Run[][]

const EMAIL_RE = /^(?:mailto:)?([^\s@/:?]+@[^\s@/:?]+\.[^\s@/:?]+)$/i

/** What was typed as a link's address: a web address (without tracking
 *  tags, `https://` put in front when missing) or an email address; null
 *  when it is neither. */
export function introLink(typed: string): string | null {
  const email = EMAIL_RE.exec(typed.trim())
  return email ? `mailto:${email[1]}` : cleanLink(typed)
}

/** The intro as it is saved: single spaces, none at the ends of a paragraph
 *  or a link, like runs joined, empty paragraphs left out. A run's keys
 *  always come in the same order, so two intros compare as JSON. */
export function cleanIntro(intro: Intro): Intro {
  return intro
    .map(paragraph => {
      // A space at either end of a link stands beside it, not under the line.
      const loose = paragraph.flatMap((run, i) => {
        if (!run.href) return [run]
        const [, before, text, after] = /^(\s*)([\s\S]*?)(\s*)$/.exec(run.text)!
        const starts = paragraph[i - 1]?.href !== run.href
        const ends = paragraph[i + 1]?.href !== run.href
        return [
          { text: starts ? before : '' },
          {
            ...run,
            text: (starts ? '' : before) + text + (ends ? '' : after),
          },
          { text: ends ? after : '' },
        ]
      })
      const out: Run[] = []
      for (const { text: raw, href, strong, em } of loose) {
        const last = out[out.length - 1]
        let text = raw.replace(/\s+/g, ' ')
        if (!last || last.text.endsWith(' ')) text = text.trimStart()
        if (!text) continue
        if (
          last &&
          last.href === href &&
          !last.strong === !strong &&
          !last.em === !em
        )
          last.text += text
        else
          out.push({
            text,
            ...(href ? { href } : {}),
            ...(strong ? { strong: true } : {}),
            ...(em ? { em: true } : {}),
          })
      }
      const last = out[out.length - 1]
      if (last) last.text = last.text.trimEnd()
      return last?.text ? out : out.slice(0, -1)
    })
    .filter(paragraph => paragraph.length > 0)
}

/** Whether two intros say the same, links and bold included. */
export function sameIntro(a: Intro, b: Intro): boolean {
  return JSON.stringify(cleanIntro(a)) === JSON.stringify(cleanIntro(b))
}

/** The intro as plain text, a blank line between paragraphs. */
export function introText(intro: Intro): string {
  return intro.map(p => p.map(r => r.text).join('')).join('\n\n')
}

/** The intro as the editor's document (TipTap JSON). */
export function introToDoc(intro: Intro): TiptapNode {
  const content = intro.map<TiptapNode>(paragraph => ({
    type: 'paragraph',
    content: paragraph.map(({ text, href, strong, em }) => ({
      type: 'text',
      text,
      marks: [
        ...(href ? [{ type: 'link', attrs: { href } }] : []),
        ...(strong ? [{ type: 'bold' }] : []),
        ...(em ? [{ type: 'italic' }] : []),
      ],
    })),
  }))
  return {
    type: 'doc',
    content: content.length ? content : [{ type: 'paragraph' }],
  }
}

/** The editor's document as an intro, as typed (cleanIntro() is for
 *  saving). A link to something that isn't an address is left out. */
export function docToIntro(doc: TiptapNode): Intro {
  return (doc.content ?? []).map(paragraph =>
    (paragraph.content ?? []).map(node => {
      const mark = (type: string) => node.marks?.find(m => m.type === type)
      const to = mark('link')?.attrs?.href
      const href = typeof to === 'string' ? introLink(to) : null
      return {
        text: node.text ?? ' ',
        ...(href ? { href } : {}),
        ...(mark('bold') ? { strong: true } : {}),
        ...(mark('italic') ? { em: true } : {}),
      }
    })
  )
}
