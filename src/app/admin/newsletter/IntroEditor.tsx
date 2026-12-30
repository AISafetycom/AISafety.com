'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { EditorContent, useEditor, useEditorState } from '@tiptap/react'
import { Extension } from '@tiptap/core'
import { Plugin } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import StarterKit from '@tiptap/starter-kit'
import type { TiptapNode } from '@/lib/donation-guide/tiptap-map'
import {
  docToIntro,
  introLink,
  introToDoc,
  type Intro,
} from '@/lib/admin/newsletter-intro'
import { Collapse } from '../Collapse'
import styles from './newsletter.module.css'

// The intro's box (30 Dec 2026): paragraphs with links (Bryce, on adding
// them: "I need to be able to"), and the bold and italics an intro may come
// with. Select words and press Link (or Cmd+K), or paste an address over
// them. The panel around it (NewsletterAdmin.tsx) saves what is typed.

/** Marks the selected words while the cursor is in the address box, where the
 *  browser no longer shows them selected. */
const Picked = Extension.create({
  name: 'picked',
  addProseMirrorPlugins() {
    const { editor } = this
    return [
      new Plugin({
        props: {
          decorations: ({ doc, selection: { empty, from, to } }) =>
            empty || editor.isFocused
              ? null
              : DecorationSet.create(doc, [
                  Decoration.inline(from, to, { class: 'picked' }),
                ]),
        },
      }),
    ]
  },
})

export default function IntroEditor({
  value,
  onChange,
  onBlur,
  children,
}: {
  /** What the box shows: what was typed in it, or the draft's intro. */
  value: Intro
  onChange: (intro: Intro) => void
  onBlur: () => void
  /** More buttons beside Link. */
  children?: ReactNode
}) {
  const [linkOpen, setLinkOpen] = useState(false)
  const [address, setAddress] = useState('')
  const [linkError, setLinkError] = useState<string | null>(null)
  const addressRef = useRef<HTMLInputElement>(null)

  const editor = useEditor({
    immediatelyRender: false,
    autofocus: 'end',
    extensions: [
      Picked,
      StarterKit.configure({
        heading: false,
        blockquote: false,
        bulletList: false,
        orderedList: false,
        listItem: false,
        listKeymap: false,
        code: false,
        codeBlock: false,
        horizontalRule: false,
        strike: false,
        underline: false,
        hardBreak: false,
        trailingNode: false,
        link: {
          openOnClick: false,
          autolink: true,
          linkOnPaste: true,
          defaultProtocol: 'https',
          HTMLAttributes: { rel: null, target: null },
        },
      }),
    ],
    content: introToDoc(value),
    editorProps: {
      attributes: { role: 'textbox', 'aria-label': 'Intro' },
      handleKeyDown: (_view, event) => {
        if (
          !(event.metaKey || event.ctrlKey) ||
          event.key.toLowerCase() !== 'k'
        )
          return false
        event.preventDefault()
        openLinkRef.current()
        return true
      },
    },
    onUpdate: ({ editor: e }) =>
      onChange(docToIntro(e.getJSON() as TiptapNode)),
    onBlur,
  })

  // "As built", or a rewrite on someone else's computer: not from this box.
  useEffect(() => {
    if (!editor) return
    const here = docToIntro(editor.getJSON() as TiptapNode)
    if (JSON.stringify(here) !== JSON.stringify(value))
      editor.commands.setContent(introToDoc(value), { emitUpdate: false })
  }, [editor, value])

  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      link: e?.isActive('link') ?? false,
      href: (e?.getAttributes('link').href as string | undefined) ?? '',
      selected: e ? !e.state.selection.empty : false,
    }),
  })
  const canLink = Boolean(state?.link || state?.selected)

  function openLink() {
    if (!canLink) return
    setAddress((state?.href ?? '').replace(/^mailto:/, ''))
    setLinkError(null)
    setLinkOpen(true)
    // Once the row has opened: a hidden box can't take the cursor.
    requestAnimationFrame(() => addressRef.current?.select())
  }
  const openLinkRef = useRef(openLink)
  useEffect(() => {
    openLinkRef.current = openLink
  })

  function setLink() {
    const href = introLink(address)
    if (!href) {
      setLinkError('That isn’t a web address.')
      return
    }
    editor?.chain().focus().extendMarkRange('link').setLink({ href }).run()
    setLinkOpen(false)
  }

  function removeLink() {
    editor?.chain().focus().extendMarkRange('link').unsetLink().run()
    setLinkOpen(false)
  }

  /** Pressing a button keeps the words selected. */
  const keepFocus = (e: React.MouseEvent) => e.preventDefault()

  return (
    <>
      <EditorContent
        editor={editor}
        className={`${styles.introBox} ${linkOpen ? styles.introLinking : ''}`}
      />
      <div className={styles.fieldActions}>
        <button
          type="button"
          className={styles.rowButton}
          disabled={!canLink}
          title={canLink ? undefined : 'Select the words to link first'}
          aria-expanded={linkOpen}
          onMouseDown={keepFocus}
          onClick={openLink}
        >
          {state?.link ? 'Change link' : 'Link'}
        </button>
        {state?.link && (
          <button
            type="button"
            className={styles.rowButton}
            onMouseDown={keepFocus}
            onClick={removeLink}
          >
            Remove link
          </button>
        )}
        {children}
      </div>
      <Collapse open={linkOpen}>
        <div className={styles.introLink}>
          <input
            ref={addressRef}
            className={styles.fitTextarea}
            aria-label="Link address"
            placeholder="https://…"
            spellCheck={false}
            value={address}
            onChange={e => {
              setAddress(e.target.value)
              setLinkError(null)
            }}
            onKeyDown={e => {
              if (e.key === 'Enter') {
                e.preventDefault()
                setLink()
              }
              if (e.key === 'Escape') {
                e.stopPropagation()
                setLinkOpen(false)
                editor?.commands.focus()
              }
            }}
          />
          <button
            type="button"
            className={styles.rowButton}
            disabled={!address.trim()}
            onClick={setLink}
          >
            Set link
          </button>
          <button
            type="button"
            className={styles.rowButton}
            onClick={() => setLinkOpen(false)}
          >
            Cancel
          </button>
        </div>
        {linkError && <p className={styles.noticeError}>{linkError}</p>}
      </Collapse>
    </>
  )
}
