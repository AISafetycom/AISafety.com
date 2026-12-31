import { worksQueue } from '@/lib/admin/access'
import {
  canEditMap,
  currentAdmin,
  queueMode,
  requireAccess,
} from '@/lib/admin/auth'
import { queueTeammates } from '@/lib/admin/users'
import ChangeToolMark from './ChangeToolMark'
import QueueAdmin from './QueueAdmin'

// Nothing here is prerendered: the page reads the queue live in the browser
// via /api/admin/queue.
export const dynamic = 'force-dynamic'
export const revalidate = 0

export default async function QueueAdminPage() {
  // Checked here, not only in the layout: see requireAccess.
  await requireAccess('queue')
  // View-only sessions get the same page without the deciding parts; the
  // API refuses their writes regardless. A 'suggest' grant ("Bryce checks
  // first") gets every part, with its decisions sent as suggestions; a
  // 'choose' grant decides changes, can send any one of them that way, and
  // always does on an addition.
  // The name this person's decisions are kept under (queue-history.ts), so
  // the page can tell their own from someone else's.
  const me = await currentAdmin()
  const mode = (await queueMode()) ?? 'view'
  // Who a "Note for Rob" can go to: the people whose decisions are, or can
  // be, checked first. Only someone who decides writes one. A list that can't be read
  // leaves the button off rather than the page.
  let teammates: string[] = []
  if (mode === 'edit') {
    try {
      teammates = (await queueTeammates()).filter(
        n => n !== (me?.name || me?.email)
      )
    } catch (e) {
      console.warn(
        `[admin-queue] could not read who a note can go to: ${e instanceof Error ? e.message : e}`
      )
    }
  }
  return (
    <>
      {/* The listing pages load "Change a listing" for a browser that has
          been here as someone who works the Queue: "can edit" ticked, with
          or without a check by Bryce (Bryce, 11 December 2026). */}
      <ChangeToolMark on={worksQueue(mode)} />
      <QueueAdmin
        mode={mode}
        canMoveMap={await canEditMap()}
        me={me?.name || me?.email || null}
        teammates={teammates}
      />
    </>
  )
}
