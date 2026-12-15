import { describe, expect, it } from 'vitest'

import type { Field, SanitizedConfig } from 'payload'

import { buildTranslationSchema } from '../src/derive'

const config = { blocks: [] } as unknown as SanitizedConfig

describe('buildTranslationSchema()', () => {
  it('takes every localized text leaf and nothing that is not localized', () => {
    const fields: Field[] = [
      { name: 'title', type: 'text', localized: true },
      { name: 'slug', type: 'text' },
      { name: 'summary', type: 'textarea', localized: true },
      { name: 'count', type: 'number', localized: true },
    ]
    expect(buildTranslationSchema(fields, config)).toEqual({
      summary: { kind: 'text' },
      title: { kind: 'text' },
    })
  })

  it('flattens rows, collapsibles and unnamed tabs; a named tab is a group', () => {
    const fields: Field[] = [
      {
        type: 'row',
        fields: [{ name: 'a', type: 'text', localized: true }],
      },
      {
        type: 'collapsible',
        label: 'More',
        fields: [{ name: 'b', type: 'text', localized: true }],
      },
      {
        type: 'tabs',
        tabs: [
          {
            label: 'Loose',
            fields: [{ name: 'c', type: 'text', localized: true }],
          },
          {
            name: 'meta',
            fields: [{ name: 'd', type: 'text', localized: true }],
          },
        ],
      },
    ]
    expect(buildTranslationSchema(fields, config)).toEqual({
      a: { kind: 'text' },
      b: { kind: 'text' },
      c: { kind: 'text' },
      meta: { kind: 'group', fields: { d: { kind: 'text' } } },
    })
  })

  it('translates a leaf by its own flag wherever it sits, and marks a container stored per locale', () => {
    const fields: Field[] = [
      {
        name: 'shared',
        type: 'array',
        fields: [
          { name: 'label', type: 'text', localized: true },
          { name: 'url', type: 'text' },
        ],
      },
      // Stored per locale; the leaf says it is text, the code stays a code.
      {
        name: 'own',
        type: 'array',
        localized: true,
        fields: [
          { name: 'word', type: 'text', localized: true },
          { name: 'code', type: 'text' },
        ],
      },
      {
        name: 'empty',
        type: 'group',
        fields: [{ name: 'flag', type: 'checkbox' }],
      },
    ]
    expect(buildTranslationSchema(fields, config)).toEqual({
      own: {
        kind: 'array',
        fields: { word: { kind: 'text' } },
        localized: true,
      },
      shared: { kind: 'array', fields: { label: { kind: 'text' } } },
    })
  })

  it('leaves out a localized field marked `custom: { translate: false }`', () => {
    const fields: Field[] = [
      {
        name: 'siteName',
        type: 'text',
        localized: true,
        custom: { translate: false },
      },
      { name: 'tagline', type: 'text', localized: true },
    ]
    expect(buildTranslationSchema(fields, config)).toEqual({
      tagline: { kind: 'text' },
    })
  })

  it('reads a blocks field by block, a block named by slug from the config', () => {
    const withBlocks = {
      blocks: [
        {
          slug: 'quote',
          fields: [{ name: 'text', type: 'textarea', localized: true }],
        },
      ],
    } as unknown as SanitizedConfig
    const fields: Field[] = [
      {
        name: 'layout',
        type: 'blocks',
        blocks: [
          'quote',
          {
            slug: 'hero',
            fields: [{ name: 'heading', type: 'text', localized: true }],
          },
          { slug: 'divider', fields: [] },
        ],
      },
    ]
    expect(buildTranslationSchema(fields, withBlocks)).toEqual({
      layout: {
        kind: 'blocks',
        blocks: {
          hero: { heading: { kind: 'text' } },
          quote: { text: { kind: 'text' } },
        },
      },
    })
  })
})
