import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const put = vi.hoisted(() => vi.fn())
vi.mock('@vercel/blob', () => ({ put, list: vi.fn() }))
vi.mock('./airtable', () => ({
  airtableRequest: vi.fn(),
  listAll: vi.fn(),
  isRecordId: () => true,
}))
vi.mock('next/cache', () => ({
  revalidateTag: vi.fn(),
  revalidatePath: vi.fn(),
  unstable_cache: (fn: unknown) => fn,
}))
vi.mock('./session', () => ({ sealToken: vi.fn() }))
vi.mock('@/lib/assistant/catalog', () => ({ getCatalog: vi.fn() }))

import { isNotePicture } from './queue-note-pictures'
import { storeNotePictures } from './queue-note-store'

// The first bytes of each kind, as pictureType reads them.
const PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0,
]).toString('base64')
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0]).toString(
  'base64'
)
const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>').toString(
  'base64'
)

describe('storing the screenshots of a note', () => {
  beforeEach(() => {
    put.mockReset()
    put.mockImplementation(async (path: string) => ({
      url: `https://abc123.public.blob.vercel-storage.com/${path}`,
    }))
  })
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('puts each on the store under queue/notes/, named at random, typed by its bytes', async () => {
    vi.stubEnv('BLOB_READ_WRITE_TOKEN', 'test-token')
    const links = await storeNotePictures([PNG, JPEG])
    expect(put).toHaveBeenCalledTimes(2)
    const [path, bytes, opts] = put.mock.calls[0]
    expect(path).toMatch(/^queue\/notes\/[0-9a-f]{32}\.png$/)
    expect(Buffer.isBuffer(bytes)).toBe(true)
    expect(opts).toEqual({
      access: 'public',
      addRandomSuffix: false,
      contentType: 'image/png',
    })
    expect(put.mock.calls[1][0]).toMatch(/^queue\/notes\/[0-9a-f]{32}\.jpg$/)
    // Two names, never the same twice.
    expect(put.mock.calls[0][0]).not.toBe(put.mock.calls[1][0])
    expect(links).toHaveLength(2)
    for (const l of links) expect(isNotePicture(l)).toBe(true)
  })

  it('stores nothing for none', async () => {
    vi.stubEnv('BLOB_READ_WRITE_TOKEN', 'test-token')
    expect(await storeNotePictures([])).toEqual([])
    expect(put).not.toHaveBeenCalled()
  })

  it('refuses what is not a picture, before storing any', async () => {
    vi.stubEnv('BLOB_READ_WRITE_TOKEN', 'test-token')
    await expect(storeNotePictures([PNG, SVG])).rejects.toMatchObject({
      status: 400,
    })
    expect(put).not.toHaveBeenCalled()
  })

  it('without a store off the live site, keeps each as a data: link', async () => {
    vi.stubEnv('BLOB_READ_WRITE_TOKEN', '')
    vi.stubEnv('VERCEL_ENV', '')
    const links = await storeNotePictures([PNG])
    expect(links).toEqual([`data:image/png;base64,${PNG}`])
    expect(isNotePicture(links[0])).toBe(true)
    expect(put).not.toHaveBeenCalled()
  })

  it('without a store on the live site, refuses', async () => {
    vi.stubEnv('BLOB_READ_WRITE_TOKEN', '')
    vi.stubEnv('VERCEL_ENV', 'production')
    await expect(storeNotePictures([PNG])).rejects.toMatchObject({
      status: 503,
    })
    expect(put).not.toHaveBeenCalled()
  })
})
