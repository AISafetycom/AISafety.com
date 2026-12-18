import type { Community } from './communities'
import mock from './mock-chapters.json'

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

/** The Network filter's options: groups that belong to no movement first,
 *  then each movement in the mock-up. */
export const NETWORKS = [
  'Independent groups',
  'PauseAI',
  'ControlAI',
  'AI Safety Awareness Project',
]

/** The movement a group belongs to. The mock groups carry it; of the live
 *  listings, only the AI Safety Awareness Project's two groups have one. */
export function networkOf(c: Community): string {
  const tagged = (c as Community & { network?: string }).network
  if (tagged) return tagged
  if (c.name.startsWith('AI Safety Awareness Group'))
    return 'AI Safety Awareness Project'
  return 'Independent groups'
}

/** Whether a list holds the mock groups, so the real page stays as it is. */
export function hasMockChapters(list: Community[]): boolean {
  return list.some(c => c.id.startsWith('mock'))
}
