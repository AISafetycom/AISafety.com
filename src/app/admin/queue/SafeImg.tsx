'use client'

import { useState } from 'react'

/** A picture that turns into its plain box when its link does not load
 *  (an Airtable link that has run out), instead of the browser's broken
 *  picture. `lazy` waits until it is scrolled to, for a long list. */
export default function SafeImg({
  src,
  className,
  empty,
  lazy = false,
}: {
  src: string | null | undefined
  className: string
  empty: React.ReactNode
  lazy?: boolean
}) {
  const [dead, setDead] = useState<string | null>(null)
  if (!src || dead === src) return <>{empty}</>
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className={className}
      src={src}
      alt=""
      loading={lazy ? 'lazy' : undefined}
      onError={() => setDead(src)}
    />
  )
}
