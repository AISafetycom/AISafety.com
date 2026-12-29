import { describe, expect, it } from 'vitest'
import { IMAGE_TYPES, MAX_IMAGE_BYTES, imageFileProblem } from './image-file'

describe('imageFileProblem', () => {
  it('takes every listed type, up to the limit exactly', () => {
    for (const type of IMAGE_TYPES) {
      expect(imageFileProblem({ type, size: MAX_IMAGE_BYTES })).toBeNull()
    }
  })

  it('refuses other types, and a file whose type is unknown', () => {
    for (const type of ['application/pdf', 'image/gif', 'image/heic', '']) {
      expect(imageFileProblem({ type, size: 10 })).toMatch(/type of file/)
    }
  })

  it('refuses a file over the limit', () => {
    expect(
      imageFileProblem({ type: 'image/png', size: MAX_IMAGE_BYTES + 1 })
    ).toMatch(/over 4 MB/)
  })

  it('names the type first when both are wrong', () => {
    expect(
      imageFileProblem({ type: 'video/mp4', size: MAX_IMAGE_BYTES * 9 })
    ).toMatch(/type of file/)
  })
})
