import { useLayoutEffect, useRef } from 'react'

/** The map + panel never shrink below this, even on a short window (the
 *  page scrolls instead). Matches min-height in map-editor.module.css. */
const MIN_EDITOR_HEIGHT = 480

/** Sizes a map editor's map + panel to the space between the toolbar and the
 *  bottom of the window (minus the page padding), so nothing is cut off.
 *  Re-measured on resize and whenever anything above or below changes height
 *  (the toolbar's status wrapping onto a second line, say). The ref goes on
 *  the .split of map-editor.module.css. */
export function useEditorHeight() {
  const splitRef = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = splitRef.current
    if (!el) return
    const main = el.closest('main')
    const apply = () => {
      const split = el.getBoundingClientRect()
      const mainBottom = main?.getBoundingClientRect().bottom ?? split.bottom
      const below = mainBottom - split.bottom
      const top = split.top + window.scrollY
      const h = Math.floor(window.innerHeight - top - below)
      el.style.setProperty(
        '--editor-height',
        `${Math.max(MIN_EDITOR_HEIGHT, h)}px`
      )
    }
    apply()
    window.addEventListener('resize', apply)
    const ro = new ResizeObserver(apply)
    if (main) ro.observe(main)
    return () => {
      window.removeEventListener('resize', apply)
      ro.disconnect()
    }
  }, [])
  return splitRef
}
