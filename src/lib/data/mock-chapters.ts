import type { Community } from './communities'
import mock from './mock-chapters.json'
import universityGroups from './mock-university-groups.json'

/**
 * MOCK-UP ONLY, never for merge. The local groups of PauseAI, ControlAI
 * and the AI Safety Awareness Project that clear the bar, as cards
 * of their own (sample descriptions, parent logos), spread evenly through
 * the real list so they sit among today's groups. Shown on
 * /communities?mock=chapters.
 */
export function withMockChapters(list: Community[]): Community[] {
  const chapters = mock as unknown as Community[]
  const out: Community[] = []
  const step = list.length / chapters.length
  let j = 0
  list.forEach((c, i) => {
    out.push(c)
    while (j < chapters.length && j * step <= i) out.push(chapters[j++])
  })
  while (j < chapters.length) out.push(chapters[j++])
  return out
}

/** The Group type filter's options. */
export const GROUP_TYPES = [
  'Independent groups',
  'University groups',
  'PauseAI',
  'ControlAI',
  'AI Safety Awareness Project',
]

/** The filter draws a line above this one: the kinds before it are local AI
 *  safety groups in their own right, the rest are chapters of a wider
 *  organization. */
export const FIRST_CHAPTER_TYPE = 'PauseAI'

const universityIds = new Set(universityGroups.map(g => g.id))

/** What kind of group it is. The mock groups carry their movement; the live
 *  listings are told apart by name, and by a hand-made list of the groups run
 *  at one university (the real version needs an Airtable field for it). */
export function groupTypeOf(c: Community): string {
  const tagged = (c as Community & { network?: string }).network
  if (tagged) return tagged
  if (c.name.startsWith('AI Safety Awareness Group'))
    return 'AI Safety Awareness Project'
  // The movements' own listings, which show under Local as Worldwide.
  if (c.name === 'PauseAI' || c.name === 'ControlAI') return c.name
  return universityIds.has(c.id) ? 'University groups' : 'Independent groups'
}

/** The kind as one group's card and pin say it: "University group". */
export function groupTypeLabel(c: Community): string {
  return groupTypeOf(c).replace(/ groups$/, ' group')
}

/** Whether a list holds the mock groups, so the real page stays as it is. */
export function hasMockChapters(list: Community[]): boolean {
  return list.some(c => c.id.startsWith('mock'))
}
