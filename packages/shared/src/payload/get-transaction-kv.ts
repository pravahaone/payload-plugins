import {
  DatabaseKVAdapter,
  type CollectionSlug,
  type KVStoreValue,
  type PayloadRequest,
} from 'payload'

/**
 * Returns the collection that holds `payload.kv`'s rows when the store is
 * Payload's database store, by class or, where two copies of Payload are
 * loaded, by its constructor's name and `collectionSlug`.
 */
const getStoreCollection = (kv: unknown): CollectionSlug | undefined => {
  if (kv instanceof DatabaseKVAdapter) {
    return kv.collectionSlug as CollectionSlug
  }
  const slug = (kv as null | { collectionSlug?: unknown })?.collectionSlug
  return (kv as null | object)?.constructor?.name === 'DatabaseKVAdapter' &&
    typeof slug === 'string'
    ? (slug as CollectionSlug)
    : undefined
}

/**
 * Returns the key-value store bound to the request's transaction, for a
 * limit read and written under a row lock. Payload's database store works
 * outside any transaction, on a connection of its own, so a lock holder
 * would wait for a free connection while the requests queued on its lock
 * hold the rest of the pool. Here its rows are read and written with the
 * request, on the transaction's connection; its collection has no join
 * field, so no `joins` is passed. Any other store draws nothing from the
 * database pool and is used as it is.
 */
export const getTransactionKv = (
  req: PayloadRequest,
): {
  get: <T extends KVStoreValue>(key: string) => Promise<null | T>
  set: (key: string, data: KVStoreValue) => Promise<void>
} => {
  const { db, kv } = req.payload
  const collection = getStoreCollection(kv)
  if (!collection) {
    return { get: (key) => kv.get(key), set: (key, data) => kv.set(key, data) }
  }
  return {
    get: async <T extends KVStoreValue>(key: string) => {
      const row = (await db.findOne({
        collection,
        req,
        select: { data: true, key: true },
        where: { key: { equals: key } },
      })) as null | { data: T }
      return row === null ? null : row.data
    },
    set: async (key, data) => {
      await db.upsert({
        collection,
        data: { data, key },
        req,
        select: {},
        where: { key: { equals: key } },
      })
    },
  }
}
