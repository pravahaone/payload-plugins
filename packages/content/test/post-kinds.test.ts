import { describe, expect, it } from 'vitest'

import {
  POST_KINDS,
  postKindOf,
  postStoredPath,
} from '../src/collections/posts/kinds'
import { postPath, POSTS_INDEX } from '../src/lib/post-path'

describe('the kinds of post', () => {
  it('ship three, each under its own segment', () => {
    expect(POST_KINDS.map(({ segment, value }) => [value, segment])).toEqual([
      ['article', 'articles'],
      ['announcement', 'announcements'],
      ['report', 'reports'],
    ])
  })

  it('answer the kind of a stored value, and nothing for one no longer offered', () => {
    expect(postKindOf(POST_KINDS, 'report')?.segment).toBe('reports')
    expect(postKindOf(POST_KINDS, 'retired')).toBeUndefined()
  })
})

describe('a post’s address', () => {
  it('is its kind’s segment and its slug, stored without the leading slash', () => {
    expect(postStoredPath(POST_KINDS[2]!, 'the-day')).toBe('reports/the-day')
    expect(postPath({ path: 'reports/the-day' })).toBe('/reports/the-day')
  })

  it('falls back to the index of every post for a post saved before it had a path', () => {
    expect(postPath({ slug: 'old' })).toBe(`${POSTS_INDEX}/old`)
    expect(postPath({})).toBe('')
  })
})
