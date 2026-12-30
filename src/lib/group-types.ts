// The kinds of local group on /communities (the Group type field in
// Airtable), and how the page's two Group type filters tick them. Kept in its
// own module (no React or server-only imports) so the page, the map, and the
// unit test can all use it, like community-tabs.ts.

/** The filter's name for each Airtable option, in the filter's order. A card
 *  or a map popup says the option itself ("University group"); the filter,
 *  which stands for many, says the plural. */
const FILTER_LABELS = new Map([
  ['Independent group', 'Independent groups'],
  ['University group', 'University groups'],
  ['PauseAI', 'PauseAI'],
  ['ControlAI', 'ControlAI'],
  ['AI Safety Awareness Project', 'AI Safety Awareness Project'],
  ['Other network', 'Other networks'],
])

/** The Group type filter's options. */
export const GROUP_TYPE_OPTIONS = [...FILTER_LABELS.values()]

/** The filter draws a line above this one: the kinds before it are groups in
 *  their own right, the rest are local groups of a wider network. */
export const FIRST_NETWORK_OPTION = 'PauseAI'

/** What a filter shows as picked when every kind is unticked, so it reads
 *  "Group type: None" and has a × to undo it. No group matches it. */
export const NO_GROUP_TYPES = 'None'

/** The filter option a group counts under, or null for one with no Group type
 *  or with one the filter doesn't know yet. */
export function groupTypeOption(groupType: string | null): string | null {
  return groupType ? (FILTER_LABELS.get(groupType) ?? null) : null
}

/* The two filters tick differently. The box on the map is always open, so
   every kind starts ticked and unticking one hides it. The pills work like the
   page's other pills: nothing ticked means everything shows. What is kept is
   the box's list, the kinds that show; the pill's ticks are worked out from
   it, so the two always agree. */

export const isEveryType = (shown: string[]) =>
  shown.length === GROUP_TYPE_OPTIONS.length

/** One kind switched on or off, in the filter's order whatever order they
 *  were ticked in. */
export function flipGroupType(list: string[], option: string): string[] {
  return GROUP_TYPE_OPTIONS.filter(
    type => (type === option) !== list.includes(type)
  )
}

/** The kinds that show, as a pill ticks them. */
export function pillTicks(shown: string[]): string[] {
  if (isEveryType(shown)) return []
  return shown.length === 0 ? [NO_GROUP_TYPES] : shown
}

/** The kinds that show once a pill's option is switched. Unticking its last
 *  one, "None" included, shows every kind again. */
export function flipPillTick(shown: string[], option: string): string[] {
  const next = flipGroupType(pillTicks(shown), option)
  return next.length === 0 ? GROUP_TYPE_OPTIONS : next
}
