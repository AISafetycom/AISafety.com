'use client'

import { useState } from 'react'
import AttachmentChip from '@/components/AttachmentChip'

/* <AttachmentChip> without and with its ×, for the /design-system page. A
   client component because the × removes the chip (reload to bring it back). */
export default function AttachmentChipDemo() {
  const [removed, setRemoved] = useState(false)
  return (
    <ul role="list" className="flex flex-wrap items-center gap-24px">
      <AttachmentChip name="Attached.pdf" />
      {!removed && (
        <AttachmentChip
          name="Can be removed.pdf"
          onRemove={() => setRemoved(true)}
        />
      )}
    </ul>
  )
}
