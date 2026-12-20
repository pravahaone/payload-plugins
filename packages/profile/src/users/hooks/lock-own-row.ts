import {
  APIError,
  type CollectionBeforeOperationHook,
  type PayloadRequest,
} from 'payload'

import { lockAccounts } from '../../account/lock-accounts'
import type { User } from '../../types'
import { getChangedRelatedUsers } from './sync-inverse-relationships'

type Asked = {
  args: Parameters<CollectionBeforeOperationHook>[0]['args'] & {
    data?: { relationships?: User['relationships'] }
    id?: null | number | string
  }
  operation: string
  req: PayloadRequest
}

/**
 * Takes the account's own row before Payload reads it for an update.
 * Payload writes an account whole, its lists included, from what it read,
 * so a save that read before another write to the same account and wrote
 * after it took that write back. The account page sends such a save by
 * itself (the device's time zone). Locked here, the save waits for a write
 * under way and reads what that one committed. An update by a query, one
 * with no transaction and an id nobody has pass as before.
 *
 * Accounts are locked in the order of their ids everywhere, so the people
 * `lockRelatedRows` will lock for this save are taken here with the own
 * row. A known limit: an edge another save adds between the read here and
 * the lock is not among them; this save then locks that person out of
 * order and can deadlock with a third. The database fails one.
 */
export const lockOwnRow: CollectionBeforeOperationHook = async (asked) => {
  // Payload's type marks one operation of its union deprecated.
  const { args, operation, req } = asked as unknown as Asked
  const { data, id } = args
  if (operation !== 'update') return args
  if (id === undefined || id === null) return args
  if (!(await req.transactionID)) return args
  const ids: (number | string)[] = [id]
  if (data?.relationships !== undefined) {
    const stored = await req.payload.db.findOne<User>({
      collection: 'users',
      req,
      select: { relationships: true },
      where: { id: { equals: id } },
    })
    ids.push(
      ...getChangedRelatedUsers(data.relationships, stored?.relationships),
    )
  }
  try {
    await lockAccounts(req, ids)
  } catch (error) {
    if (!(error instanceof APIError) || error.status !== 404) throw error
  }
  return args
}
