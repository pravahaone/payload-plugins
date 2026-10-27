import { describe, expect, it } from 'vitest'

import { entryTree, flattenTree } from '../src/lib/tree'
import type { PublicationEntry } from '../src/types'

const entry = (id: string, title: string, parent?: string) =>
  ({
    id,
    parent: parent ?? null,
    path: id,
    title,
  }) as unknown as PublicationEntry

describe('entryTree', () => {
  it('nests by parent and keeps siblings in the order they are read in', () => {
    const tree = entryTree([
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
    const tree = entryTree([entry('orphan', 'Orphan', 'missing')])
    expect(tree).toHaveLength(1)
  })
})
