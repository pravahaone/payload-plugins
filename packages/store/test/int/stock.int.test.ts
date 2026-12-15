import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { createPayloadRequest, getPayload, type Payload } from 'payload'

import config from '../../dev/payload.config'
import { isSoldOutError, recordOrder } from '../../src/payments/confirm'
import { cancelOrder, storeStripe } from '../../src/payments/hold'
import { pickupAdapter } from '../../src/payments/pickup'
import type { Order, Transaction } from '../../src/types'

/**
 * Stock that orders draw on, against a real database: an item whose
 * `trackStock` is on is taken when the order is placed, under its row's
 * lock, so of two buyers of the last one the second is refused; a cancel
 * gives it back once; an item that does not track stock is never touched;
 * and a stale form in the panel does not put back what was sold.
 */

let payload: Payload
const stamp = Date.now().toString(36)
const adapter = pickupAdapter('USD')

type User = { collection?: string; email: string; id: string }

const stripeCalls: string[] = []
const fakeStripe = {
  paymentIntents: {
    cancel: async (id: string) => {
      stripeCalls.push(`cancel ${id}`)
      return { id, status: 'canceled' }
    },
    retrieve: async (id: string) => ({ id, status: 'requires_capture' }),
  },
  refunds: { create: async () => ({}) },
}

const createUser = async (roles: string[]): Promise<User> => ({
  ...((await payload.create({
    collection: 'users',
    data: {
      email: `${(roles[0] ?? 'member').replace(':', '-')}-${stamp}-${crypto.randomUUID()}@example.test`,
      name: 'Ada Customer',
      password: 'int-test-password-1',
      grants: roles.map((role) => ({ note: 'test', role })),
    } as never,
    overrideAccess: true,
  })) as User),
  collection: 'users',
})

let atHall: { id: string }
let atAnnex: { id: string }

const location = async (name: string) =>
  (await payload.create({
    collection: 'locations',
    data: { active: true, name, offersPickup: true } as never,
    overrideAccess: true,
  })) as { id: string }

/** A published product whose counts are the rows given, tracked unless said. */
const stocked = async (
  rows: { location: string; quantity: number }[],
  trackStock = true,
) =>
  (await payload.create({
    collection: 'products',
    data: {
      _status: 'published',
      inventoryByLocation: rows,
      priceInUSD: 1500,
      priceInUSDEnabled: true,
      title: `Lantern ${crypto.randomUUID()}`,
      trackStock,
      weight: 400,
    } as never,
    overrideAccess: true,
  })) as { id: string }

const getCounts = async (id: string, collection = 'products') =>
  (
    ((await payload.db.findOne({
      collection: collection as 'products',
      where: { id: { equals: id } },
    })) ?? {}) as { inventoryByLocation?: { quantity: number }[] }
  ).inventoryByLocation?.map((row) => row.quantity)

/** A pickup checkout opened for `quantity` of the product at `at`. */
const open = async (
  customer: User,
  productId: string,
  quantity = 1,
  at = atHall.id,
  variant?: string,
) => {
  const cart = await payload.create({
    collection: 'carts',
    data: {
      customer: customer.id,
      items: [
        { product: productId, quantity, ...(variant ? { variant } : {}) },
      ],
    } as never,
    overrideAccess: true,
  })
  const req = await createPayloadRequest({ payload, user: customer as never })
  req.data = { fulfillment: { method: 'pickup', pickupLocationId: at } }
  const opened = (await adapter.initiatePayment({
    data: { cart },
    req,
    transactionsSlug: 'transactions',
  } as never)) as unknown as { transactionID: string }
  return { customer, transactionID: opened.transactionID }
}

const place = async ({
  customer,
  transactionID,
}: {
  customer: User
  transactionID: string
}) => {
  const req = await createPayloadRequest({ payload, user: customer as never })
  const placed = (await adapter.confirmOrder({
    data: { transactionID },
    req,
  } as never)) as unknown as { orderID: string }
  return (await payload.findByID({
    collection: 'orders',
    depth: 0,
    id: placed.orderID,
    overrideAccess: true,
  })) as Order
}

