import { describe, expect, it } from 'vitest'

import {
  getIssueContent,
  renderSnapshot,
} from '../src/issues/get-issue-content'

/** The issue a post reads as, the post being `doc`. */
const getIssue = (doc: Record<string, unknown>) =>
  getIssueContent({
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
        await getIssue({
          byline: [{ name: 'Ana Ortiz' }],
          printedByline: [{ id: 'a', name: 'Guest Writer' }],
        })
      )?.byline,
    ).toBe('Ana Ortiz and Guest Writer')
  })

  it('are the printed names where the post links no biography', async () => {
    expect(
      (await getIssue({ printedByline: [{ name: 'Guest Writer' }] }))?.byline,
    ).toBe('Guest Writer')
  })

  it('are the template’s authors where the post has no byline', async () => {
    expect(
      (await getIssue({ populatedAuthors: [{ name: 'Dana Fox' }] }))?.byline,
    ).toBe('Dana Fox')
  })
})

describe('a body with a block the mail cannot lay out', () => {
  const payload = { config: { serverURL: 'https://example.org' } } as never
  const options = { blocks: {} } as never
  const body = {
    root: {
      children: [
        { children: [{ text: 'Before.', type: 'text' }], type: 'paragraph' },
        { fields: { blockType: 'poll' }, type: 'block' },
      ],
      type: 'root',
    },
  }

  it('links that part to the page where the piece has one', async () => {
    const taken = await renderSnapshot({
      contents: { en: { body, subject: 'Spring', webPath: '/posts/spring' } },
      options,
      payload,
    })
    expect('snapshot' in taken && taken.snapshot.en?.html).toMatch(
      /href="https:\/\/example.org\/en\/posts\/spring"[^>]*>This part is best seen on our site\./,
    )
  })

  it('is refused where the piece has no page', async () => {
    expect(
      await renderSnapshot({
        contents: { en: { body, subject: 'Spring' } },
        options,
        payload,
      }),
    ).toEqual({
      error: 'the body uses blocks the mail renderer cannot lay out: poll',
    })
  })
})
