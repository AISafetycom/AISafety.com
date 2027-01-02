import {
  canEditCommunitiesMap,
  currentAccess,
  requireAccess,
} from '@/lib/admin/auth'
import { canOpen } from '@/lib/admin/access'
import CommunitiesMapEditor from './CommunitiesMapEditor'

// Nothing here is prerendered: the editor reads Airtable live in the browser
// via /api/admin/communities-map.
export const dynamic = 'force-dynamic'
export const revalidate = 0

export default async function CommunitiesMapEditorPage() {
  // Checked here, not only in the layout: see requireAccess.
  await requireAccess('communitiesMapEditor')
  return (
    <CommunitiesMapEditor
      canEdit={await canEditCommunitiesMap()}
      queue={canOpen(await currentAccess(), 'queue')}
    />
  )
}
