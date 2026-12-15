import { describe, expect, it } from 'vitest'

import {
  getChildEntries,
  getEntryNumbers,
  buildEntryTree,
  flattenTree,
} from '../src/lib/tree'
import type { PublicationEntry } from '../src/types'

const entry = (id: string, title: string, parent?: string) =>
  ({
    id,
    parent: parent ?? null,
    path: id,
    title,
  }) as unknown as PublicationEntry

describe('buildEntryTree', () => {
  it('nests by parent and keeps siblings in the order they are read in', () => {
    const tree = buildEntryTree([
      entry('b', 'B'),
      entry('a', 'A'),
      entry('a2', 'Second', 'a'),
      entry('a1', 'First', 'a'),
      entry('c', 'C'),
    ])
    expect(
      flattenTree(tree).map((item) => `${item.depth}:${item.entry.id}`),
    ).toEqual(['0:b', '0:a', '1:a2', '1:a1', '0:c'])
  })

  it('places an entry whose parent is absent at the root', () => {
    const tree = buildEntryTree([entry('orphan', 'Orphan', 'missing')])
    expect(tree).toHaveLength(1)
  })
})

describe('getEntryNumbers', () => {
  it('numbers each entry from its place in the tree', () => {
    const tree = buildEntryTree([
      entry('a', 'A'),
      entry('a1', 'First', 'a'),
      entry('a2', 'Second', 'a'),
      entry('a2x', 'Deeper', 'a2'),
      entry('b', 'B'),
    ])
    expect(Object.fromEntries(getEntryNumbers(tree))).toEqual({
      a: '1',
      a1: '1.1',
      a2: '1.2',
      a2x: '1.2.1',
      b: '2',
    })
  })
})

describe('getChildEntries', () => {
  it('gives the entries beneath an entry, at any depth, and none for a leaf or a stranger', () => {
    const tree = buildEntryTree([
      entry('a', 'A'),
      entry('a1', 'First', 'a'),
      entry('a1x', 'Deeper', 'a1'),
      entry('b', 'B'),
    ])
    expect(getChildEntries(tree, 'a').map(({ entry }) => entry.id)).toEqual([
      'a1',
    ])
    expect(getChildEntries(tree, 'a1').map(({ entry }) => entry.id)).toEqual([
      'a1x',
    ])
    expect(getChildEntries(tree, 'b')).toEqual([])
    expect(getChildEntries(tree, 'missing')).toEqual([])
  })
})
