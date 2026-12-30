import { describe, expect, it } from 'vitest'
import {
  fitWithin,
  MAX_IMAGE_BYTES,
  MAX_IMAGE_PIXELS,
  needsRedraw,
  REDRAWN_PX,
  tooBig,
} from './image-file'

const MB = 1024 * 1024
const PX = 256 * 256

describe('needsRedraw', () => {
  it('leaves the types the server takes alone, up to the limit exactly', () => {
    for (const type of ['image/png', 'image/jpeg', 'image/webp']) {
      expect(needsRedraw({ type, size: MAX_IMAGE_BYTES }, PX)).toBe(false)
      expect(needsRedraw({ type, size: MAX_IMAGE_BYTES + 1 }, PX)).toBe(true)
    }
  })

  it('redraws every other type, and a file whose type is unknown', () => {
    for (const type of [
      'image/svg+xml',
      'image/gif',
      'image/avif',
      'image/heic',
      '',
    ]) {
      expect(needsRedraw({ type, size: 10 }, PX)).toBe(true)
    }
  })
})

describe('needsRedraw, for a small file with a huge picture in it', () => {
  it("redraws what the server wouldn't open", () => {
    const file = { type: 'image/png', size: 10 }
    expect(needsRedraw(file, MAX_IMAGE_PIXELS)).toBe(false)
    expect(needsRedraw(file, MAX_IMAGE_PIXELS + 1)).toBe(true)
  })
})

describe('tooBig', () => {
  it('lets through anything a logo could be', () => {
    expect(tooBig({ size: 100 * MB })).toBeNull()
    expect(tooBig({ size: 100 * MB + 1 })).toMatch(/over 100 MB/)
  })
})

describe('fitWithin', () => {
  it('shrinks the longest side and keeps the shape', () => {
    expect(fitWithin(8000, 4000, 1024)).toEqual([1024, 512])
    expect(fitWithin(3000, 6000, 1024)).toEqual([512, 1024])
  })

  it('never makes an image larger, or a side vanish', () => {
    expect(fitWithin(64, 32, 1024)).toEqual([64, 32])
    expect(fitWithin(9000, 2, 1024)).toEqual([1024, 1])
  })

  it('makes a drawing as large as asked, whatever size it says it is', () => {
    expect(fitWithin(24, 12, 1024, true)).toEqual([1024, 512])
    expect(fitWithin(90000, 45000, 1024, true)).toEqual([1024, 512])
  })

  it('has a last size that fits even uncompressed', () => {
    const [width, height] = fitWithin(5000, 5000, REDRAWN_PX.at(-1)!)
    expect(width * height * 4).toBeLessThan(MAX_IMAGE_BYTES)
  })
})
