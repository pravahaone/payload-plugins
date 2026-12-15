import { createHash } from 'node:crypto'

import type { CollectionAfterChangeHook } from 'payload'

const UUID = /^[0-9a-f]{32}$/i

/**
 * Returns a record's public identifier, 16 upper-case hex characters, the
 * same for the same id every time. A `uuidv7` key gives its last eight
 * octets, without the creation timestamp the first six carry; any other id
 * (Payload's default serial, a Mongo ObjectId) gives the first eight octets
 * of its SHA-256. A uuid's are only about 42 random bits (collisions near two
 * million records), so a lookup by `publicId` must also verify an HMAC tag
 * over the full id.
 */
export const generatePublicId = (id: string): string => {
  if (id === '') throw new Error('generatePublicId: the id is empty')
  const hex = id.replaceAll('-', '')
  return UUID.test(hex)
    ? hex.slice(16).toUpperCase()
    : createHash('sha256').update(id).digest('hex').slice(0, 16).toUpperCase()
}

/**
 * Returns a hook that stamps `publicId` after a create, straight to the
 * database, so no hook runs again and no version is added.
 */
export function createSetPublicIdHook<
  T extends { id: number | string; publicId?: null | string },
>({ collection }: { collection: string }): CollectionAfterChangeHook<T> {
  return async ({ doc, operation, req }) => {
    if (operation !== 'create' || doc.publicId) {
      return doc
    }

    const publicId = generatePublicId(String(doc.id))

    req.payload.logger.info(
      { collection, id: doc.id, publicId },
      'stamping publicId',
    )

    await req.payload.db.updateOne({
      collection: collection as never,
      data: { publicId },
      id: doc.id,
      req,
      returning: false,
    })
    return { ...doc, publicId }
  }
}
