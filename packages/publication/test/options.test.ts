import { describe, expect, it } from 'vitest'

import type { Config } from 'payload'

import { PUBLICATION_KINDS } from '../src/collections/kinds'
import {
  resolvePublicationOptions,
  type PublicationOptions,
} from '../src/options'
import { publicationPlugin } from '../src/plugin'

const access = {
  managePublicationFiles: () => false,
  managePublications: () => false,
  readRestrictedPublications: () => false,
  deletePublicationFiles: () => false,
}

describe('the kinds a publication may be', () => {
  it('are the plugin’s one where the app names none', () => {
    const { epub, kinds } = resolvePublicationOptions({ access })
    expect(kinds).toBe(PUBLICATION_KINDS)
    expect(kinds.map(({ value }) => value)).toEqual(['periodical'])
    expect(epub).toEqual({ periodical: {} })
  })

  it('are the app’s where it names its own, and what `epub` is keyed by', () => {
    const { epub, kinds } = resolvePublicationOptions({
      access,
      epub: { journal: { locales: ['en'] }, magazine: false },
      kinds: [
        { label: 'Magazine', value: 'magazine' },
        { label: 'Journal', value: 'journal' },
        { label: 'Book', value: 'book' },
      ],
    })
    expect(kinds.map(({ value }) => value)).toEqual([
      'magazine',
      'journal',
      'book',
    ])
    expect(epub).toEqual({
      book: {},
      journal: { locales: ['en'] },
      magazine: false,
    })
  })

  it('refuse an empty list, and an `epub` key that names none of them', () => {
    expect(() => resolvePublicationOptions({ access, kinds: [] })).toThrow(
      /`kinds` is empty/,
    )
    expect(() =>
      resolvePublicationOptions({ access, epub: { book: false } }),
    ).toThrow(/`epub` names "book"/)
  })
})

describe('the byline', () => {
  /** The plugin run on a site with media and users, and no biographies. */
  const withoutBiographies = (byline: PublicationOptions['byline']) =>
    publicationPlugin({ access, byline })({
      collections: [
        { slug: 'media', fields: [] },
        { slug: 'users', fields: [] },
      ],
    } as unknown as Config)

  /** Every field name a collection has, through its tabs and rows. */
  const getNames = (fields: readonly unknown[]): string[] =>
    fields.flatMap((field) => {
      const {
        fields: inner,
        name,
        tabs,
      } = field as {
        fields?: unknown[]
        name?: string
        tabs?: { fields: unknown[] }[]
      }
      return [
        ...(name ? [name] : []),
        ...(tabs ? tabs.flatMap((tab) => getNames(tab.fields)) : []),
        ...(inner && !name ? getNames(inner) : []),
      ]
    })

  it('links biographies on both collections where the app says nothing', () => {
    expect(resolvePublicationOptions({ access }).byline).toEqual({
      entries: 'linked',
      publications: 'linked',
    })
    expect(() =>
      resolvePublicationOptions({
        access,
        byline: { entries: 'both' as never },
      }),
    ).toThrow(/"both" is not one of/)
  })

  it('asks for no biographies where every byline is printed', async () => {
    const config = await withoutBiographies({
      entries: 'printed',
      publications: 'printed',
    })
    for (const slug of ['publications', 'publication-entries']) {
      const names = getNames(
        config.collections!.find((each) => each.slug === slug)!.fields,
      )
      expect(names, slug).toContain('printedByline')
      expect(names, slug).not.toContain('byline')
    }
  })

  it('still asks for them where one collection links', async () => {
    await expect(
      withoutBiographies({ entries: 'mixed', publications: 'printed' }),
    ).rejects.toThrow(/no "biographies" collection for slugMap.biographies/)
  })
})
