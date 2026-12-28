import { unstable_cache } from 'next/cache'
import {
  grantFinder,
  readGrants,
  type FindGrants,
  type PastGrant,
} from '@/lib/past-grants'

// AISafety.fund's compact grant file (about 3 MB), the one its own site loads.
// Its data is CC BY-NC-SA 4.0; the chatbot's part of /privacy credits it.
const GRANTS_URL = 'https://aisafety.fund/data/grantLists.slim.json'

async function fetchGrants(): Promise<{ readAt: string; grants: PastGrant[] }> {
  // The file is over the 2 MB a cached fetch may hold; what readGrants keeps of
  // it is well under, and that is what gets cached.
  const response = await fetch(GRANTS_URL, {
    cache: 'no-store',
    signal: AbortSignal.timeout(10_000),
  })
  if (!response.ok) {
    throw new Error(`AISafety.fund answered ${response.status} for its grants`)
  }
  return {
    readAt: new Date().toISOString(),
    grants: readGrants(await response.json()),
  }
}

// A day old at most. When a refresh fails, the last good copy stays in use.
const cachedGrants = unstable_cache(fetchGrants, ['past-grants', 'v1'], {
  revalidate: 86_400,
  tags: ['past-grants'],
})

// Getting the grants ready to search takes a moment, so a running server keeps
// the result until the cache hands back a newer copy.
let ready: { readAt: string; find: FindGrants } | null = null

export async function getGrantFinder(): Promise<FindGrants> {
  const { readAt, grants } = await cachedGrants()
  if (ready?.readAt !== readAt) ready = { readAt, find: grantFinder(grants) }
  return ready.find
}
