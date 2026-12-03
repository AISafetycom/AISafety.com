// Single source of truth for the public API's collection endpoints. Drives the
// route handlers (filter whitelists, cache TTLs), the /api/v1 index, and the
// generated OpenAPI spec, so each endpoint is described in exactly one place.

export interface EndpointDef {
  slug: string
  title: string
  description: string
  // Query params consumers may filter by (whitelist).
  filterFields: string[]
  // Output field names, for documentation / OpenAPI.
  fields: string[]
  // CDN cache TTL (seconds) for this endpoint's responses.
  cacheSeconds: number
  // Featured slot + tagline are rendered on the public page, so the API
  // keeps them in the output (default: stripped — see handler.ts).
  featuredPublic?: boolean
}

export const ENDPOINTS: EndpointDef[] = [
  {
    slug: 'communities',
    title: 'Communities',
    description: 'AI safety communities, groups, and meetups.',
    filterFields: [
      'platform',
      'scope',
      'type',
      'activityLevel',
      'focus',
      'size',
      'location',
    ],
    fields: [
      'id',
      'name',
      'description',
      'logo',
      'platform',
      'platformText',
      'scope',
      'type',
      'activityLevel',
      'focus',
      'joinLink',
      'location',
      'size',
      'latitude',
      'longitude',
      'featured',
      'featuredTagline',
    ],
    cacheSeconds: 3600,
    featuredPublic: true,
  },
  {
    slug: 'organizations',
    title: 'Organizations',
    description: 'Organizations on the AI safety landscape map.',
    filterFields: ['category', 'status', 'scale'],
    fields: [
      'id',
      'title',
      'tooltipTitle',
      'shortName',
      'description',
      'category',
      'status',
      'logo',
      'mapLogo',
      'link',
      'shortUrl',
      'x',
      'y',
      'scale',
    ],
    cacheSeconds: 3600,
  },
  {
    slug: 'events',
    title: 'Events',
    description:
      'Conferences, hackathons, meetups, and other AI safety events.',
    filterFields: ['type', 'location', 'host', 'mode', 'cost'],
    fields: [
      'id',
      'name',
      'description',
      'url',
      'type',
      'location',
      'mode',
      'host',
      'cost',
      'startDate',
      'endDate',
      'startTime',
      'endTime',
      'applicationStatus',
      'applicationsClose',
      'notYetOpen',
      'deadlineType',
      'logo',
    ],
    cacheSeconds: 3600,
  },
  {
    slug: 'training',
    title: 'Training programs',
    description: 'Fellowships, courses, and bootcamps in AI safety.',
    filterFields: [
      'type',
      'location',
      'mode',
      'focus',
      'entryBar',
      'stipend',
      'recurring',
    ],
    fields: [
      'id',
      'name',
      'description',
      'url',
      'type',
      'location',
      'mode',
      'focus',
      'entryBar',
      'timeCommitment',
      'stipend',
      'lengthBucket',
      'recurring',
      'startDate',
      'startDateApprox',
      'endDate',
      'applicationStatus',
      'applicationsClose',
      'notYetOpen',
      'typicalLength',
      'logo',
    ],
    cacheSeconds: 3600,
  },
  {
    slug: 'jobs',
    title: 'Jobs',
    description: 'Open roles in AI safety.',
    filterFields: [
      'organization',
      'location',
      'roleType',
      'workLocation',
      'minimumExperience',
    ],
    fields: [
      'id',
      'name',
      'description',
      'organization',
      'logo',
      'skillSet',
      'location',
      'minimumExperience',
      'roleType',
      'workLocation',
      'url',
      'datePublished',
    ],
    cacheSeconds: 3600,
  },
  {
    slug: 'funding',
    title: 'Funding',
    description: 'Funders and grant programs for AI safety work.',
    // recipientType is '' on every record (deprecated, see the changelog) but
    // stays a filter until v2, so ?recipientType= keeps answering as before.
    // acceptingApplications is deprecated too: worked out from
    // applicationStatus and deadline since its Airtable field was retired
    // (28 Oct 2026), with the same values, so its filter answers as before.
    filterFields: [
      'type',
      'recipientType',
      'acceptingApplications',
      'applicationStatus',
      'whoCanApply',
    ],
    fields: [
      'id',
      'name',
      'description',
      'logo',
      'type',
      'recipientType',
      'acceptingApplications',
      'applicationStatus',
      'deadline',
      'whoCanApply',
      'grantSize',
      'grantMinUsd',
      'grantMaxUsd',
      'url',
      'featured',
      'featuredTagline',
    ],
    cacheSeconds: 3600,
    featuredPublic: true,
  },
  {
    slug: 'courses',
    title: 'Self-study courses',
    description: 'Self-study courses and learning materials.',
    filterFields: ['category', 'courseType', 'organizer'],
    fields: [
      'id',
      'name',
      'description',
      'category',
      'courseType',
      'organizer',
      'url',
      'image',
      'featured',
      'featuredTagline',
    ],
    cacheSeconds: 3600,
    featuredPublic: true,
  },
  {
    slug: 'advisors',
    title: 'Advisors',
    description: 'People offering AI safety career and research advice.',
    // focus is deprecated: worked out from focusAreas since its Airtable
    // field was retired (28 Oct 2026), with the same values, so ?focus=
    // answers as before until v2 drops it.
    filterFields: [
      'focus',
      'status',
      'whoItsFor',
      'focusAreas',
      'applications',
    ],
    fields: [
      'id',
      'name',
      'description',
      'logo',
      'focus',
      'whoItsFor',
      'focusAreas',
      'applications',
      'status',
      'url',
      'featured',
      'featuredTagline',
    ],
    cacheSeconds: 3600,
    featuredPublic: true,
  },
  {
    slug: 'media-channels',
    title: 'Media channels',
    description: 'Podcasts, newsletters, blogs, and video channels.',
    filterFields: ['type'],
    fields: [
      'id',
      'name',
      'description',
      'logo',
      'type',
      'url',
      'featured',
      'featuredTagline',
    ],
    cacheSeconds: 3600,
    featuredPublic: true,
  },
  {
    slug: 'founder-resources',
    title: 'Founder resources',
    description: 'Resources for founders of AI safety projects.',
    filterFields: ['type'],
    fields: [
      'id',
      'name',
      'description',
      'image',
      'type',
      'website',
      'featured',
      'featuredTagline',
    ],
    cacheSeconds: 3600,
    featuredPublic: true,
  },
  {
    slug: 'projects',
    title: 'Projects',
    description: 'Volunteer and collaboration opportunities.',
    filterFields: ['status'],
    fields: [
      'id',
      'name',
      'description',
      'status',
      'contact',
      'featured',
      'featuredTagline',
    ],
    cacheSeconds: 3600,
    featuredPublic: true,
  },
]

export function getEndpoint(slug: string): EndpointDef {
  const def = ENDPOINTS.find(e => e.slug === slug)
  if (!def) throw new Error(`Unknown API endpoint slug: '${slug}'`)
  return def
}
