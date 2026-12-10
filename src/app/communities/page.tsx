import { fetchLastUpdated } from '@/lib/data/last-updated'
import PageHeader from '@/components/PageHeader'
import CommunitiesClient from './CommunitiesClient'
import CommunitiesMap from './CommunitiesMap'
import CardsViewTracker from '@/components/CardsViewTracker'
import styles from './page.module.css'
import { getCommunities } from '@/lib/data/communities'
import { inactiveLast } from '@/lib/community-order'
import { pageMetadata } from '@/lib/page-metadata'
import { SITE_PAGES } from '@/lib/site-pages'

export const metadata = pageMetadata(SITE_PAGES.communities)

export default async function CommunitiesPage() {
  const [communities, lastUpdated] = await Promise.all([
    getCommunities(),
    fetchLastUpdated('communities'),
  ])

  return (
    <div>
      <div className={styles.mapWrapper}>
        <CommunitiesMap communities={communities} />
        <h2 className={`${styles.mapTitleOverlay} shadow-text`}>
          Local AI safety communities
        </h2>
      </div>
      <div className="container-default">
        <CardsViewTracker page="Communities" />
        <PageHeader
          title="Communities"
          lastUpdatedIso={lastUpdated.lastUpdated}
          id="communities"
          topPadding="padding-top-40px"
          description={
            <>
              There are many groups dedicated to discussing and contributing to
              AI safety, both{' '}
              <span className="color-teal-300">online and in-person.</span> We
              recommend joining a few.
            </>
          }
        />

        {/* The Online / Local tabs, the featured cards, the filters and the
            cards (the "Related resources" links live in its sidebar) */}
        <CommunitiesClient communities={inactiveLast(communities)} />
      </div>
    </div>
  )
}
