import { describe, expect, it } from 'vitest'

import { fieldAffectsData } from 'payload/shared'

import { bylineFields } from '../src/fields/byline'
import {
  bylineMode,
  bylineNames,
  formatByline,
  type BylineMode,
} from '../src/lib/format-byline'

describe('bylineNames', () => {
  it('lists the linked biographies, then the printed names', () => {
    expect(
      bylineNames({
        byline: [{ name: 'Ana Ortiz' }, 7, { name: null }],
        printedByline: [{ name: 'Guest Writer' }],
      }),
    ).toEqual(['Ana Ortiz', 'Guest Writer'])
  })

  it('reads a document that keeps printed names only', () => {
    expect(bylineNames({ printedByline: [{ name: 'Guest Writer' }] })).toEqual([
      'Guest Writer',
    ])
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
  const fieldsOf = (mode: BylineMode) =>
    bylineFields({
      descriptions: { byline: text, printedByline: text },
      labels: { name: text, printedByline: text },
      mode,
      relationTo: 'biographies' as never,
    }).map((field) => (fieldAffectsData(field) ? field.name : undefined))

  it('offers the biographies, the printed names, or both', () => {
    expect(fieldsOf('linked')).toEqual(['byline'])
    expect(fieldsOf('printed')).toEqual(['printedByline'])
    expect(fieldsOf('mixed')).toEqual(['byline', 'printedByline'])
  })

  it('defaults to linked and refuses a mode it does not know', () => {
    expect(bylineMode(undefined)).toBe('linked')
    expect(() => bylineMode('both' as never)).toThrow(/not one of/)
  })
})
