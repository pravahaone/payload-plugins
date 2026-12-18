import Stripe from 'stripe'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { createPayloadRequest, getPayload, type Payload } from 'payload'

import { getPaymentOptions } from '@pravahaone/payload-payment'

import config from '../../dev/payload.config'
import { storeStripe } from '../../src/payments/hold'
import { pickupAdapter } from '../../src/payments/pickup'
import { storeStripeAdapter } from '../../src/payments/stripe'

/**
 * A limited coupon's uses that open checkouts hold. A cart holds one use
 * however many payments it starts. A fake Stripe on the module's seam, as
 * `hold.int.test.ts` does.
 */

let payload: Payload
const stamp = Date.now().toString(36)
let intents = 0
let sessions = 0
const fakeSessions = new Map<string, Record<string, unknown>>()
const fakeIntents = new Map<string, Record<string, unknown>>()
const fakeStripe = {
  checkout: {
    sessions: {
      create: async (params: Record<string, unknown>) => {
        const id = `cs_test_hold_${stamp}_${++sessions}`
        const session = {
          ...params,
          created: Math.floor(Date.now() / 1000),
          id,
          payment_intent: null,
          status: 'open',
          url: `https://checkout.stripe.com/c/pay/${id}`,
        }
        fakeSessions.set(id, session)
        return session
      },
      expire: async (id: string) =>
        Object.assign(fakeSessions.get(id) ?? { id }, { status: 'expired' }),
      retrieve: async (id: string) => fakeSessions.get(id) ?? null,
    },
  },
  customers: { create: async () => ({ id: `cus_hold_${stamp}` }) },
  paymentIntents: {
    cancel: async (id: string) => ({ id, status: 'canceled' }),
    retrieve: async (id: string) =>
      fakeIntents.get(id) ?? { id, latest_charge: null, status: 'canceled' },
  },
  refunds: { create: async () => ({ id: `re_hold_${stamp}` }) },
} as unknown as Stripe

let product: { id: string }
let location: { id: string }

beforeAll(async () => {
  storeStripe.client = () => fakeStripe
  payload = await getPayload({ config })
  getPaymentOptions(payload).processors[0]!.client = () => fakeStripe
  product = await payload.create({
    collection: 'products',
    data: {
      _status: 'published',
      priceInUSD: 2000,
      priceInUSDEnabled: true,
      slug: `hold-${stamp}`,
      title: `Hold ${stamp}`,
      weight: 300,
    } as never,
    overrideAccess: true,
  })
  location = await payload.create({
    collection: 'locations',
    data: {
      active: true,
      name: `Hold desk ${stamp}`,
      offersPickup: true,
    } as never,
    overrideAccess: true,
  })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

const createCoupon = async (code: string, maxRedemptions: number) =>
  (await payload.create({
    collection: 'coupons',
    data: {
      active: true,
      code,
      kind: 'fixed',
      maxRedemptions,
      value: 100,
    } as never,
    overrideAccess: true,
  })) as { code: string; id: string }

const guestCart = async () =>
  (await payload.create({
    collection: 'carts',
    data: { items: [{ product: product.id, quantity: 1 }] } as never,
    overrideAccess: true,
  })) as { id: string; secret: string }

const checkoutBody = (coupon: string) => ({
  coupon,
  customerEmail: `hold-${crypto.randomUUID()}@example.test`,
  fulfillment: { method: 'pickup', pickupLocationId: String(location.id) },
})

/** A guest starts a card payment: a pending transaction and an open Stripe page. */
const startCard = async (cart: { id: string }, coupon: string) => {
  const req = await createPayloadRequest({ payload })
  req.data = checkoutBody(coupon)
  const opened = (await storeStripeAdapter('USD').initiatePayment({
    data: { cart },
    req,
    transactionsSlug: 'transactions',
  } as never)) as unknown as { sessionID: string }
  const session = fakeSessions.get(opened.sessionID)!
  return {
    sessionID: opened.sessionID,
    transactionID: (session.metadata as { transactionID: string })
      .transactionID,
  }
}

/** The same guest switches the cart to pay at pickup. */
const startPickup = async (cart: { id: string }, coupon: string) => {
  const req = await createPayloadRequest({ payload })
  req.data = checkoutBody(coupon)
  return (await pickupAdapter('USD').initiatePayment({
    data: { cart },
    req,
    transactionsSlug: 'transactions',
  } as never)) as unknown as { transactionID: string }
}

/**
 * The buyer pays on Stripe's page at time `atMs`. Stripe refuses a page
 * past its `expires_at` (it is expired): then nobody is charged (null).
 */
const payAt = (id: string, atMs: number) => {
  const session = fakeSessions.get(id)!
  const expiresAt = session.expires_at as number | undefined
  if (session.status !== 'open') return null
  if (typeof expiresAt === 'number' && atMs / 1000 >= expiresAt) {
    session.status = 'expired'
    return null
  }
  const [line] = session.line_items as { price_data: { unit_amount: number } }[]
  const intent = {
    amount: line!.price_data.unit_amount,
    currency: 'usd',
    id: `pi_hold_${stamp}_${++intents}`,
    latest_charge: null,
    metadata: (session.payment_intent_data as { metadata: object }).metadata,
    status: 'requires_capture',
  }
  fakeIntents.set(intent.id, intent)
  Object.assign(session, { payment_intent: intent, status: 'complete' })
  return intent
}

/** Back from Stripe's page: the confirm route records the order. */
const confirm = async (cart: { secret: string }, sessionID: string) => {
  const route = payload.config.endpoints.find(
    (endpoint) =>
      endpoint.path === '/payments/stripe/confirm-order' &&
      endpoint.method === 'post',
  )!
  const req = await createPayloadRequest({ payload })
  req.data = { secret: cart.secret, sessionID }
  const response = (await route.handler(req)) as Response
  return { body: await response.json(), status: response.status }
}

describe('a limited coupon held by open checkouts', () => {
  it('counts a cart that switched from card to pickup as one held use, not two', async () => {
    const coupon = await createCoupon(`HOLD-TWICE-${stamp}`, 2)
    const cartA = await guestCart()
    const a = await startCard(cartA, coupon.code)

    // C starts a card payment, then switches the same cart to pay at pickup.
    const cartC = await guestCart()
    await startCard(cartC, coupon.code)
    await startPickup(cartC, coupon.code)

    // A pays at once, A's own hold fresh: 0 spent + 1 held (C) < 2.
    expect(payAt(a.sessionID, Date.now())).not.toBeNull()
    expect(await confirm(cartA, a.sessionID)).toMatchObject({
      body: { orderID: expect.any(String) },
      status: 200,
    })
  })
})
