import { describe, expect, it } from 'vitest'

import { fieldAffectsData } from 'payload/shared'

import { bylineFields } from '../src/fields/byline'
import {
  resolveBylineMode,
  getBylineLinks,
  getBylineNames,
  formatByline,
  type BylineMode,
} from '../src/lib/format-byline'

describe('getBylineNames', () => {
  it('lists the linked biographies, then the printed names', () => {
    expect(
      getBylineNames({
        byline: [{ name: 'Ana Ortiz' }, 7, { name: null }],
        printedByline: [{ name: 'Guest Writer' }],
      }),
    ).toEqual(['Ana Ortiz', 'Guest Writer'])
  })

  it('reads a document that keeps printed names only', () => {
    expect(
      getBylineNames({ printedByline: [{ name: 'Guest Writer' }] }),
    ).toEqual(['Guest Writer'])
  })
})

describe('getBylineLinks', () => {
  it('links a biography to its page where it has one, and a printed name to nothing', () => {
    const ana = { name: 'Ana Ortiz', slug: 'ana-ortiz' }
    expect(
      getBylineLinks(
        {
          byline: [ana, 7, { name: null }],
          printedByline: [{ name: 'Guest Writer' }],
        },
        (biography) => `/en/people/${(biography as typeof ana).slug}`,
      ),
    ).toEqual([
      { href: '/en/people/ana-ortiz', name: 'Ana Ortiz' },
      { name: 'Guest Writer' },
    ])
    // A site without biography pages: the names alone.
    expect(getBylineLinks({ byline: [ana] })).toEqual([{ name: 'Ana Ortiz' }])
  })
})

describe('formatByline', () => {
  it('joins the names in the page’s language', () => {
    const doc = {
      byline: [{ name: 'Ana Ortiz' }],
      printedByline: [{ name: 'Ben Lee' }, { name: 'Cara Diaz' }],
    }
    expect(formatByline(doc, 'en')).toBe('Ana Ortiz, Ben Lee, and Cara Diaz')
    expect(formatByline(doc, 'es')).toBe('Ana Ortiz, Ben Lee y Cara Diaz')
  })

  it('is empty where nobody is named', () => {
    expect(formatByline({ byline: [3] }, 'en')).toBe('')
    expect(formatByline(undefined, 'en')).toBe('')
  })
})

describe('bylineFields', () => {
  const text = () => ''
  const buildBylineFields = (mode: BylineMode) =>
    bylineFields({
      descriptions: { byline: text, printedByline: text },
      labels: { name: text, printedByline: text },
      mode,
      relationTo: 'biographies' as never,
    }).map((field) => (fieldAffectsData(field) ? field.name : undefined))

  it('offers the biographies, the printed names, or both', () => {
    expect(buildBylineFields('linked')).toEqual(['byline'])
    expect(buildBylineFields('printed')).toEqual(['printedByline'])
    expect(buildBylineFields('mixed')).toEqual(['byline', 'printedByline'])
  })

  it('defaults to linked and refuses a mode it does not know', () => {
    expect(resolveBylineMode(undefined)).toBe('linked')
    expect(() => resolveBylineMode('both' as never)).toThrow(/not one of/)
  })
})
