import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { getPayload, type Payload } from 'payload'

import config from '../../dev/payload.config'
import type { Order } from '../../src/types'

/**
 * What an order clerk (`store:fulfillment`, `manageOrders` alone) may change
 * on an order: its fulfillment and payment, never what it costs or whose it
 * is.
 */

let payload: Payload
const stamp = Date.now().toString(36)
type User = { id: string }

const createUser = async (
  role: string | null,
  name = 'Order Access',
): Promise<User> =>
  (await payload.create({
    collection: 'users',
    data: {
      email: `order-access-${stamp}-${crypto.randomUUID()}@example.test`,
      name,
      password: 'int-test-password-1',
      grants: role ? [{ note: 'test', role }] : [],
    } as never,
    overrideAccess: true,
  })) as User

let product: { id: string }
let location: { id: string }

beforeAll(async () => {
  payload = await getPayload({ config })
  product = (await payload.create({
    collection: 'products',
    data: {
      _status: 'published',
      priceInUSD: 1200,
      priceInUSDEnabled: true,
      slug: `order-access-${stamp}`,
      title: `Order access ${stamp}`,
      weight: 300,
    } as never,
    overrideAccess: true,
  })) as never
  location = (await payload.create({
    collection: 'locations',
    data: {
      active: true,
      name: `Order access ${stamp}`,
      offersPickup: true,
    } as never,
    overrideAccess: true,
  })) as never
})

afterAll(async () => {
  await payload.db.destroy?.()
})

describe('an order clerk', () => {
  it('does not let a clerk lower the amount and hand the order over as paid for 0.01', async () => {
    const customer = await createUser(null)
    const clerk = await createUser('store:fulfillment')
    // A pickup order written by hand in the panel: no lines, so its
    // total is its amount (12.00).
    const order = (await payload.create({
      collection: 'orders',
      data: {
        amount: 1200,
        currency: 'USD',
        customer: customer.id,
        fulfillmentMethod: 'pickup',
        items: [{ product: product.id, quantity: 1 }],
        payment: { status: 'due' },
        pickupLocation: location.id,
        status: 'processing',
      } as never,
      overrideAccess: true,
    })) as Order
    expect(order.lines?.total ?? null).toBeNull()

    const asClerk = (data: Record<string, unknown>) =>
      payload.update({
        collection: 'orders',
        data: data as never,
        id: order.id,
        overrideAccess: false,
        user: { ...clerk, collection: 'users' } as never,
      })

    // The clerk tries to lower what the order costs.
    await asClerk({ amount: 1 }).catch(() => undefined)
    // Then records a one-cent cash entry and marks it collected.
    await asClerk({
      fulfillment: { status: 'collected' },
      payment: { entries: [{ amount: 1, method: 'cash' }] },
    }).catch(() => undefined)

    const after = (await payload.findByID({
      collection: 'orders',
      depth: 0,
      id: order.id,
      overrideAccess: true,
    })) as Order
    // What must hold: the order still costs 12.00, and is not paid or
    // collected on a one-cent entry.
    expect.soft(after.amount, 'amount after the clerk wrote 1').toBe(1200)
    expect.soft(after.payment?.status, 'payment status').toBe('due')
    expect
      .soft(after.fulfillment?.status, 'fulfillment status')
      .not.toBe('collected')
  })

  it('does not let a clerk hand an order and its address to another account', async () => {
    const buyer = await createUser(null, 'Real Buyer')
    const stranger = await createUser(null, 'Someone Else')
    const clerk = await createUser('store:fulfillment')
    const order = (await payload.create({
      collection: 'orders',
      data: {
        amount: 1200,
        currency: 'USD',
        customer: buyer.id,
        fulfillmentMethod: 'pickup',
        items: [{ product: product.id, quantity: 1 }],
        payment: { status: 'due' },
        pickupLocation: location.id,
        status: 'processing',
      } as never,
      overrideAccess: true,
    })) as Order
    const before = (await payload.findByID({
      collection: 'orders',
      depth: 0,
      id: order.id,
      overrideAccess: true,
    })) as Order & { customerEmail?: string; customerName?: string }
    expect(before.customerName).toBe('Real Buyer')

    const asClerk = (data: Record<string, unknown>) =>
      payload
        .update({
          collection: 'orders',
          data: data as never,
          id: order.id,
          overrideAccess: false,
          user: { ...clerk, collection: 'users' } as never,
        })
        .catch(() => undefined)
    // The clerk tries to give the order to another account, then its mail
    // to another address.
    await asClerk({ customer: stranger.id })
    await asClerk({ customerEmail: 'someone-else@example.test' })

    const after = (await payload.findByID({
      collection: 'orders',
      depth: 0,
      id: order.id,
      overrideAccess: true,
    })) as Order & { customerEmail?: string; customerName?: string }
    // What must hold: the order stays with the account that had it.
    expect.soft(String(after.customer), 'customer').toBe(String(buyer.id))
    expect.soft(after.customerEmail, 'customerEmail').toBe(before.customerEmail)
    expect.soft(after.customerName, 'customerName').toBe('Real Buyer')
  })
})
