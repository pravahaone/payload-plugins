import type { PayloadRequest } from 'payload'

import {
  getTransactionKv,
  lockRow,
  withTransaction,
} from '@pravahaone/shared/payload'

/**
 * Takes an account's turn at something it may do once every `everyMs`, the time
 * of the last kept in `payload.kv` under `key`. The store has no
 * compare-and-set, so the read and the write happen under a lock on the
 * account's row, on the transaction's own connection (`getTransactionKv`):
 * requests made at once take their turns one after another, and only the first
 * gets one. Returns how long is left to wait, or 0 once the turn is taken.
 * `check` runs once the wait is over and before the turn is kept; a throw there
 * refuses the request without spending its turn.
 */
export const takeTurn = (
  req: PayloadRequest,
  {
    account,
    check,
    everyMs,
    key,
  }: {
    account: number | string
    check?: () => void
    everyMs: number
    key: string
  },
): Promise<number> =>
  withTransaction(req, async () => {
    await lockRow(req, { collection: 'users', id: account })
    const store = getTransactionKv(req)
    const now = Date.now()
    const last = await store.get<{ at: number }>(key)
    const left = last ? everyMs - (now - last.at) : 0
    if (left > 0) return left
    check?.()
    await store.set(key, { at: now })
    return 0
  })
