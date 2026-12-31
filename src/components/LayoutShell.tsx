'use client'

import { usePathname } from 'next/navigation'
import Navigation from './Navigation'
import Footer from './Footer'
import Assistant from './assistant/Assistant'
import MapPreload from './MapPreload'
import CallBanner from './CallBanner'

// Routes that render without Navigation/Footer/Assistant
const standaloneRoutes = ['/poster-map', '/admin', '/work-test']

// The same, but with the menu's logo, as the way home.
const logoOnlyRoutes = ['/suggest', '/correction', '/feedback', '/contact']

function isOneOf(routes: string[], pathname: string) {
  return routes.some(
    route => pathname === route || pathname.startsWith(`${route}/`)
  )
}

export default function LayoutShell({
  children,
  counts,
  preview,
}: {
  children: React.ReactNode
  counts: Partial<Record<string, number>>
  /** This browser is in preview mode (see PreviewBanner). */
  preview: boolean
}) {
  const pathname = usePathname()

  if (isOneOf(standaloneRoutes, pathname)) {
    return <>{children}</>
  }
  if (isOneOf(logoOnlyRoutes, pathname)) {
    return (
      <>
        <Navigation logoOnly />
        {children}
      </>
    )
  }

  return (
    <>
      {/* Visitors in the USA only, until 15 January 2027 (CallBanner). */}
      <CallBanner />
      <Navigation counts={counts} preview={preview} />
      {/* The page's own content, marked as the main landmark so screen-reader
          users can jump straight past the menu to it. */}
      <main>{children}</main>
      <Footer />
      <Assistant />
      <MapPreload />
    </>
  )
}
