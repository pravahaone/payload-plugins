import { describe, expect, it, vi } from 'vitest'

import { lockRow, warnWithoutTransactions } from '../src/payload/lock-row'

/** A request whose transaction id resolves to `transactionID`, and the adapter's update it would lock with. */
const requestWith = (transactionID: null | string) => {
  const updateOne = vi.fn(async () => ({ id: 'row' }))
  const req = {
    payload: { db: { updateOne } },
    transactionID: Promise.resolve(transactionID),
  } as never
  return { req, updateOne }
}

describe('lockRow', () => {
  it('refuses with a 500 and writes nothing when no transaction is open', async () => {
    const { req, updateOne } = requestWith(null)
    await expect(
      lockRow(req, { collection: 'users', id: 'row' }),
    ).rejects.toMatchObject({ status: 500 })
    expect(updateOne).not.toHaveBeenCalled()
  })

  it('takes the row inside the request’s transaction', async () => {
    const { req, updateOne } = requestWith('tx-1')
    await lockRow(req, { collection: 'users', id: 'row' })
    expect(updateOne).toHaveBeenCalledOnce()
  })
})

describe('warnWithoutTransactions', () => {
  it('says which adapters open a transaction, where the database opens none', async () => {
    const warn = vi.fn()
    await warnWithoutTransactions(
      {
        db: { beginTransaction: async () => null },
        logger: { warn },
      } as unknown as Parameters<typeof warnWithoutTransactions>[0],
      'store',
    )
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      'store: the database adapter opens no transaction, so every write that locks a row refuses with a 500. PostgreSQL opens one. SQLite and Turso open one only with transactionOptions, MongoDB only as a replica set, and Cloudflare D1 cannot.',
    )
  })
})
