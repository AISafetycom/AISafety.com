'use client'

import { useEffect } from 'react'
import { isIosSafari, withZoomLimit } from '@/lib/ios-zoom'

/** Stops Safari on iPhones and iPads zooming the page in when a text box is tapped
 *  (src/lib/ios-zoom.ts). Renders nothing. */
export default function IosZoomLimit() {
  useEffect(() => {
    if (!isIosSafari(navigator)) return
    const limit = () => {
      const viewport = document.querySelector<HTMLMetaElement>(
        'meta[name="viewport"]'
      )
      if (!viewport) return
      const limited = withZoomLimit(viewport.content)
      if (viewport.content !== limited) viewport.content = limited
    }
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
  }, [])
  return null
}
