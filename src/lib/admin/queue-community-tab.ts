// Which of /communities' tabs a listing lands under, for the Queue's field
// list (Bryce, 2 January 2027: "I don't see local versus online as a
// field"). It is no field of its own: the page works it out from Location
// and Platform (community-tabs.ts), and so does this, with the edits typed
// on the Queue page in. Pure.

import { inTab, scopeOf } from '../community-tabs'

export const COMMUNITIES_TABLE = 'tbluI5Dll697WiSm8'

/** A field's text: an edit's, which wins, or the record's. */
function textOf(
  name: string,
  fields: Readonly<Record<string, unknown>>,
  edits: Readonly<Record<string, string>>
): string {
  const v = name in edits ? edits[name] : fields[name]
  return (
    Array.isArray(v) ? v.join(',') : typeof v === 'string' ? v : ''
  ).trim()
}

/** "Local", "Online", or "Online and Local" (a network open to anyone that
 *  also meets in person). */
export function communityTabsText(
  fields: Readonly<Record<string, unknown>>,
  edits: Readonly<Record<string, string>> = {}
): string {
  const community = {
    scope: scopeOf(textOf('Location', fields, edits) || null),
    platform: textOf('Platform', fields, edits)
      .split(',')
      .map(p => p.trim()),
  }
  return [
    inTab(community, 'online') ? 'Online' : null,
    inTab(community, 'local') ? 'Local' : null,
  ]
    .filter(Boolean)
    .join(' and ')
}
