import { describe, expect, it } from 'vitest'

import { PUBLICATION_KINDS } from '../src/collections/kinds'
import { resolvePublicationOptions } from '../src/options'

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
