import { getId } from '@pravahaone/shared'

import type { PublicationEntry } from '../types'

/** An entry with its children, in reading order. */
export type EntryNode = { children: EntryNode[]; entry: PublicationEntry }

/**
 * Builds the contents tree of a publication from its entries, read in the
 * collection's order (`_order`): siblings keep that order, nested through
 * `parent`. An entry whose parent is not among the given entries (a draft
 * parent of a published child) is placed at the root, so the reader still
 * reaches it.
 */
export const buildEntryTree = (
  entries: readonly PublicationEntry[],
): EntryNode[] => {
  const nodes = new Map<string, EntryNode>()
  for (const entry of entries)
    nodes.set(String(entry.id), { children: [], entry })
  const roots: EntryNode[] = []
  for (const node of nodes.values()) {
    const parentId = getId(node.entry.parent)
    const parent =
      parentId === undefined ? undefined : nodes.get(String(parentId))
    if (parent && parent !== node) parent.children.push(node)
    else roots.push(node)
  }
  return roots
}

/** Returns the entries in reading order, each with its depth from 0. */
export const flattenTree = (
  nodes: readonly EntryNode[],
  depth = 0,
): { depth: number; entry: PublicationEntry }[] =>
  nodes.flatMap((node) => [
    { depth, entry: node.entry },
    ...flattenTree(node.children, depth + 1),
  ])

/**
 * Returns each entry's number from its place in the tree, by id: `1`, `2`
 * at the root, `1.1`, `1.2` beneath the first.
 */
export const getEntryNumbers = (
  nodes: readonly EntryNode[],
  prefix = '',
): Map<string, string> =>
  new Map(
    nodes.flatMap((node, index) => {
      const number = `${prefix}${index + 1}`
      return [
        [String(node.entry.id), number] as const,
        ...getEntryNumbers(node.children, `${number}.`),
      ]
    }),
  )

/** Returns the nodes directly beneath the entry at `path`, or none. */
export const getChildEntries = (
  nodes: readonly EntryNode[],
  path: string,
): EntryNode[] => {
  for (const node of nodes) {
    if (node.entry.path === path) return node.children
    const found = getChildEntries(node.children, path)
    if (found.length > 0) return found
  }
  return []
}
