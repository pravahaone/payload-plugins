import { describe, expect, it } from 'vitest'

import { pagePath } from '../src/lib/page-path'

describe('pagePath', () => {
  it('is the stored path, a segment to each level of the tree', () => {
    expect(pagePath({ path: 'centers/north/history', slug: 'history' })).toBe(
      '/centers/north/history',
    )
  })

  it('is the root for the home page, which is served by its slug', () => {
    expect(pagePath({ path: 'home', slug: 'home' })).toBe('')
    expect(pagePath({ slug: 'home' })).toBe('')
  })

  it('answers by the slug for a page saved before it had a path', () => {
    expect(pagePath({ path: null, slug: 'contact' })).toBe('/contact')
    expect(pagePath({})).toBe('')
  })
})
