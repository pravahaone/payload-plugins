import {
  DatabaseKVAdapter,
  type CollectionSlug,
  type KVStoreValue,
  type PayloadRequest,
} from 'payload'

/**
 * Gets the site's key-value store for use inside the request's transaction.
 * Payload's database store reads and writes on a pooled connection of its
 * own, outside any transaction. Under a row lock, every request waiting
 * for the lock holds a connection too, so enough requests at once would
 * leave the lock holder none to write with. Where the store is Payload's
 * database store, this reads and writes its collection as Payload's
 * adapter does, but with `req`, on the transaction's own connection. Any
 * other store is used as it is.
 */
export const getTransactionKv = (
  req: PayloadRequest,
): {
  get: <T extends KVStoreValue>(key: string) => Promise<null | T>
  set: (key: string, value: KVStoreValue) => Promise<void>
} => {
  const { kv, db } = req.payload
  if (!(kv instanceof DatabaseKVAdapter)) {
    return {
      get: (key) => kv.get(key),
      set: (key, value) => kv.set(key, value),
    }
  }
  const collection = kv.collectionSlug as CollectionSlug
  return {
    get: async <T extends KVStoreValue>(key: string) => {
      const doc = (await db.findOne({
        collection,
        req,
        select: { data: true, key: true },
        where: { key: { equals: key } },
      })) as null | { data: T }
      return doc === null ? null : doc.data
    },
    set: async (key, value) => {
      await db.upsert({
        collection,
        data: { data: value, key },
        req,
        select: {},
        where: { key: { equals: key } },
      })
    },
  }
}
