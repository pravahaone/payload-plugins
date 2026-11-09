import { idOf } from '@pravahaone/shared'

import type { Category } from '../types'

/*
 * The category tree behind the catalog's filter, as pure functions so
 * the one rule the filter has to get right is unit-tested without React:
 * a selected category matches itself and every descendant, since a
 * parent ("Books") may carry no products of its own while its children
 * do. `Category` is the content module's native-hierarchy collection:
 * flat rows with a `parent` relationship, populated or a bare id
 * depending on the query's depth. Ids are compared as strings, since a
 * site chooses its id type.
 */

export type CategoryNode = Category & { children: CategoryNode[] }

/** Builds a parent → children tree from the flat `parent` relationship. */
export const buildCategoryTree = (categories: Category[]): CategoryNode[] => {
  const byId = new Map<string, CategoryNode>()
  for (const category of categories) {
    byId.set(String(category.id), { ...category, children: [] })
  }

  const roots: CategoryNode[] = []
  for (const category of categories) {
    const node = byId.get(String(category.id))
    if (!node) continue

    const parentId = idOf(category.parent)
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

/** Depth-first lookup of the node whose `slug` matches, or `null`. */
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

/** A node's own id and every descendant's: what a category filter matches against. */
export const collectCategoryIds = (node: CategoryNode): string[] => [
  String(node.id),
  ...node.children.flatMap(collectCategoryIds),
]
