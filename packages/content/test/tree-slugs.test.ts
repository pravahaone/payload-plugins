import { describe, expect, it } from 'vitest'

import { createHeadingAnchors } from '../src/lib/create-heading-anchors'
import { setSlugFromTitle } from '../src/tree/path'

const derive = (title: string) =>
  (
    setSlugFromTitle({
      collection: {} as never,
      context: {},
      data: { title },
      operation: 'create',
      req: {} as never,
    }) as { slug?: string }
  ).slug

describe('slugs and anchors from text in any script', () => {
  it('derives a slug from a title with no Latin letters', () => {
    expect(derive('প্রথম অধ্যায়')).toBe('প্রথম-অধ্যায়')
    expect(derive('অধ্যায়')).toBe('অধ্যায়')
    expect(derive('Opening Words')).toBe('opening-words')
  })

  it('gives every heading an anchor of its own', () => {
    const anchorOf = createHeadingAnchors()
    expect(anchorOf('প্রথম অধ্যায়')).toBe('heading-1')
    expect(anchorOf('Intro')).toBe('intro')
    expect(anchorOf('Intro')).toBe('intro-2')
    expect(anchorOf('Intro 2')).toBe('intro-2-2')
  })
})
