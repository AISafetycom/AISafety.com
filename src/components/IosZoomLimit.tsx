'use client'

import { useEffect } from 'react'
import {
  alwaysLetsPinch,
  isIos,
  withoutZoomLimit,
  withZoomLimit,
} from '@/lib/ios-zoom'

const TEXT_BOXES = 'input, select, textarea, [contenteditable]'

function setViewport(change: (viewport: string) => string) {
  const viewport = document.querySelector<HTMLMetaElement>(
    'meta[name="viewport"]'
  )
  if (!viewport) return
  const changed = change(viewport.content)
  if (viewport.content !== changed) viewport.content = changed
}

/** Stops iPhones and iPads zooming the page in when a text box is tapped, in any
 *  browser (src/lib/ios-zoom.ts). It's in the root layout, so every page and form
 *  has it. Renders nothing. */
export default function IosZoomLimit() {
  useEffect(() => {
    if (!isIos(navigator)) return
    const limit = () => setViewport(withZoomLimit)

    if (alwaysLetsPinch(navigator.userAgent)) {
      limit()
      // Next.js writes the setting afresh a moment after each move to another
      // page, so put the limit back whenever the head changes.
      const observer = new MutationObserver(limit)
      observer.observe(document.head, {
        childList: true,
        subtree: true,
        attributeFilter: ['content'],
      })
      return () => observer.disconnect()
    }

    // On while a text box is in use. The browser decides whether to zoom just
    // after focusin, so the limit is in place by then. A box that's removed
    // while in use (a sent form) gives no focusout, so watch for that too.
    const update = () =>
      setViewport(
        document.activeElement?.matches(TEXT_BOXES)
          ? withZoomLimit
          : withoutZoomLimit
      )
    document.addEventListener('focusin', update)
    document.addEventListener('focusout', update)
    const observer = new MutationObserver(update)
    observer.observe(document.body, { childList: true, subtree: true })
    return () => {
      document.removeEventListener('focusin', update)
      document.removeEventListener('focusout', update)
      observer.disconnect()
    }
  }, [])
  return null
}
