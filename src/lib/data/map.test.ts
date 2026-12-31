import { describe, expect, it, vi } from 'vitest'

const row = (id: string, title: string, link: string) => ({
  id,
  fields: {
    fldqYJa5li27kVOUW: title,
    fldUZfd5kQQP0DoOS: 'A description',
    fldOilqj9tDwl70Rp: link,
    fldSLQDvullnrvmut: 'https://is.gd/short',
  },
})

vi.mock('./public-api', () => ({
  hasAirtableCredentials: () => true,
  fetchPublicData: vi.fn(),
}))
vi.mock('./airtable', async original => ({
  ...(await original<typeof import('./airtable')>()),
  fetchAirtableRecords: async () => [
    row('rec1', 'Suggest entry', 'https://airtable.com/app/form'),
    row('rec2', 'An organization', 'https://example.org/'),
    row('rec3', 'Suggest correction', 'https://airtable.com/app/form'),
  ],
}))

import { getMapData } from './map'

describe('getMapData', () => {
  it("leads the two form pins to the site's own forms", async () => {
    const { records } = await getMapData()
    const row = (title: string) => records.find(r => r.title === title)
    expect(row('Suggest entry')?.link).toBe('/suggest?page=map')
    expect(row('Suggest correction')?.link).toBe('/correction?page=map')
    expect(row('An organization')?.link).toBe('https://example.org/')
    // The poster map's QR code holds the whole address.
    expect(row('Suggest entry')?.shortUrl).toBe(
      'https://aisafety.com/suggest?page=map'
    )
    expect(row('Suggest correction')?.shortUrl).toBe(
      'https://aisafety.com/correction?page=map'
    )
    expect(row('An organization')?.shortUrl).toBe('https://is.gd/short')
  })
})
