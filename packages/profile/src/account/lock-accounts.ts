import type { PayloadRequest } from 'payload'

import { lockRow } from '@pravahaone/shared/payload'

/**
 * Locks the `users` rows of these accounts for the request's transaction,
 * one by one in the order of their ids. Payload writes an array field whole,
 * so whoever changes an account's lists takes its row first and reads them
 * again: a second request waits, then reads what the first committed,
 * instead of writing back what it read before and losing the first one's
 * change. Taking two accounts in one fixed order keeps two requests that
 * each need both from holding one each and waiting on the other. Needs an
 * open transaction, as `lockRow` does.
 */
export const lockAccounts = async (
  req: PayloadRequest,
  ids: readonly (number | string)[],
): Promise<void> => {
  const byKey = new Map(ids.map((id) => [String(id), id]))
  for (const key of [...byKey.keys()].sort()) {
    await lockRow(req, { collection: 'users', id: byKey.get(key)! })
  }
}
