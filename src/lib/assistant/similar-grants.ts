import { formatUsd } from '@/lib/funding-meta'
import { GRANT_LISTS, type FindGrants } from '@/lib/past-grants'
import type { Listing } from './types'

/*
  What the chatbot's find_similar_grants tool answers: for each funder on the
  site, the past grants that share the most words with a project. The chatbot
  decides which of them are really alike.

  Pure module: the grants come in ready to search (past-grants.ts).
*/

/** How many past grants of each funder the chatbot gets to choose from. */
const GRANTS_PER_FUNDER = 3

/** Lists of a fund that one on the site took over from, by the name its
 *  grants were made under. */
const MADE_BY: Readonly<Record<string, string>> = {
  'long-term-future-fund': 'Long-Term Future Fund',
}

export interface SimilarGrant {
  for: string
  /** The fund it came from, when that was the funder's predecessor. */
  madeBy?: string
  /** "$78k"; left out when only an estimate is known. */
  amount?: string
  year?: string
}

export interface FunderGrants {
  listing: Listing
  grants: SimilarGrant[]
}

export function similarGrants(
  project: string,
  listings: Listing[],
  find: FindGrants
): FunderGrants[] {
  return listings
    .filter(l => l.type === 'funder')
    .map(listing => {
      // The catalog's id is "funder:" and the Airtable record id.
      const lists = GRANT_LISTS[listing.id.split(':')[1]] ?? []
      const grants = find(project, lists, GRANTS_PER_FUNDER).map(g => ({
        for: g.text,
        ...(MADE_BY[g.lists[0]] && { madeBy: MADE_BY[g.lists[0]] }),
        // Two figures are plenty for a past grant.
        ...(g.amount !== null && {
          amount: formatUsd(Number(g.amount.toPrecision(2))),
        }),
        ...(g.year && { year: g.year }),
      }))
      return { listing, grants }
    })
    .filter(f => f.grants.length > 0)
}
