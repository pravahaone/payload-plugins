import { describe, expect, it } from 'vitest'

import { getSitePath } from '../src/lib/site-path'

describe('an upload’s url, as the site draws it', () => {
  it('is a path where Payload wrote its own file route absolute', () => {
    expect(getSitePath('http://localhost:3000/api/media/file/a%20b.png')).toBe(
      '/api/media/file/a%20b.png',
    )
    expect(
      getSitePath('https://example.org/api/album-photos/file/c.jpg?1'),
    ).toBe('/api/album-photos/file/c.jpg?1')
  })

  it('is left whole where a bucket or a CDN serves it, or it is a path already', () => {
    for (const url of [
      'https://assets.example.org/media/a.png',
      'https://x.public.blob.vercel-storage.com/a.png',
      '/api/media/file/a.png',
    ]) {
      expect(getSitePath(url)).toBe(url)
    }
  })
})
