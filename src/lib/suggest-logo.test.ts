import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import { MAX_IMAGE_BYTES } from '@/lib/image-file'
import { prepareLogo } from '@/lib/suggest-logo'

const pixels = () =>
  sharp({ create: { width: 8, height: 4, channels: 4, background: '#f00' } })

const svg = (inner: string, size = 'viewBox="0 0 100 50"') =>
  new Blob([
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" ${size}>${inner}</svg>`,
  ])

const file = (bytes: Buffer, type = '') =>
  new Blob([new Uint8Array(bytes)], { type })

const drawn = (logo: { base64: string } | null) =>
  sharp(Buffer.from(logo!.base64, 'base64'))

describe('prepareLogo', () => {
  it('passes on a PNG, a JPG and a WebP as they are', async () => {
    for (const [bytes, contentType, filename] of [
      [await pixels().png().toBuffer(), 'image/png', 'logo.png'],
      [await pixels().jpeg().toBuffer(), 'image/jpeg', 'logo.jpg'],
      [await pixels().webp().toBuffer(), 'image/webp', 'logo.webp'],
    ] as const) {
      expect(await prepareLogo(file(bytes))).toEqual({
        filename,
        contentType,
        base64: bytes.toString('base64'),
      })
    }
  })

  it('goes by what the file is, not what it says it is', async () => {
    const bytes = await pixels().jpeg().toBuffer()
    expect((await prepareLogo(file(bytes, 'image/png')))?.contentType).toBe(
      'image/jpeg'
    )
  })

  it('draws an SVG as a PNG, large enough to stay sharp', async () => {
    const logo = await prepareLogo(
      svg('<rect width="100" height="50" fill="red"/><script>alert(1)</script>')
    )
    expect(logo?.contentType).toBe('image/png')
    expect(logo?.filename).toBe('logo.png')
    const { format, width, height } = await drawn(logo).metadata()
    expect({ format, width, height }).toEqual({
      format: 'png',
      width: 1024,
      height: 512,
    })
  })

  it("doesn't load what an SVG points at", async () => {
    const picture = `${process.cwd()}/public/images/hal9000.png`
    const logo = await prepareLogo(
      svg(
        `<image xlink:href="file://${picture}" width="100" height="50"/><image xlink:href="${picture}" width="100" height="50"/>`
      )
    )
    // Nothing drawn: every pixel is see-through.
    expect((await drawn(logo).stats()).channels[3].max).toBe(0)
  })

  it.each([
    ['an empty file', new Blob([])],
    ['a page', new Blob(['<html></html>'], { type: 'image/png' })],
    ['a file over the limit', new Blob([new Uint8Array(MAX_IMAGE_BYTES + 1)])],
    ['a drawing too large to draw', svg('', 'width="90000" height="90000"')],
    [
      'entities that unfold without end',
      new Blob([
        `<!DOCTYPE l [<!ENTITY a "aaaaaaaaaa">${[...'bcdefgh']
          .map((c, i) => `<!ENTITY ${c} "${`&${'abcdefg'[i]};`.repeat(10)}">`)
          .join(
            ''
          )}]><svg xmlns="http://www.w3.org/2000/svg"><text>&h;</text></svg>`,
      ]),
    ],
  ])('refuses %s', async (_, blob) => {
    expect(await prepareLogo(blob)).toBeNull()
  })

  it("draws a type cards don't show as a PNG, whatever its name says", async () => {
    for (const bytes of [
      await pixels().gif().toBuffer(),
      await pixels().avif().toBuffer(),
      await pixels().tiff().toBuffer(),
    ]) {
      const logo = await prepareLogo(file(bytes, 'image/png'))
      expect(logo?.contentType).toBe('image/png')
      const { format, width, height } = await drawn(logo).metadata()
      expect({ format, width, height }).toEqual({
        format: 'png',
        width: 8,
        height: 4,
      })
    }
  })

  it('leaves out where a photo was taken, and keeps it the right way up', async () => {
    const photo = await pixels()
      .removeAlpha()
      .withExif({ IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '10/1 46/1 0/1' } })
      .withMetadata({ orientation: 6 })
      .jpeg()
      .toBuffer()
    expect((await sharp(photo).metadata()).exif).toBeDefined()
    const logo = await prepareLogo(file(photo))
    expect(logo?.contentType).toBe('image/jpeg')
    const { exif, width, height } = await drawn(logo).metadata()
    expect(exif).toBeUndefined()
    expect({ width, height }).toEqual({ width: 4, height: 8 })
  })
})
