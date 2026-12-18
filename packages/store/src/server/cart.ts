import type { PayloadRequest } from 'payload'

import { CARTS_SLUG } from '../slugs'

/**
 * Returns the id of the open cart a request checks out: a signed-in
 * customer's own by its id, or their latest where none is named, or a
 * guest's by its id and the secret the ecommerce plugin gave them when they
 * opened it. Read with `overrideAccess`, since the secret is hidden from every
 * read.
 */
export const getOpenCartId = async (
  req: PayloadRequest,
  { cartId, secret }: { cartId?: unknown; secret?: unknown },
): Promise<string | undefined> => {
  // An id is a number where the database gives number ids, Postgres's default.
  const named = typeof cartId === 'string' || typeof cartId === 'number'
  if (!req.user && (!named || typeof secret !== 'string')) {
    return undefined
  }
  const found = await req.payload.findOne({
    collection: CARTS_SLUG,
    depth: 0,
    overrideAccess: true,
    req,
    select: {},
    sort: '-updatedAt',
    where: {
      and: [
        { purchasedAt: { exists: false } },
        ...(req.user
          ? [
              { customer: { equals: req.user.id } },
              ...(named ? [{ id: { equals: cartId } }] : []),
            ]
          : [
              { id: { equals: cartId } },
              { secret: { equals: secret } },
              { customer: { exists: false } },
            ]),
      ],
    },
  })
  const id = found?.id
  return id === undefined ? undefined : String(id)
}

/** Returns whether `secret` opens guest cart `cartId`, open or purchased. */
export const isGuestCartSecret = async (
  req: PayloadRequest,
  cartId: unknown,
  secret: unknown,
): Promise<boolean> =>
  (typeof cartId === 'string' || typeof cartId === 'number') &&
  typeof secret === 'string' &&
  secret.length > 0 &&
  (
    await req.payload.count({
      collection: CARTS_SLUG,
      overrideAccess: true,
      req,
      where: {
        and: [{ id: { equals: cartId } }, { secret: { equals: secret } }],
      },
    })
  ).totalDocs === 1
