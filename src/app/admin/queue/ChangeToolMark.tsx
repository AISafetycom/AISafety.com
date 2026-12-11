'use client'

import { useEffect } from 'react'
import { CHANGE_TOOL_COOKIE } from '@/lib/admin/change-tool'

/** Marks this browser as one with Queue edit access, so the listing pages
 *  load "Change a listing" for it (src/components/ChangeListingLoader.tsx),
 *  or takes the mark off for someone who can only look. The cookie is
 *  readable by the page's script on purpose and grants nothing: the tool's
 *  route checks the session. Signing out clears it (clearAdminCookie). */
export default function ChangeToolMark({ on }: { on: boolean }) {
  useEffect(() => {
    const secure = window.location.protocol === 'https:' ? '; Secure' : ''
    document.cookie = on
      ? `${CHANGE_TOOL_COOKIE}=1; Path=/; Max-Age=${60 * 60 * 24 * 30}; SameSite=Lax${secure}`
      : `${CHANGE_TOOL_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax${secure}`
  }, [on])
  return null
}
