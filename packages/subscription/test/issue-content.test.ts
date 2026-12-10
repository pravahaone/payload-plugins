import { describe, expect, it } from 'vitest'

import { readIssueContent } from '../src/issues/content'

/** The issue a post reads as, the post being `doc`. */
const issueOf = (doc: Record<string, unknown>) =>
  readIssueContent({
    collection: 'posts',
    id: 1,
    kind: 'publish',
    locale: 'en',
    options: { collections: [{ slug: 'posts' }] } as never,
    payload: { findByID: async () => ({ title: 'Spring', ...doc }) } as never,
  })

describe('the names an issue credits', () => {
  it('are the linked biographies, then the printed names', async () => {
    expect(
      (
        await issueOf({
          byline: [{ name: 'Ana Ortiz' }],
          printedByline: [{ id: 'a', name: 'Guest Writer' }],
        })
      )?.byline,
    ).toBe('Ana Ortiz and Guest Writer')
  })

  it('are the printed names where the post links no biography', async () => {
    expect(
      (await issueOf({ printedByline: [{ name: 'Guest Writer' }] }))?.byline,
    ).toBe('Guest Writer')
  })

  it('are the template’s authors where the post has no byline', async () => {
    expect(
      (await issueOf({ populatedAuthors: [{ name: 'Dana Fox' }] }))?.byline,
    ).toBe('Dana Fox')
  })
})
