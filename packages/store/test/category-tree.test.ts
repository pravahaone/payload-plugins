import { describe, expect, it } from 'vitest'

import {
  buildCategoryTree,
  collectCategoryIds,
  findNodeBySlug,
} from '../src/lib/category-tree'
import type { Category } from '../src/types'

// The catalog's category filter matches a selected category and every
// descendant: a parent may carry no products of its own while its children
// do. `parent` arrives as a bare id or a populated object depending on the
// query's depth, and both shapes are exercised.

const category = (overrides: Partial<Category> & { id: string }): Category =>
  ({
    slug: `category-${overrides.id}`,
    title: `Category ${overrides.id}`,
    parent: null,
    ...overrides,
  }) as Category

describe('buildCategoryTree', () => {
  it('nests children under their parent, by bare relation id', () => {
    const books = category({ id: '1', slug: 'books', title: 'Books' })
    const fiction = category({
      id: '2',
      slug: 'fiction',
      title: 'Fiction',
      parent: '1',
    })

    const tree = buildCategoryTree([books, fiction])

    expect(tree).toHaveLength(1)
    expect(tree[0]!.id).toBe('1')
    expect(tree[0]!.children).toHaveLength(1)
    expect(tree[0]!.children[0]!.id).toBe('2')
  })

  it('nests children under their parent, by POPULATED relation object', () => {
    // A `depth > 0` query returns `parent` as the related document, not a
    // bare id - both shapes have to resolve to the same tree.
    const books = category({ id: '1', slug: 'books', title: 'Books' })
    const fiction = category({
      id: '2',
      slug: 'fiction',
      title: 'Fiction',
      parent: books,
    })

    const tree = buildCategoryTree([books, fiction])

    expect(tree[0]!.children[0]!.id).toBe('2')
  })

  it('treats a category whose parent is missing from the list as a root', () => {
    // Can happen legitimately: an unpublished/filtered-out parent, or a
    // `parent` id left dangling by a since-deleted category. Either way this
    // must not throw, and the orphan should still render rather than vanish.
    const orphan = category({ id: '5', slug: 'orphan', parent: '999' })

    const tree = buildCategoryTree([orphan])

    expect(tree).toEqual([{ ...orphan, children: [] }])
  })

  it('supports more than two levels of nesting', () => {
    const books = category({ id: '1', slug: 'books' })
    const fiction = category({ id: '2', slug: 'fiction', parent: '1' })
    const mystery = category({ id: '3', slug: 'mystery', parent: '2' })

    const tree = buildCategoryTree([books, fiction, mystery])

    expect(tree[0]!.children[0]!.children[0]!.id).toBe('3')
  })
})

describe('findNodeBySlug', () => {
  const tree = buildCategoryTree([
    category({ id: '1', slug: 'books' }),
    category({ id: '2', slug: 'fiction', parent: '1' }),
    category({ id: '3', slug: 'mystery', parent: '2' }),
    category({ id: '4', slug: 'apparel' }),
  ])

  it('finds a root node', () => {
    expect(findNodeBySlug(tree, 'apparel')?.id).toBe('4')
  })

  it('finds a deeply nested node', () => {
    expect(findNodeBySlug(tree, 'mystery')?.id).toBe('3')
  })

  it('returns null for a slug that does not exist', () => {
    expect(findNodeBySlug(tree, 'no-such-category')).toBeNull()
  })
})

describe('collectCategoryIds', () => {
  it('returns just its own id for a leaf with no children', () => {
    const tree = buildCategoryTree([category({ id: '4', slug: 'apparel' })])

    expect(collectCategoryIds(tree[0]!)).toEqual(['4'])
  })

  it('returns its own id plus every descendant, across multiple levels', () => {
    // The exact scenario the whole filter exists for: "Books" carries no
    // products itself, only its children do.
    const tree = buildCategoryTree([
      category({ id: '1', slug: 'books' }),
      category({ id: '2', slug: 'fiction', parent: '1' }),
      category({ id: '3', slug: 'fiction', parent: '1' }),
      category({ id: '4', slug: 'mystery', parent: '2' }),
    ])

    expect(collectCategoryIds(tree[0]!).sort()).toEqual(['1', '2', '3', '4'])
  })
})
