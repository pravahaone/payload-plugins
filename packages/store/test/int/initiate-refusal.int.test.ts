import Stripe from 'stripe'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { createPayloadRequest, getPayload, type Payload } from 'payload'

import { getPaymentOptions } from '@pravahaone/payload-payment'

import config from '../../dev/payload.config'
import { storeStripe } from '../../src/payments/hold'
import { pickupAdapter } from '../../src/payments/pickup'

/**
 * A refusal thrown inside the Stripe `initiatePayment` (sold out, coupon
 * used up, cart already ordered) reaches the buyer as that refusal, not as
 * the ecommerce plugin's generic 500. Called through the guarded route
 * `/payments/stripe/initiate`, as the checkout page calls it.
 */

let payload: Payload
const stamp = Date.now().toString(36)
const fakeStripe = {
  checkout: {
    sessions: {
      create: async () => {
        throw new Error('no Stripe page is opened in this test')
      },
      expire: async (id: string) => ({ id, status: 'expired' }),
      retrieve: async () => null,
    },
  },
  customers: {
    create: async () => ({ id: `cus_refusal_${stamp}_${crypto.randomUUID()}` }),
  },
} as unknown as Stripe

type User = { collection: string; email: string; id: string }
let place: { id: string }

const createUser = async (): Promise<User> => ({
  ...((await payload.create({
    collection: 'users',
    data: {
      email: `refusal-${stamp}-${crypto.randomUUID()}@example.test`,
      name: 'Ada Customer',
      password: 'int-test-password-1',
    } as never,
    overrideAccess: true,
  })) as User),
  collection: 'users',
})

const product = async (rows?: { location: string; quantity: number }[]) =>
  (await payload.create({
    collection: 'products',
    data: {
      _status: 'published',
      priceInUSD: 1500,
      priceInUSDEnabled: true,
      title: `Refusal ${crypto.randomUUID()}`,
      weight: 400,
      ...(rows ? { inventoryByLocation: rows, trackStock: true } : {}),
    } as never,
    overrideAccess: true,
  })) as { id: string }

const cartFor = async (customer: User, productId: string) =>
  (await payload.create({
    collection: 'carts',
    data: {
      customer: customer.id,
      items: [{ product: productId, quantity: 1 }],
    } as never,
    overrideAccess: true,
  })) as { id: string }

/** The checkout page's call: POST /api/payments/stripe/initiate, signed in. */
const initiateRoute = async (
  customer: User,
  body: Record<string, unknown>,
): Promise<{ body: unknown; logged: unknown[]; status: number }> => {
  const route = payload.config.endpoints.find(
    (endpoint) =>
      endpoint.path === '/payments/stripe/initiate' &&
      endpoint.method === 'post',
  )!
  const request = new Request(
    `${payload.config.serverURL || 'http://localhost:3000'}/api/payments/stripe/initiate`,
    {
      body: JSON.stringify(body),
      headers: { 'Content-Type': 'application/json' },
      method: 'POST',
    },
  )
  const req = await createPayloadRequest({
    payload,
    req: request as never,
    user: customer as never,
  })
  // What the route logs as its error: the refusal our adapter threw.
  const logged: unknown[] = []
  const logError = payload.logger.error
  payload.logger.error = ((entry: unknown) => {
    const error = entry as {
      data?: { refusal?: { key?: string } }
      message?: string
    }
    logged.push(error?.data?.refusal?.key ?? error?.message ?? entry)
  }) as never
  try {
    const response = (await route.handler(req)) as Response
    return { body: await response.json(), logged, status: response.status }
  } finally {
    payload.logger.error = logError
  }
}

const pickupBody = (cartID: string, extra: Record<string, unknown> = {}) => ({
  cartID,
  fulfillment: { method: 'pickup', pickupLocationId: String(place.id) },
  ...extra,
})

beforeAll(async () => {
  storeStripe.client = () => fakeStripe
  payload = await getPayload({ config })
  getPaymentOptions(payload).processors[0]!.client = () => fakeStripe
  place = (await payload.create({
    collection: 'locations',
    data: {
      active: true,
      name: `Refusal desk ${stamp}`,
      offersPickup: true,
    } as never,
    overrideAccess: true,
  })) as { id: string }
})

afterAll(async () => {
  await payload.db.destroy?.()
})

describe('a refusal at the payment start reaches the buyer as that refusal', () => {
  it('answers a sold-out item with the sold-out refusal, not a generic 500', async () => {
    const customer = await createUser()
    const soldOut = await product([{ location: String(place.id), quantity: 0 }])
    const cart = await cartFor(customer, soldOut.id)
    const answer = await initiateRoute(customer, pickupBody(cart.id))
    expect(answer, `logged: ${JSON.stringify(answer.logged)}`).toMatchObject({
      body: { refusal: { key: 'store.refusals.soldOut' } },
      status: 409,
    })
  })

  it('answers a coupon another checkout holds with the used-up refusal, not a generic 500', async () => {
    const coupon = (await payload.create({
      collection: 'coupons',
      data: {
        active: true,
        code: `REFUSAL-ONCE-${stamp}`,
        kind: 'fixed',
        maxRedemptions: 1,
        value: 100,
      } as never,
      overrideAccess: true,
    })) as { code: string }
    const item = await product()
    // Another buyer's checkout took the last use after this buyer's quote.
    const other = await createUser()
    const otherCart = await cartFor(other, item.id)
    const otherReq = await createPayloadRequest({
      payload,
      user: other as never,
    })
    otherReq.data = pickupBody(otherCart.id, { coupon: coupon.code })
    await pickupAdapter('USD').initiatePayment({
      data: { cart: otherCart },
      req: otherReq,
      transactionsSlug: 'transactions',
    } as never)

    const customer = await createUser()
    const cart = await cartFor(customer, item.id)
    const answer = await initiateRoute(
      customer,
      pickupBody(cart.id, { coupon: coupon.code }),
    )
    expect(answer, `logged: ${JSON.stringify(answer.logged)}`).toMatchObject({
      body: { refusal: { key: 'store.summary.refusals.usedUp' } },
      status: 409,
    })
  })

  it('answers a cart already ordered in another tab with the cart-ordered refusal, not a generic 500', async () => {
    const customer = await createUser()
    const item = await product()
    const cart = await cartFor(customer, item.id)
    // Ordered in another tab: paid at pickup, the order written.
    const req = await createPayloadRequest({ payload, user: customer as never })
    req.data = pickupBody(cart.id)
    const adapter = pickupAdapter('USD')
    const opened = (await adapter.initiatePayment({
      data: { cart },
      req,
      transactionsSlug: 'transactions',
    } as never)) as unknown as { transactionID: string }
    await adapter.confirmOrder({
      data: { transactionID: opened.transactionID },
      req: await createPayloadRequest({ payload, user: customer as never }),
    } as never)

    const answer = await initiateRoute(customer, pickupBody(cart.id))
    expect(answer, `logged: ${JSON.stringify(answer.logged)}`).toMatchObject({
      body: { refusal: { key: 'store.refusals.cartOrdered' } },
      status: 409,
    })
  })
})
