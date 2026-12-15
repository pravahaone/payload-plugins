import { describe, expect, it, vi } from 'vitest'

import {
  lockRelatedRows,
  mirrorRelationshipInverse,
} from '../src/users/hooks/mirror-relationship-inverse'

const SIBLING = { relatedUser: 'b', type: 'sibling' }

/** The hook on a save of `a`, whose stored edges are `previous`, against a store where `b` mirrors them. */
const save = async (
  previous: unknown[],
  doc: Record<string, unknown>,
  data: Record<string, unknown>,
) => {
  const create = vi.fn().mockResolvedValue({})
  const update = vi.fn().mockResolvedValue({})
  const findByID = vi.fn().mockResolvedValue({
    id: 'b',
    relationships: [{ relatedUser: 'a', type: 'sibling' }],
  })
  await mirrorRelationshipInverse({
    context: {},
    data,
    doc: { id: 'a', ...doc },
    operation: 'update',
    previousDoc: { id: 'a', relationships: previous },
    req: { payload: { create, findByID, update } },
  } as never)
  return Object.assign(update, { journal: create })
}

describe('mirrorRelationshipInverse', () => {
  it('leaves the other side alone on a save by someone who may not read the edges, and wrote none', async () => {
    expect(
      await save([SIBLING], {}, { timezone: 'UTC' }),
    ).not.toHaveBeenCalled()
  })

  it('mirrors what was written where the saver may write the edges but not read them', async () => {
    const update = await save([SIBLING], {}, { relationships: [] })
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { relationships: [] }, id: 'b' }),
    )
  })

  it('removes the mirror when an edge readable on the saved document is gone', async () => {
    const update = await save([SIBLING], { relationships: [] }, {})
    expect(update).toHaveBeenCalledTimes(1)
  })

  it('journals a removed edge on both people, and only the other on an erasure', async () => {
    const entries = (update: { journal: ReturnType<typeof vi.fn> }) =>
      update.journal.mock.calls.map(
        ([args]) => (args as { data: { detail: string; user: string } }).data,
      )
    expect(entries(await save([SIBLING], { relationships: [] }, {}))).toEqual([
      expect.objectContaining({
        detail: 'Relationship removed: sibling b.',
        user: 'a',
      }),
      expect.objectContaining({
        detail: 'Relationship removed: sibling a.',
        user: 'b',
      }),
    ])
    expect(
      entries(
        await save([SIBLING], {}, { erasedAt: 'now', relationships: [] }),
      ),
    ).toEqual([expect.objectContaining({ user: 'b' })])
  })
})

describe('lockRelatedRows', () => {
  /** The ids whose rows a save of `c` takes, in order. */
  const taken = async (
    previous: unknown[],
    relationships: unknown[] | undefined,
    context: Record<string, unknown> = {},
  ) => {
    const updateOne = vi.fn().mockResolvedValue({})
    await lockRelatedRows({
      context,
      data: { relationships },
      operation: 'update',
      originalDoc: { id: 'c', relationships: previous },
      req: { payload: { db: { updateOne } }, transactionID: 'txn-1' },
    } as never)
    return updateOne.mock.calls.map(
      ([args]) =>
        (args as { where: { id: { equals: string } } }).where.id.equals,
    )
  }

  it('takes the account and the people whose edges change, in the order of their ids, before the save writes', async () => {
    expect(
      await taken(
        [{ relatedUser: 'd', type: 'sibling' }],
        [{ relatedUser: 'b', type: 'sibling' }],
      ),
    ).toEqual(['b', 'c', 'd'])
  })

  it('takes nothing where no edge changes, or for the mirror write itself', async () => {
    expect(await taken([SIBLING], [SIBLING])).toEqual([])
    expect(await taken([], undefined)).toEqual([])
    expect(
      await taken([], [SIBLING], { skipRelationshipInverseHook: true }),
    ).toEqual([])
  })
})
