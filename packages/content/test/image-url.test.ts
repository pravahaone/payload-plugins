import { describe, expect, it } from 'vitest'

import type { Payload } from 'payload'

import { getImageURL } from '../src/server/generate-meta'

const at = (serverURL: string) => ({ config: { serverURL } }) as Payload
const image = { url: '/api/media/file/hero.webp' } as never

describe('getImageURL', () => {
  it('is absolute where Payload holds the site’s address', () => {
    expect(getImageURL(at('https://example.org'), image)).toBe(
      'https://example.org/api/media/file/hero.webp',
    )
    expect(
      getImageURL(at('https://example.org'), {
        url: 'https://assets.example.org/hero.webp',
      } as never),
    ).toBe('https://assets.example.org/hero.webp')
  })

  it('is the upload’s own address where Payload holds none, as on a preview', () => {
    expect(getImageURL(at(''), image)).toBe('/api/media/file/hero.webp')
    expect(
      getImageURL(at(''), {
        url: 'https://assets.example.org/hero.webp',
      } as never),
    ).toBe('https://assets.example.org/hero.webp')
  })

  it('is null without an upload', () => {
    expect(getImageURL(at(''), null)).toBeNull()
    expect(getImageURL(at('https://example.org'), 'an-id')).toBeNull()
  })

  it('is null for an upload that is not a picture, and as before where its type is not read', () => {
    const site = at('https://example.org')
    expect(
      getImageURL(site, {
        mimeType: 'video/mp4',
        url: '/api/media/file/clip.mp4',
      } as never),
    ).toBeNull()
    expect(
      getImageURL(site, {
        mimeType: 'image/webp',
        url: '/api/media/file/hero.webp',
      } as never),
    ).toBe('https://example.org/api/media/file/hero.webp')
    expect(getImageURL(site, image)).toBe(
      'https://example.org/api/media/file/hero.webp',
    )
  })
})
