/** A newsletter's history from its Substack export, for the Newsletters
 *  tab's subscriber tiles: how many people each issue was emailed to. Every
 *  newsletter's export was added on the tab (the last, Updates, on
 *  1 December 2026) and the button was then taken away, since none is on
 *  Substack any more; the saved counts are read with parseSubstackHistory.
 *  Never an address. */

import { SUBSTACK_PUBLICATIONS, type SubstackIssue } from './subscribers'

export interface SubstackHistory {
  /** The publication it's for, as in email_list.<publication>.csv. */
  publication: string
  /** The newest moment it covers (its latest signup or send), epoch ms. */
  asOf: number
  /** People on the list when it was exported, app-only readers included. */
  onList: number
  /** Every emailed issue, oldest first. */
  issues: SubstackIssue[]
}

/** Most issues a history may hold: about 40 years of weekly ones. */
const MAX_ISSUES = 2000

/** Pure: a history as the site receives or stores it, checked. Null when
 *  it isn't one. */
export function parseSubstackHistory(raw: unknown): SubstackHistory | null {
  const h = raw as Partial<SubstackHistory> | null
  const isCount = (n: unknown): n is number =>
    typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 10_000_000
  const isTime = (t: unknown): t is number =>
    typeof t === 'number' &&
    Number.isFinite(t) &&
    t > Date.UTC(2015, 0, 1) &&
    t < Date.now() + 86_400_000
  if (
    !h ||
    typeof h !== 'object' ||
    typeof h.publication !== 'string' ||
    !SUBSTACK_PUBLICATIONS.includes(h.publication) ||
    !isTime(h.asOf) ||
    !isCount(h.onList) ||
    !Array.isArray(h.issues) ||
    h.issues.length === 0 ||
    h.issues.length > MAX_ISSUES
  )
    return null
  const issues: SubstackIssue[] = []
  for (const i of h.issues as unknown[]) {
    const issue = i as Partial<SubstackIssue> | null
    if (!issue || !isTime(issue.t) || !isCount(issue.n)) return null
    issues.push({ t: issue.t, n: issue.n })
  }
  issues.sort((a, b) => a.t - b.t)
  return { publication: h.publication, asOf: h.asOf, onList: h.onList, issues }
}
