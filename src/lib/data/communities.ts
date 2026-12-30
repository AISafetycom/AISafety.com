import {
  fetchAirtableRecords,
  fieldDateOnly,
  fieldAttachmentUrl,
  fieldFeatured,
  fieldNumber,
  fieldString,
  fieldStringArray,
  publishedFormula,
  type AirtableRawRecord,
} from './airtable'
import { fetchPublicData, hasAirtableCredentials } from './public-api'
import { groupTypeOption } from '@/lib/group-types'

export const TABLE_ID = 'tbluI5Dll697WiSm8'
const VIEW_ID = 'viwFIU3lKQHZlpc0b'

// Permanent Airtable field IDs for the Communities table. Fetching,
// filtering and sorting by ID keeps the page working when fields are
// renamed.
const FIELD = {
  name: 'fld6w8ff8niuQCtF8', // Name
  description: 'fld5EkoT2YkkbYaym', // Description
  logo: 'fldAOv9unizM1MOoh', // Logo
  platform: 'fldtB4DH4pavlH2HF', // Platform
  platformWrangled: 'fld4dZD0bxWJn09Uw', // Platform wrangled
  activityLevel: 'fldhmpd6FsN0wAED2', // Activity level
  focus: 'fldmV7OYSEPNKlRAk', // Focus
  groupType: 'fldSPQS7UsxFuCP0S', // Group type
  link: 'flddg6m5nLsQS48Kw', // Link
  location: 'fldxoaSbAsaLQRKGa', // Location (was "Location (if in-person)")
  size: 'fldwpS0uMsn7KjLw0', // Size
  sort: 'fldKaLNPjKAt10KGo', // Sort
  latitude: 'fldfVGghvBxhEPuH1', // Latitude
  longitude: 'fldlavJcz8Zl6MqsC', // Longitude
  featured: 'fldggxJr1i9yxhFex', // Featured
  featuredTagline: 'fldDxqDvO7vgFo2m0', // Featured tagline
  publish: 'fldV8RYP1CVzOvHpf', // Publish?
  hide: 'fldQAl9W6QDPCpdew', // Hide?
  lastModified: 'fldcsXAugffjhKmEH', // Last modified
} as const

export interface Community {
  id: string
  dateAdded: string | null
  lastModified: string | null
  name: string
  description: string
  logo: string | null
  platform: string[]
  platformText: string
  /** Which of the page's tabs shows it (src/lib/community-tabs.ts): Local
   *  under Local, Global under Online. */
  scope: CommunityScope
  /** Deprecated in Data API v1: "Online" and/or "In person", worked out from
   *  platform since the Airtable field it came from was retired. */
  type: string[]
  activityLevel: string
  focus: string
  /** Independent group, University group, or the network it is a local group
   *  of (src/lib/group-types.ts). Null until someone fills it in. */
  groupType: string | null
  joinLink: string
  location: string | null
  size: string | null
  latitude: number | null
  longitude: number | null
  featured: '1' | '2' | null
  featuredTagline: string | null
}

/** Local: tied to a place (a city, a country, or a region), which the
 *  location names. Global: open to anyone, anywhere. The page's tabs read
 *  it as Local and Online. */
export type CommunityScope = 'Local' | 'Global'

/** The Platform option for groups that meet in person. */
export const IN_PERSON = 'In person'

// Until December 2026 the In person option was called "Local", so a record
// read before Airtable's rename still says Local. Both read as In person.
const platformLabel = (p: string) => (p === 'Local' ? IN_PERSON : p)

/** A location means the group is tied to that place (the Airtable Type
 *  formula follows the same rule). */
export const scopeOf = (location: string | null): CommunityScope =>
  location ? 'Local' : 'Global'

/** Data API v1's `type`, as the old Type field had it: In person for a group
 *  that meets in person, Online for one with an online platform. */
function legacyType(platform: string[]): string[] {
  const type: string[] = []
  if (platform.some(p => p !== IN_PERSON)) type.push('Online')
  if (platform.includes(IN_PERSON)) type.push(IN_PERSON)
  return type
}

/** Platform and Type as the page shows them, on a listing that may have
 *  been read before the Airtable changes (contributor mode reads the live
 *  Data API, which can be older than this code). */
function withCurrentLabels(c: Community): Community {
  const platform = c.platform.map(platformLabel)
  return {
    ...c,
    platform,
    platformText: c.platformText.split(', ').map(platformLabel).join(', '),
    scope: scopeOf(c.location),
    type: legacyType(platform),
    groupType: c.groupType ?? null,
  }
}

/**
 * One Communities record (fields keyed by field id) → the listing the page
 * renders, or null when the site would skip it (no name). Publish/Hide
 * filtering stays in getCommunities(), so an unpublished record can still be
 * mapped — the admin Queue previews proposed records through this.
 */
export function communityFromRecord(
  record: AirtableRawRecord
): Community | null {
  const f = record.fields
  const name = fieldString(f[FIELD.name])
  if (!name) return null

  const location = fieldString(f[FIELD.location])
  return withCurrentLabels({
    id: record.id,
    dateAdded: record.createdTime?.slice(0, 10) ?? null,
    lastModified: fieldDateOnly(f[FIELD.lastModified]),
    name,
    description: fieldString(f[FIELD.description]) || '',
    logo: fieldAttachmentUrl(f[FIELD.logo]),
    platform: fieldStringArray(f[FIELD.platform]),
    platformText: fieldString(f[FIELD.platformWrangled]) || '',
    scope: scopeOf(location),
    type: [],
    activityLevel: fieldString(f[FIELD.activityLevel]) || '',
    focus: fieldString(f[FIELD.focus]) || '',
    groupType: fieldString(f[FIELD.groupType]),
    joinLink: fieldString(f[FIELD.link]) || '#',
    location,
    size: fieldString(f[FIELD.size]),
    latitude: fieldNumber(f[FIELD.latitude]),
    longitude: fieldNumber(f[FIELD.longitude]),
    featured: fieldFeatured(f[FIELD.featured]),
    featuredTagline: fieldString(f[FIELD.featuredTagline]),
  })
}

export async function getCommunities(): Promise<Community[]> {
  if (!hasAirtableCredentials())
    return (await fetchPublicData<Community>('communities')).map(
      withCurrentLabels
    )
  const raw = await fetchAirtableRecords({
    tableId: TABLE_ID,
    viewId: VIEW_ID,
    returnFieldsByFieldId: true,
    filterByFormula: publishedFormula(FIELD.publish, FIELD.hide),
    sort: [{ field: FIELD.sort, direction: 'asc' }],
  })

  const results: Community[] = []
  for (const record of raw) {
    const community = communityFromRecord(record)
    if (!community) continue
    if (!groupTypeOption(community.groupType))
      console.warn(
        `[communities] "${community.name}" (${community.id}) has ${
          community.groupType
            ? `a Group type the filter doesn't know, "${community.groupType}"`
            : 'no Group type'
        }, so it disappears whenever that filter is on`
      )
    results.push(community)
  }

  return results
}
