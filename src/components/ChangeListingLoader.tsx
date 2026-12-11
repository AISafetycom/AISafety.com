'use client'

import dynamic from 'next/dynamic'
import { usePathname } from 'next/navigation'
import { useSyncExternalStore } from 'react'
import { CHANGE_PAGES, hasChangeToolCookie } from '@/lib/admin/change-tool'

// The admin's "Change a listing" tool (src/lib/admin/change-request.ts) on
// the listing pages. For a visitor this is all there is of it: it renders
// nothing, on the server and in the browser, and fetches nothing. Only a
// browser carrying the cookie the Queue page sets for people who work the
// Queue fetches the tool's code, as a file of its own. The cookie only
// decides that fetch: the tool shows nothing until the server says the
// signed-in session may use it, and checks the session on every request.
const ChangeListing = dynamic(
  () => import('@/app/admin/change-listing/ChangeListing'),
  { ssr: false }
)

const subscribe = () => () => {}

export default function ChangeListingLoader() {
  const pathname = usePathname()
  const marked = useSyncExternalStore(
    subscribe,
    () => hasChangeToolCookie(document.cookie),
    () => false
  )
  if (!marked || !CHANGE_PAGES.includes(pathname)) return null
  return <ChangeListing />
}
