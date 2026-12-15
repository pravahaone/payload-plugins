import { describe, expect, it } from 'vitest'

import { buildPagePath } from '../src/lib/build-page-path'

describe('buildPagePath', () => {
  it('is the stored path, a segment to each level of the tree', () => {
    expect(
      buildPagePath({ path: 'centers/north/history', slug: 'history' }),
    ).toBe('/centers/north/history')
  })

  it('is the root for the home page, which is served by its slug', () => {
    expect(buildPagePath({ path: 'home', slug: 'home' })).toBe('')
    expect(buildPagePath({ slug: 'home' })).toBe('')
  })

  it('answers by the slug for a page saved before it had a path', () => {
    expect(buildPagePath({ path: null, slug: 'contact' })).toBe('/contact')
    expect(buildPagePath({})).toBe('')
  })
})
