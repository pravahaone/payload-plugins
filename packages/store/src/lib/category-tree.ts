import { getId } from '@pravahaone/shared'

import type { Category } from '../types'

/** A category with its child categories, for the catalog's filter. */
export type CategoryNode = Category & { children: CategoryNode[] }

/**
 * Builds the category tree from each category's `parent`, populated or a bare
 * id. Ids are compared as strings, since an app chooses its id type.
 */
export const buildCategoryTree = (categories: Category[]): CategoryNode[] => {
  const byId = new Map<string, CategoryNode>()
  for (const category of categories) {
    byId.set(String(category.id), { ...category, children: [] })
  }

  const roots: CategoryNode[] = []
  for (const category of categories) {
    const node = byId.get(String(category.id))
    if (!node) continue

    const parentId = getId(category.parent)
    const parentNode =
      parentId === undefined ? undefined : byId.get(String(parentId))

    if (parentNode) {
      parentNode.children.push(node)
    } else {
      roots.push(node)
    }
  }
  return roots
}

/** Returns the node whose `slug` matches, searching depth-first, or `null`. */
export const findNodeBySlug = (
  nodes: CategoryNode[],
  slug: string,
): CategoryNode | null => {
  for (const node of nodes) {
    if (node.slug === slug) return node
    const found = findNodeBySlug(node.children, slug)
    if (found) return found
  }
  return null
}

/**
 * Returns a node's own id and every descendant's, which a category filter
 * matches: a parent ("Books") may have no products while its children do.
 */
export const collectCategoryIds = (node: CategoryNode): string[] => [
  String(node.id),
  ...node.children.flatMap(collectCategoryIds),
]
