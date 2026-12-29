'use client'

import { useEffect } from 'react'

/** Whether it's a file being dragged, not text or a link. */
export function hasFile(e: { dataTransfer: DataTransfer | null }): boolean {
  return Boolean(e.dataTransfer?.types.includes('Files'))
}

/** For a page with somewhere to drop a file. A browser opens a file dropped
 *  anywhere else in place of the page, losing what was typed, so this makes
 *  nothing happen on a near miss. The place itself calls preventDefault(). */
export function useRefuseStrayFiles(): void {
  useEffect(() => {
    function refuse(e: DragEvent) {
      if (e.defaultPrevented || !e.dataTransfer || !hasFile(e)) return
      e.preventDefault()
      e.dataTransfer.dropEffect = 'none'
    }
    window.addEventListener('dragover', refuse)
    window.addEventListener('drop', refuse)
    return () => {
      window.removeEventListener('dragover', refuse)
      window.removeEventListener('drop', refuse)
    }
  }, [])
}
