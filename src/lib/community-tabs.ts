// The two tabs of /communities, Online and Local. Kept in its own module (no
// React or server-only imports) so the page, the Queue's card preview and the
// unit test can all use it, like community-order.ts.
//
// The tabs follow a community's scope (Local when its Location names a place,
// Global when anyone anywhere can join), not how it meets: a place-based
// group on WhatsApp is still for people in that place, so it sits under
// Local. Online is the label visitors see for Global.

export type CommunityTab = 'online' | 'local'

/** The window event the map's "View online communities" button sends, so
 *  the list below switches to its Online tab. The map and the list are
 *  separate parts of the page, and the tab isn't in the router's state
 *  (a tab click writes ?view= with replaceState, which Next doesn't hear),
 *  so the address can't carry it. */
export const SHOW_ONLINE_EVENT = 'communities:show-online'

/** Local: tied to a place (a city, a country, or a region), which the
 *  location names. Global: open to anyone, anywhere. The page's tabs read
 *  it as Local and Online. */
export type CommunityScope = 'Local' | 'Global'

/** A location means the group is tied to that place (the Airtable Type
 *  formula follows the same rule). */
export const scopeOf = (location: string | null): CommunityScope =>
  location ? 'Local' : 'Global'

/** The fields the tab rules read — a Community satisfies this. */
interface Tabbable {
  scope: CommunityScope
  platform: string[]
}

/** The tab a community belongs to: Local when it's tied to a place,
 *  otherwise Online. Its card uses this tab's rows wherever it shows
 *  outside the page's own tabs (the Queue's preview). */
export function homeTab(community: Tabbable): CommunityTab {
  return community.scope === 'Local' ? 'local' : 'online'
}

/** Whether a community shows under a tab. A network open to anyone that also
 *  meets in person (PauseAI, with local groups in many countries) shows
 *  under both. A place-based group that also has a Discord stays under Local
 *  only: it's for people in that place, so under Online it would be noise
 *  for everyone else. */
export function inTab(community: Tabbable, tab: CommunityTab): boolean {
  if (tab === 'online') return community.scope === 'Global'
  return community.scope === 'Local' || community.platform.includes('In person')
}
