import { describe, expect, it } from 'vitest'

import type { PayloadRequest } from 'payload'

import { generatePreviewPath } from '../src/lib/preview-path'

const req = { payload: { config: {} } } as unknown as PayloadRequest

const target = (url: string) =>
  new URLSearchParams(url.split('?')[1]).get('path')

describe('generatePreviewPath', () => {
  it('previews in the language being edited', () => {
    expect(
      target(
        generatePreviewPath({
          collection: 'posts',
          locale: 'fr',
          path: '/news/a',
          req,
        }),
      ),
    ).toBe('/fr/news/a')
    expect(
      target(
        generatePreviewPath({
          collection: 'pages',
          locale: 'hi',
          slug: 'about',
          req,
        }),
      ),
    ).toBe('/hi/about')
  })

  it('leaves the path bare on a site without localization', () => {
    expect(
      target(generatePreviewPath({ collection: 'pages', slug: 'about', req })),
    ).toBe('/about')
    expect(
      target(
        generatePreviewPath({
          collection: 'pages',
          locale: '',
          slug: 'about',
          req,
        }),
      ),
    ).toBe('/about')
  })

  it('names the document by the last segment of its unprefixed path', () => {
    const url = generatePreviewPath({
      collection: 'posts',
      locale: 'en',
      path: '/news/a',
      req,
    })
    expect(new URLSearchParams(url.split('?')[1]).get('slug')).toBe('a')
    expect(
      new URLSearchParams(
        generatePreviewPath({
          collection: 'posts',
          locale: 'en',
          path: '/',
          req,
        }).split('?')[1],
      ).get('slug'),
    ).toBe('')
  })
})
