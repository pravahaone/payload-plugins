import { describe, expect, it } from 'vitest'

import { createAlbumPhotosCollection } from '../src/collections/albums/photos'

// Without an image transformer, Payload keeps what follows the last dot of
// the name the hook gives; with one, it writes the type it detects.
const rename = (name: string, mimetype: string) => {
  const config = createAlbumPhotosCollection({
    slugMap: { albumPhotos: 'album-photos' } as never,
  })
  const req = { file: { mimetype, name } } as never
  for (const hook of config.hooks?.beforeOperation ?? []) {
    void hook({ args: {}, req } as never)
  }
  return (req as { file: { name: string } }).file.name
}

describe("a photo's stored name", () => {
  it('takes its extension from the type, not from the uploaded name', () => {
    expect(rename('priya-and-kids', 'image/jpeg')).toMatch(
      /^[0-9a-f-]{36}\.jpg$/,
    )
    expect(rename('beach.JPEG', 'image/png')).toMatch(/^[0-9a-f-]{36}\.png$/)
  })
})
