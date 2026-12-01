import MapClient from './MapClient'
import { getMapData } from '@/lib/data/map'
import { formerNamesFor, getFormerNames } from '@/lib/data/former-names'
import { fetchLastUpdated } from '@/lib/data/last-updated'
import { pageMetadata } from '@/lib/page-metadata'
import { SITE_PAGES } from '@/lib/site-pages'

export const metadata = pageMetadata(SITE_PAGES.map)

export default async function MapPage() {
  const [
    { records, suggestEntryLink, suggestCorrectionLink },
    lastUpdated,
    formerNames,
  ] = await Promise.all([
    getMapData(),
    fetchLastUpdated('map'),
    getFormerNames(),
  ])
  // A renamed org stays findable by its old name for a year (Former names
  // table). Added here, not in getMapData, so the Data API stays as it is.
  const orgs = records.map(org => {
    const names = formerNamesFor(
      formerNames,
      org.id,
      org.title,
      org.tooltipTitle,
      org.shortName
    )
    return names ? { ...org, formerNames: names } : org
  })

  return (
    <MapClient
      orgs={orgs}
      lastUpdatedIso={lastUpdated.lastUpdated}
      suggestEntryLink={suggestEntryLink}
      suggestCorrectionLink={suggestCorrectionLink}
    />
  )
}
