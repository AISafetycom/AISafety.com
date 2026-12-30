'use client'

import FeedbackFormLink from './FeedbackFormLink'
import PageLink from './PageLink'
import { trackFooterClick } from '@/lib/analytics'
import { withUtm } from '@/lib/utm'

type FooterLinkProps = {
  /** The footer column's heading, e.g. 'Help us out'. */
  section: string
  /** The link text, also what the click is recorded as. */
  label: string
} & (
  | {
      href: string
      /** Adds the site's UTM tags to a link to another site. The click is
       *  still recorded with the plain address. */
      utm?: boolean
      form?: never
    }
  /** Opens the site's own correction or feedback form by the link. */
  | { form: 'correction' | 'feedback'; href?: never; utm?: never }
)

/** A footer link that records its clicks — the outbound ones especially,
 *  which nothing else would. The tiny client wrapper keeps Footer itself
 *  server-rendered. */
export default function FooterLink({
  href,
  section,
  label,
  form,
  utm,
}: FooterLinkProps) {
  if (form) {
    return (
      <FeedbackFormLink
        kind={form}
        entry="footer"
        className="link"
        onClick={() => trackFooterClick(section, label)}
      >
        {label}
      </FeedbackFormLink>
    )
  }

  // Internal links (e.g. /hackathon) navigate in place; external ones open a
  // new tab as before.
  const external = href.startsWith('http')

  return (
    <PageLink
      href={utm ? withUtm(href, 'Footer') : href}
      target={external ? '_blank' : undefined}
      rel={external ? 'noopener noreferrer' : undefined}
      onClick={() => trackFooterClick(section, label, href)}
    >
      {label}
    </PageLink>
  )
}
