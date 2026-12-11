import { describe, expect, it, vi } from 'vitest'

import { mirrorRelationshipInverse } from '../src/users/hooks/mirror-relationship-inverse'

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
