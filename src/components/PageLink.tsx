'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import type { ComponentPropsWithoutRef } from 'react'
import { isPlainClick } from '@/lib/feedback-form'

type PageLinkProps = Omit<ComponentPropsWithoutRef<typeof Link>, 'href'> & {
  href: string
}

/** A <Link> that scrolls back to the top when it points to the page you're
 *  already on. Next.js keeps the scroll position there, so in the footer such
 *  a click looked like it did nothing. It has no look of its own. */
export default function PageLink({ href, onClick, ...rest }: PageLinkProps) {
  const pathname = usePathname()

  return (
    <Link
      href={href}
      onClick={e => {
        onClick?.(e)
        if (e.defaultPrevented || href !== pathname || !isPlainClick(e)) return
        e.preventDefault()
        const lessMotion = window.matchMedia(
          '(prefers-reduced-motion: reduce)'
        ).matches
        window.scrollTo({ top: 0, behavior: lessMotion ? 'auto' : 'smooth' })
      }}
      {...rest}
    />
  )
}
