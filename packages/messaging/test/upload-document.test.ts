import { describe, expectTypeOf, it } from 'vitest'

import type { FileSize } from 'payload'

import type { UploadDocument } from '../src/email'

describe("an upload node's document", () => {
  it('takes a media document as the database returns it, nulls and all', () => {
    // A file that is no image has no height or width.
    const pdf = {
      filename: 'program.pdf',
      height: null,
      mimeType: 'application/pdf',
      url: '/api/media/file/program.pdf',
      width: null,
      variants: { thumbnail: { height: null, url: null, width: null } },
    }
    expectTypeOf(pdf).toExtend<UploadDocument>()
    expectTypeOf<Pick<FileSize, 'height' | 'url' | 'width'>>().toExtend<
      NonNullable<NonNullable<UploadDocument['variants']>[string]>
    >()
  })
})
