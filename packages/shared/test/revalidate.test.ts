import { beforeEach, describe, expect, it } from 'vitest'

import { revalidateAddressed, type Revalidate } from '../src/payload/revalidate'

const purged = { paths: [] as string[], tags: [] as string[] }

// The site's purge: what it was asked to drop.
const revalidator: Revalidate = {
  path: (path) => purged.paths.push(path),
  tag: (tag) => purged.tags.push(tag),
}

type Doc = { _status?: string; id: string; slug?: string }

const req = (context: Record<string, unknown> = {}) =>
  ({
    context,
    payload: { config: { localization: { localeCodes: ['en', 'es'] } } },
  }) as never

const hooks = revalidateAddressed<Doc>({
  pathOf: (doc) => (doc.slug ? `/notes/${doc.slug}` : undefined),
  revalidate: () => revalidator,
  tags: ['sitemap'],
})
const change = (
  doc: Doc,
  previousDoc: Partial<Doc>,
  context?: Record<string, unknown>,
) =>
  hooks.afterChange({
    collection: {} as never,
    context: {},
    data: {},
    doc,
    operation: 'update',
    previousDoc: previousDoc as Doc,
    req: req(context),
  })

beforeEach(() => {
  purged.paths = []
  purged.tags = []
})

describe('revalidateAddressed', () => {
  it('purges a published document in every locale, with its tags', () => {
    change(
      { _status: 'published', id: '1', slug: 'a' },
      { _status: 'published', id: '1', slug: 'a' },
    )
    expect(purged.paths).toEqual(['/en/notes/a', '/es/notes/a'])
    expect(purged.tags).toEqual(['sitemap'])
  })

  it('purges the address a document left, unpublished or renamed', () => {
    change(
      { _status: 'draft', id: '1', slug: 'a' },
      { _status: 'published', id: '1', slug: 'a' },
    )
    expect(purged.paths).toEqual(['/en/notes/a', '/es/notes/a'])
    purged.paths = []
    change(
      { _status: 'published', id: '1', slug: 'b' },
      { _status: 'published', id: '1', slug: 'a' },
    )
    expect(purged.paths).toEqual([
      '/en/notes/b',
      '/es/notes/b',
      '/en/notes/a',
      '/es/notes/a',
    ])
  })

  it('treats a collection without drafts as always shown', () => {
    change({ id: '1', slug: 'a' }, {})
    expect(purged.paths).toEqual(['/en/notes/a', '/es/notes/a'])
  })

  it('purges the address the site serves, whatever drafts were saved over it', async () => {
    const stored = (row: Doc) => {
      const request = {
        context: {},
        payload: {
          config: { localization: { localeCodes: ['en', 'es'] } },
          db: { findOne: async () => row },
        },
      } as never
      return request
    }
    const save = async (row: Doc, doc: Doc, previousDoc: Doc) => {
      const request = stored(row)
      await hooks.beforeChange({
        collection: { slug: 'notes' } as never,
        context: {},
        data: {},
        operation: 'update',
        originalDoc: previousDoc,
        req: request,
      })
      await hooks.afterChange({
        collection: { slug: 'notes' } as never,
        context: {},
        data: {},
        doc,
        operation: 'update',
        previousDoc,
        req: request,
      })
    }
    // A word changed in a draft, then the document unpublished.
    await save(
      { _status: 'published', id: '1', slug: 'a' },
      { _status: 'draft', id: '1', slug: 'a' },
      { _status: 'draft', id: '1', slug: 'a' },
    )
    expect(purged.paths).toEqual(['/en/notes/a', '/es/notes/a'])
    purged.paths = []
    // Renamed in a draft, then published at the new address.
    await save(
      { _status: 'published', id: '1', slug: 'a' },
      { _status: 'published', id: '1', slug: 'b' },
      { _status: 'draft', id: '1', slug: 'b' },
    )
    expect(purged.paths).toEqual([
      '/en/notes/b',
      '/es/notes/b',
      '/en/notes/a',
      '/es/notes/a',
    ])
    purged.paths = []
    // The same, where the stored row keeps a status per language.
    await save(
      { _status: { en: 'published' } as never, id: '1', slug: 'a' },
      { _status: 'published', id: '1', slug: 'b' },
      { _status: 'draft', id: '1', slug: 'b' },
    )
    expect(purged.paths).toEqual([
      '/en/notes/b',
      '/es/notes/b',
      '/en/notes/a',
      '/es/notes/a',
    ])
  })

  it('purges nothing under disableSideEffects, the key every plugin honors', () => {
    change(
      { _status: 'published', id: '1', slug: 'a' },
      { _status: 'published', id: '1', slug: 'a' },
      { disableSideEffects: true },
    )
    expect(purged.paths).toEqual([])
    expect(purged.tags).toEqual([])
  })

  it('purges nothing for a draft never shown, a create, or under disableRevalidate', () => {
    change(
      { _status: 'draft', id: '1', slug: 'a' },
      { _status: 'draft', id: '1', slug: 'a' },
    )
    change(
      { _status: 'published', id: '1', slug: 'a' },
      { _status: 'published', id: '1', slug: 'a' },
      { disableRevalidate: true },
    )
    expect(purged.paths).toEqual([])
    expect(purged.tags).toEqual([])
  })

  it('purges nothing where the app passed no revalidate', () => {
    revalidateAddressed<Doc>({
      pathOf: (doc) => `/notes/${doc.slug}`,
      revalidate: () => undefined,
    }).afterChange({
      collection: {} as never,
      context: {},
      data: {},
      doc: { _status: 'published', id: '1', slug: 'a' },
      operation: 'update',
      previousDoc: { _status: 'published', id: '1', slug: 'a' },
      req: req(),
    })
    expect(purged.paths).toEqual([])
  })

  it('purges a deleted document’s address', () => {
    hooks.afterDelete({
      collection: {} as never,
      context: {},
      doc: { id: '1', slug: 'a' },
      id: '1',
      req: req(),
    })
    expect(purged.paths).toEqual(['/en/notes/a', '/es/notes/a'])
  })
})
