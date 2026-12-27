import { describe, expect, it, vi } from 'vitest'

const row = (id: string, title: string, link: string) => ({
  id,
  fields: {
    fldqYJa5li27kVOUW: title,
    fldUZfd5kQQP0DoOS: 'A description',
    fldOilqj9tDwl70Rp: link,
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
  ],
}))

import { getMapData } from './map'

describe('getMapData', () => {
  it("opens the site's own form from the Suggest entry pin", async () => {
    const { records } = await getMapData()
    const link = (title: string) => records.find(r => r.title === title)?.link
    expect(link('Suggest entry')).toBe('/suggest?page=map')
    expect(link('An organization')).toBe('https://example.org/')
  })
})
