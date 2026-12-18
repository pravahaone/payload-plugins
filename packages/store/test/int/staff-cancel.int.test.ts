import Stripe from 'stripe'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { getPayload, type Payload } from 'payload'

import { getPaymentOptions } from '@pravahaone/payload-payment'

import config from '../../dev/payload.config'
import { storeStripe } from '../../src/payments/hold'

/**
 * Staff cancelling by hand an order whose card declined (`payment.status`
 * failed) do what the lapse job does for it: each open page to pay again is
 * closed and the coupon use given back. Where the customer paid again
 * meanwhile, the cancel is refused, the money being taken.
 */

let payload: Payload
const stamp = Date.now().toString(36)
const expired: string[] = []
const cancelled: string[] = []
/** Pages the customer has paid on. */
const completed: string[] = []

const fakeStripe = {
  checkout: {
    sessions: {
      expire: async (id: string) => {
        expired.push(id)
        return { id, status: 'expired' }
      },
      retrieve: async (id: string) => ({
        id,
        status: completed.includes(id)
          ? 'complete'
          : expired.includes(id)
            ? 'expired'
            : 'open',
        url: `https://checkout.stripe.com/c/pay/${id}`,
      }),
    },
  },
  paymentIntents: {
    cancel: async (id: string) => {
      cancelled.push(id)
      return { id, status: 'canceled' }
    },
    retrieve: async (id: string) => ({ id, status: 'requires_payment_method' }),
  },
} as unknown as Stripe

beforeAll(async () => {
  storeStripe.client = () => fakeStripe
  payload = await getPayload({ config })
  getPaymentOptions(payload).processors[0]!.client = () => fakeStripe
})

afterAll(async () => {
  await payload.db.destroy?.()
})

/** A declined order with a coupon use and an open page to pay again. */
const makeDeclinedOrder = async (sessionId: string) => {
  const staff = (await payload.create({
    collection: 'users',
    data: {
      email: `staff-cancel-${stamp}-${sessionId.slice(-4)}@example.test`,
      grants: [{ note: 'test', role: 'superuser' }],
      name: 'Cancel Staff',
      password: 'int-test-password-1',
    } as never,
    overrideAccess: true,
  })) as { id: string }
  const product = (await payload.create({
    collection: 'products',
    data: {
      _status: 'published',
      priceInUSD: 2000,
      priceInUSDEnabled: true,
      slug: `staff-cancel-${stamp}-${sessionId.slice(-4)}`,
      title: `Staff cancel ${stamp} ${sessionId.slice(-4)}`,
      weight: 100,
    } as never,
    overrideAccess: true,
  })) as { id: string }
  const coupon = (await payload.create({
    collection: 'coupons',
    data: {
      active: true,
      code: `FIRST50-${stamp}-${sessionId.slice(-4)}`,
      kind: 'fixed',
      maxRedemptions: 50,
      redemptions: 1,
      value: 100,
    } as never,
    overrideAccess: true,
  })) as { id: string; redemptions?: number }
  const lines = {
    discounts: [
      {
        amount: 100,
        coupon: coupon.id,
        kind: 'coupon',
        label: `FIRST50-${stamp}-${sessionId.slice(-4)}`,
      },
    ],
    subtotal: 2000,
    total: 1900,
  }
  const order = (await payload.create({
    collection: 'orders',
    data: {
      amount: 1900,
      currency: 'USD',
      customerEmail: `staff-cancel-buyer-${stamp}@example.test`,
      fulfillment: { status: 'pending' },
      fulfillmentMethod: 'pickup',
      items: [{ product: product.id, quantity: 1 }],
      lines,
      payment: {
        method: 'card',
        payAgainBy: new Date(Date.now() + 2 * 86_400_000).toISOString(),
        status: 'failed',
      },
      status: 'processing',
    } as never,
    overrideAccess: true,
  })) as { id: string }
  // The customer opened a page to pay again; it is still open.
  const payAgain = (await payload.create({
    collection: 'transactions',
    data: {
      amount: 1900,
      currency: 'USD',
      customerEmail: `staff-cancel-buyer-${stamp}@example.test`,
      fulfillmentMethod: 'pickup',
      items: [{ product: product.id, quantity: 1 }],
      lines,
      order: order.id,
      paymentMethod: 'stripe',
      status: 'pending',
      stripe: { checkoutSessionID: sessionId },
    } as never,
    overrideAccess: true,
  })) as { id: string }

  return { coupon, order, payAgain, staff }
}

/** Staff set the order's status to cancelled, as the panel saves it. */
const cancelAsStaff = (orderId: string, staff: { id: string }) =>
  payload.update({
    collection: 'orders',
    data: { status: 'cancelled' } as never,
    id: orderId,
    overrideAccess: false,
    user: { ...staff, collection: 'users' } as never,
  }) as Promise<{ status?: string }>

const readCouponUses = async (id: string) =>
  (
    (await payload.findByID({
      collection: 'coupons',
      depth: 0,
      id,
      overrideAccess: true,
    })) as { redemptions?: number }
  ).redemptions

describe('staff cancel a declined order by hand', () => {
  it('gives the coupon use back and closes the open pay-again page', async () => {
    const sessionId = `cs_staff_cancel_${stamp}_open`
    const { coupon, order, payAgain, staff } =
      await makeDeclinedOrder(sessionId)
    const saved = await cancelAsStaff(order.id, staff)
    expect(saved.status, 'the staff cancel went through').toBe('cancelled')
    const transaction = (await payload.findByID({
      collection: 'transactions',
      depth: 0,
      id: payAgain.id,
      overrideAccess: true,
    })) as { status?: string }
    expect
      .soft(await readCouponUses(coupon.id), 'coupon uses after the cancel')
      .toBe(0)
    expect
      .soft(expired, 'pay-again pages Stripe was told to close')
      .toContain(sessionId)
    expect
      .soft(transaction.status, 'the pay-again transaction')
      .not.toBe('pending')
  })

  it('refuses the cancel where the customer has paid again meanwhile', async () => {
    const sessionId = `cs_staff_cancel_${stamp}_paid`
    completed.push(sessionId)
    const { coupon, order, staff } = await makeDeclinedOrder(sessionId)
    await expect(cancelAsStaff(order.id, staff)).rejects.toThrow()
    const kept = (await payload.findByID({
      collection: 'orders',
      depth: 0,
      id: order.id,
      overrideAccess: true,
    })) as { status?: string }
    expect(kept.status).toBe('processing')
    expect(await readCouponUses(coupon.id)).toBe(1)
  })
})
