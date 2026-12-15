import { describe, expect, it, vi } from 'vitest'

import type { PayloadRequest } from 'payload'

import { getRefusal } from '@pravahaone/shared'

import {
  assertNoRecurringDonationOnClose,
  assertNoRecurringDonationOnDelete,
} from '../src/collections/create-recurring-donations-collection'

const NOW = '2026-01-05T12:00:00.000Z'

type Account = { deletedAt?: null | string; id: number; name?: string }

/** A save of account 7 as `originalDoc` has it, over `running` recurring donations still running. */
const save = (
  data: Partial<Account>,
  originalDoc: Account | undefined,
  running = 1,
) => {
  const count = vi.fn(async (_: { where: unknown }) => ({ totalDocs: running }))
  const saving = (async () =>
    assertNoRecurringDonationOnClose({
      collection: {} as never,
      context: {},
      data,
      operation: originalDoc ? 'update' : 'create',
      originalDoc,
      req: { payload: { count } } as unknown as PayloadRequest,
    }))()
  return { count, saving }
}

describe('closing an account that makes a recurring donation', () => {
  it('is refused while one is still running, by a key the page words', async () => {
    const { count, saving } = save({ deletedAt: NOW }, { id: 7 })
    const refused = await saving.catch((error: unknown) => error)
    expect(refused).toMatchObject({ status: 409 })
    expect(getRefusal({ errors: [refused] })).toEqual({
      key: 'donation.refusals.closeWithRecurring',
    })
    expect(count.mock.calls[0]?.[0].where).toEqual({
      and: [
        { donor: { equals: 7 } },
        { status: { not_in: ['canceled', 'incomplete_expired'] } },
        { canceledAt: { exists: false } },
      ],
    })
  })

  it('goes through once none is running', async () => {
    const { count, saving } = save({ deletedAt: NOW }, { id: 7 }, 0)
    await expect(saving).resolves.toBeUndefined()
    expect(count).toHaveBeenCalledOnce()
  })

  it('is not asked of a restore, a save of a closed account, any other save, or a new account', async () => {
    for (const [data, originalDoc] of [
      [{ deletedAt: null }, { deletedAt: NOW, id: 7 }],
      [
        { deletedAt: NOW, name: 'Erased user' },
        { deletedAt: NOW, id: 7 },
      ],
      [{ name: 'Pat' }, { id: 7 }],
      [{ deletedAt: NOW }, undefined],
    ] as const) {
      const { count, saving } = save(data, originalDoc)
      await expect(saving).resolves.toBeUndefined()
      expect(count).not.toHaveBeenCalled()
    }
  })
})

describe('deleting an account outright that makes a recurring donation', () => {
  const remove = (running: number) => {
    const count = vi.fn(async (_: { where: unknown }) => ({
      totalDocs: running,
    }))
    const deleting = (async () =>
      assertNoRecurringDonationOnDelete({
        collection: {} as never,
        context: {},
        id: 7,
        req: { payload: { count } } as unknown as PayloadRequest,
      }))()
    return { count, deleting }
  }

  it('is refused while one is still running, as closing is', async () => {
    const { count, deleting } = remove(1)
    const refused = await deleting.catch((error: unknown) => error)
    expect(refused).toMatchObject({ status: 409 })
    expect(getRefusal({ errors: [refused] })).toEqual({
      key: 'donation.refusals.closeWithRecurring',
    })
    expect(count.mock.calls[0]?.[0].where).toMatchObject({
      and: expect.arrayContaining([{ donor: { equals: 7 } }]),
    })
  })

  it('goes through once none is running', async () => {
    await expect(remove(0).deleting).resolves.toBeUndefined()
  })
})
