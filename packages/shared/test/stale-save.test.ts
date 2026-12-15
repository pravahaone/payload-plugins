import { describe, expect, it, vi } from 'vitest'

import { assertNoStaleSave } from '../src/payload/stale-save'

const opened = '2026-03-02T10:00:00.000Z'

/** Runs the hook against an adapter whose locked update answers `held` and whose read answers `stored`. */
const run = async (
  args: Record<string, unknown>,
  { held = { id: 7 }, overrideAccess = false, stored = { id: 7 } } = {},
) => {
  const updateOne = vi.fn(async () => held)
  const findOne = vi.fn(async () => stored)
  const hook = assertNoStaleSave(
    () => 'This order changed since you opened it.',
  )
  const result = hook({
    args,
    collection: { slug: 'orders' },
    operation: 'update',
    overrideAccess,
    req: { payload: { db: { findOne, updateOne } } },
  } as never)
  return { findOne, result, updateOne }
}

describe('assertNoStaleSave', () => {
  it('lets a form save through while the stored row is as it was opened', async () => {
    const { result, updateOne } = await run({
      data: { updatedAt: opened },
      id: 7,
    })
    await expect(result).resolves.toBeUndefined()
    expect(updateOne).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { updatedAt: opened },
        options: { atomic: true },
      }),
    )
  })

  it('refuses with a 409 once the stored row has changed', async () => {
    const { result } = await run(
      { data: { updatedAt: opened }, id: 7 },
      { held: null as never },
    )
    await expect(result).rejects.toMatchObject({
      message: 'This order changed since you opened it.',
      status: 409,
    })
  })

  it('leaves a document that is gone to the update', async () => {
    const { result } = await run(
      { data: { updatedAt: opened }, id: 7 },
      { held: null as never, stored: null as never },
    )
    await expect(result).resolves.toBeUndefined()
  })

  it('checks nothing without updatedAt, without an id, or with access overridden', async () => {
    for (const [args, options] of [
      [{ data: {}, id: 7 }, {}],
      [{ data: { updatedAt: opened } }, {}],
      [{ data: { updatedAt: opened }, id: 7 }, { overrideAccess: true }],
    ] as const) {
      const { result, updateOne } = await run(args, options)
      await expect(result).resolves.toBeUndefined()
      expect(updateOne).not.toHaveBeenCalled()
    }
  })
})
