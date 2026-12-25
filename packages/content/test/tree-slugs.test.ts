import { describe, expect, it } from 'vitest'

import { createHeadingAnchors } from '../src/lib/create-heading-anchors'
import { setSlugFromTitle } from '../src/tree/path'

/** A save in the language, on a site whose default language is English. */
const save = (locale: string) =>
  ({
    locale,
    payload: { config: { localization: { defaultLocale: 'en' } } },
  }) as never

const derive = (title: string, locale = 'en', stored?: string) =>
  (
    setSlugFromTitle({
      collection: {} as never,
      context: {},
      data: { slug: stored, title },
      operation: stored ? 'update' : 'create',
      originalDoc: stored ? ({ id: 1, slug: stored } as never) : undefined,
      req: save(locale),
    }) as { slug?: string }
  ).slug

describe('slugs and anchors from text in any script', () => {
  it('derives a slug from a title with no Latin letters', () => {
    expect(derive('প্রথম অধ্যায়')).toBe('প্রথম-অধ্যায়')
    expect(derive('অধ্যায়')).toBe('অধ্যায়')
    expect(derive('Opening Words')).toBe('opening-words')
    expect(derive('Über uns')).toBe('über-uns')
    expect(derive('— !')).toBe('')
  })

  it('keeps accents in the default language only', () => {
    expect(derive('Über uns', 'bn')).toBe('ber-uns')
    expect(derive('প্রথম অধ্যায়', 'bn')).toBe('প্রথম-অধ্যায়')
    expect(derive('প্রথম Intro', 'bn')).toBe('-intro')
    expect(derive('— !', 'bn')).toBe('')
  })

  it('keeps a slug the document has, whichever language is saved', () => {
    expect(derive('Über uns', 'bn', 'über-uns')).toBe('über-uns')
    expect(derive('Über uns', 'en', 'ber-uns')).toBe('ber-uns')
  })

  it('gives every heading an anchor of its own', () => {
    const anchorOf = createHeadingAnchors()
    expect(anchorOf('প্রথম অধ্যায়')).toBe('প্রথম-অধ্যায়')
    expect(anchorOf('প্রথম অধ্যায়')).toBe('প্রথম-অধ্যায়-2')
    expect(anchorOf('Intro')).toBe('intro')
    expect(anchorOf('Intro')).toBe('intro-2')
    expect(anchorOf('Intro 2')).toBe('intro-2-2')
  })
})