beforeAll(async () => {
  storeStripe.client = () => fakeStripe as never
  payload = await getPayload({ config })
  atHall = await location(`Hall ${stamp}`)
  atAnnex = await location(`Annex ${stamp}`)
})

afterAll(async () => {
  await payload.db.destroy?.()
})

describe('stock that orders draw on', () => {
  it('lets one of two buyers of the last item order it, and refuses the other', async () => {
    const lantern = await stocked([{ location: atHall.id, quantity: 1 }])
    // Both checkouts open while one is left.
    const first = await open(await createUser(['member']), lantern.id)
    const second = await open(await createUser(['member']), lantern.id)
    const results = await Promise.allSettled([place(first), place(second)])
    const placed = results.filter((result) => result.status === 'fulfilled')
    const refused = results.flatMap((result) =>
      result.status === 'rejected' ? [result.reason] : [],
    )
    expect(placed).toHaveLength(1)
    expect(refused).toHaveLength(1)
    expect(isSoldOutError(refused[0])).toBe(true)
    expect(await getCounts(lantern.id)).toEqual([0])
    const order = (placed[0] as PromiseFulfilledResult<Order>).value
    expect(order.stock?.taken).toMatchObject([
      { location: atHall.id, product: lantern.id, quantity: 1 },
    ])
    // The refused checkout stays refused, even once stock comes back.
    const refusedOf = results.findIndex(
      (result) => result.status === 'rejected',
    )
    const transaction = (await payload.findByID({
      collection: 'transactions',
      depth: 0,
      id: [first, second][refusedOf]!.transactionID,
      overrideAccess: true,
    })) as Transaction
    expect(transaction.status).toBe('failed')
  })

  it('refuses a checkout for more than the pickup location holds, before anything is placed', async () => {
    const lantern = await stocked([
      { location: atHall.id, quantity: 1 },
      { location: atAnnex.id, quantity: 5 },
    ])
    await expect(
      open(await createUser(['member']), lantern.id, 2),
    ).rejects.toSatisfy(isSoldOutError)
    expect(await getCounts(lantern.id)).toEqual([1, 5])
    // The other location holds enough.
    const opened = await open(
      await createUser(['member']),
      lantern.id,
      2,
      atAnnex.id,
    )
    await place(opened)
    expect(await getCounts(lantern.id)).toEqual([1, 3])
  })

  it('gives stock back once when the order is cancelled', async () => {
    const lantern = await stocked([{ location: atHall.id, quantity: 3 }])
    const order = await place(
      await open(await createUser(['member']), lantern.id, 2),
    )
    expect(await getCounts(lantern.id)).toEqual([1])
    await cancelOrder({ order, payload })
    expect(await getCounts(lantern.id)).toEqual([3])
    const cancelled = (await payload.findByID({
      collection: 'orders',
      depth: 0,
      id: order.id,
      overrideAccess: true,
    })) as Order
    expect(cancelled.stock?.returnedAt).toBeTruthy()
    // A second save of the cancelled order gives nothing back again.
    await payload.update({
      collection: 'orders',
      data: { status: 'cancelled' },
      id: order.id,
      overrideAccess: true,
    })
    expect(await getCounts(lantern.id)).toEqual([3])
  })

  it('gives nothing back, and leaves the order as it was, when an item cannot be locked', async () => {
    const lantern = await stocked([{ location: atHall.id, quantity: 3 }])
    const order = await place(
      await open(await createUser(['member']), lantern.id, 2),
    )
    const { updateOne } = payload.db
    // The item's lock fails for a reason other than the item being gone.
    payload.db.updateOne = ((args: Parameters<typeof updateOne>[0]) =>
      args.collection === 'products' && args.options?.atomic
        ? Promise.reject(new Error('connection lost'))
        : updateOne.call(payload.db, args)) as typeof updateOne
    try {
      await expect(cancelOrder({ order, payload })).rejects.toThrow(
        'connection lost',
      )
    } finally {
      payload.db.updateOne = updateOne
    }
    const kept = (await payload.findByID({
      collection: 'orders',
      depth: 0,
      id: order.id,
      overrideAccess: true,
    })) as Order
    expect(kept.status).toBe(order.status)
    expect(kept.stock?.returnedAt).toBeFalsy()
    expect(await getCounts(lantern.id)).toEqual([1])
  })

  it('gives stock back when staff cancel in the panel, or refund an order not yet handed over', async () => {
    const staff = await createUser(['store:fulfillment'])
    const lantern = await stocked([{ location: atHall.id, quantity: 2 }])
    const cancelled = await place(
      await open(await createUser(['member']), lantern.id),
    )
    const refunded = await place(
      await open(await createUser(['member']), lantern.id),
    )
    expect(await getCounts(lantern.id)).toEqual([0])
    await payload.update({
      collection: 'orders',
      data: { status: 'cancelled' } as never,
      id: cancelled.id,
      overrideAccess: false,
      user: staff as never,
    })
    expect(await getCounts(lantern.id)).toEqual([1])
    const read = (id: number | string) =>
      payload.findByID({
        collection: 'orders',
        depth: 0,
        id,
        overrideAccess: true,
      }) as Promise<Order>
    expect((await read(cancelled.id)).stock?.returnedAt).toBeTruthy()
    // Refunded whole while still pending, as Stripe's refund marks it.
    await payload.update({
      collection: 'orders',
      data: { status: 'refunded' } as never,
      id: refunded.id,
      overrideAccess: true,
    })
    expect(await getCounts(lantern.id)).toEqual([2])
    expect((await read(refunded.id)).stock?.returnedAt).toBeTruthy()
  })

  it('leaves the counts of an item that does not track stock alone', async () => {
    const lantern = await stocked([{ location: atHall.id, quantity: 0 }], false)
    const order = await place(
      await open(await createUser(['member']), lantern.id),
    )
    expect(await getCounts(lantern.id)).toEqual([0])
    expect(order.stock?.taken ?? []).toEqual([])
  })

  it('takes a shipment from the locations in their order, and releases the hold of a payment for an item that sold out', async () => {
    const lantern = await stocked([
      { location: atHall.id, quantity: 1 },
      { location: atAnnex.id, quantity: 1 },
    ])
    const customer = await createUser(['member'])
    const transaction = (quantity: number) =>
      payload.create({
        collection: 'transactions',
        data: {
          amount: 1500 * quantity,
          contactPhone: '+15555550100',
          currency: 'USD',
          customer: customer.id,
          customerEmail: customer.email,
          fulfillmentMethod: 'ship',
          items: [{ product: lantern.id, quantity }],
          paymentMethod: 'stripe',
          status: 'pending',
        } as never,
        overrideAccess: true,
      }) as Promise<Transaction>
    const intent = (amount: number) => ({
      amount,
      currency: 'usd',
      id: `pi_stock_${crypto.randomUUID()}`,
    })
    const req = async () => createPayloadRequest({ payload })
    const shipped = await recordOrder({
      paymentIntent: intent(3000),
      req: await req(),
      transaction: await transaction(2),
    })
    expect(await getCounts(lantern.id)).toEqual([0, 0])
    expect(shipped.stock?.taken).toHaveLength(2)

    const late = intent(1500)
    const refused = await recordOrder({
      paymentIntent: late,
      req: await req(),
      transaction: await transaction(1),
    }).catch((error: unknown) => error)
    expect(isSoldOutError(refused)).toBe(true)
    expect(stripeCalls).toContain(`cancel ${late.id}`)
  })

  it('keeps the count an order left when staff save a form opened before the sale', async () => {
    const merchandiser = await createUser(['store:merchandiser'])
    const lantern = await stocked([{ location: atHall.id, quantity: 1 }])
    // A draft edit, not yet published, made before the sale.
    await payload.update({
      collection: 'products',
      data: { title: `Brass lantern ${stamp}` } as never,
      draft: true,
      id: lantern.id,
      overrideAccess: true,
    })
    const opened = (await payload.findByID({
      collection: 'products',
      depth: 0,
      draft: true,
      id: lantern.id,
      overrideAccess: true,
    })) as unknown as Record<string, unknown>
    await place(await open(await createUser(['member']), lantern.id))
    expect(await getCounts(lantern.id)).toEqual([0])

    // The form as it was opened, published with a change to the title.
    const { createdAt, id, updatedAt, ...form } = opened
    await payload.update({
      collection: 'products',
      data: { ...form, _status: 'published', title: `Lantern ${stamp}` },
      id: lantern.id,
      overrideAccess: false,
      user: merchandiser as never,
    })
    expect(await getCounts(lantern.id)).toEqual([0])
    void createdAt
    void id
    void updatedAt

    // A count staff type in is theirs.
    await payload.update({
      collection: 'products',
      data: {
        inventoryByLocation: [{ location: atHall.id, quantity: 4 }],
      } as never,
      id: lantern.id,
      overrideAccess: false,
      user: merchandiser as never,
    })
    expect(await getCounts(lantern.id)).toEqual([4])
  })

  it('keeps the counts orders left when a form opened before a sale is saved untouched, or with another location changed', async () => {
    const merchandiser = await createUser(['store:merchandiser'])
    const size = await payload.create({
      collection: 'variantTypes',
      data: { label: 'Size', name: `stock-size-${stamp}` } as never,
      overrideAccess: true,
    })
    const large = await payload.create({
      collection: 'variantOptions',
      data: { label: 'Large', value: 'large', variantType: size.id } as never,
      overrideAccess: true,
    })
    const lantern = await stocked([
      { location: atHall.id, quantity: 3 },
      { location: atAnnex.id, quantity: 2 },
    ])
    const shirt = (await payload.create({
      collection: 'products',
      data: {
        _status: 'published',
        enableVariants: true,
        title: `Stocked shirt ${stamp}`,
        variantTypes: [size.id],
        weight: 100,
      } as never,
      overrideAccess: true,
    })) as { id: string }
    const largeShirt = (await payload.create({
      collection: 'variants',
      data: {
        _status: 'published',
        inventoryByLocation: [
          { location: atHall.id, quantity: 3 },
          { location: atAnnex.id, quantity: 2 },
        ],
        options: [large.id],
        priceInUSD: 1500,
        priceInUSDEnabled: true,
        product: shirt.id,
        trackStock: true,
      } as never,
      overrideAccess: true,
    })) as { id: string }

    for (const [collection, id, productId, variant] of [
      ['products', lantern.id, lantern.id, undefined],
      ['variants', largeShirt.id, shirt.id, largeShirt.id],
    ] as const) {
      /** The form as the panel opens it, then a sale at the hall. */
      const openThenSell = async () => {
        const form = (await payload.findByID({
          collection,
          depth: 0,
          draft: true,
          id,
          overrideAccess: false,
          user: merchandiser as never,
        })) as unknown as Record<string, unknown> & {
          inventoryByLocation: { location: string; quantity: number }[]
        }
        await place(
          await open(
            await createUser(['member']),
            productId,
            1,
            atHall.id,
            variant,
          ),
        )
        return form
      }
      const save = (form: Record<string, unknown>) =>
        payload.update({
          collection,
          data: { ...form, _status: 'published' } as never,
          id,
          overrideAccess: false,
          user: merchandiser as never,
        })

      await save(await openThenSell())
      expect(await getCounts(id, collection), collection).toEqual([2, 2])

      const form = await openThenSell()
      await save({
        ...form,
        inventoryByLocation: form.inventoryByLocation.map((row) =>
          String(row.location) === String(atAnnex.id)
            ? { ...row, quantity: 5 }
            : row,
        ),
      })
      expect(await getCounts(id, collection), collection).toEqual([1, 5])
    }
  })
})
