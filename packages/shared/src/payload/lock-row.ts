import {
  APIError,
  type BasePayload,
  type CollectionSlug,
  type PayloadRequest,
} from 'payload'

/**
 * Locks a document's row for the request's transaction, so that whatever
 * the caller counts or checks next is settled before anyone else writes the
 * same document. The lock is a write of the row's own `updatedAt`, made
 * through the adapter's atomic update (no hooks, no version, one column),
 * so the row's `updatedAt` moves with every claim on it. The relational
 * adapters hold the row's lock until commit, so a second request waits and
 * reads what the first committed; MongoDB fails the second with a write
 * conflict, the caller's to retry. Outside a transaction it would lock
 * nothing past the statement, so it refuses.
 *
 * @throws a 500 `APIError` when the request holds no transaction.
 * @throws a 404 `APIError` when no document has the id.
 */
export const lockRow = async (
  req: PayloadRequest,
  { collection, id }: { collection: CollectionSlug; id: number | string },
): Promise<void> => {
  if (!(await req.transactionID)) {
    // server-string: a caller or an adapter without a transaction; not worded for a visitor
    throw new APIError(
      `Locking a ${collection} document needs a transaction, and none is open.`,
      500,
    )
  }
  const row = await req.payload.db.updateOne({
    collection,
    data: { updatedAt: new Date().toISOString() },
    options: { atomic: true },
    req,
    where: { id: { equals: id } },
  })
  if (!row) {
    // server-string: an id the caller resolved a moment ago; not worded for a visitor
    throw new APIError(
      `No ${collection} document has the id ${String(id)}.`,
      404,
    )
  }
}

/**
 * Warns at init where the database adapter opens no transaction, so
 * `lockRow` would refuse.
 */
export const warnWithoutTransactions = async (
  payload: BasePayload,
  plugin: string,
): Promise<void> => {
  const id = await payload.db.beginTransaction().catch(() => null)
  if (id) {
    await payload.db.rollbackTransaction(id).catch(() => undefined)
    return
  }
  payload.logger.warn(
    [
      `${plugin}: the database adapter opens no transaction, so every write that locks a row refuses with a 500.`,
      'PostgreSQL opens one.',
      'SQLite and Turso open one only with transactionOptions, MongoDB only as a replica set, and Cloudflare D1 cannot.',
    ].join(' '),
  )
}
