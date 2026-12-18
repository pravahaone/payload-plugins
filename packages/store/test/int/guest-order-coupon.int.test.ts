import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { createPayloadRequest, getPayload, type Payload } from 'payload'

import config from '../../dev/payload.config'
import { viewOrderEndpoint } from '../../src/endpoints/orders'
import { computeOrderLinkKey } from '../../src/server/order-link'

/**
 * The guest order page endpoint (`GET /api/orders/:id/view?key=`) answers
 * a discount line's coupon by its code: whoever holds an order link does
 * not get the coupon's staff fields (its limit, its count, its dates, its
 * owner).
 */

let payload: Payload
const stamp = Date.now().toString(36)

beforeAll(async () => {
  payload = await getPayload({ config })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

describe("a guest's order page and its coupon", () => {
  it('does not hand the coupon document to the link holder', async () => {
    const product = (await payload.create({
      collection: 'products',
      data: {
        _status: 'published',
        priceInUSD: 2000,
        priceInUSDEnabled: true,
        slug: `guest-coupon-${stamp}`,
        title: `Guest coupon ${stamp}`,
        weight: 100,
      } as never,
      overrideAccess: true,
    })) as { id: string }
    const coupon = (await payload.create({
      collection: 'coupons',
      data: {
        active: true,
        code: `STAFF-${stamp}`,
        kind: 'fixed',
        maxRedemptions: 5,
        validUntil: '2030-01-01T12:00:00.000Z',
        value: 100,
      } as never,
      overrideAccess: true,
    })) as { id: string }
    const order = (await payload.create({
      collection: 'orders',
      data: {
        amount: 1900,
        currency: 'USD',
        customerEmail: `guest-coupon-${stamp}@example.test`,
        fulfillment: { status: 'pending' },
        fulfillmentMethod: 'pickup',
        items: [{ product: product.id, quantity: 1 }],
        lines: {
          discounts: [
            {
              amount: 100,
              coupon: coupon.id,
              kind: 'coupon',
              label: `STAFF-${stamp}`,
            },
          ],
          subtotal: 2000,
          total: 1900,
        },
        payment: { status: 'due' },
        status: 'processing',
      } as never,
      overrideAccess: true,
    })) as { id: string }
    const req = await createPayloadRequest({
      payload,
      req: {
        method: 'GET',
        query: { key: computeOrderLinkKey(payload.secret, order.id) },
      },
    })
    req.routeParams = { id: String(order.id) }
    const shown = (await (
      (await viewOrderEndpoint.handler(req as never)) as Response
    ).json()) as { lines?: { discounts?: { coupon?: unknown }[] } }
    const line = shown.lines?.discounts?.[0]
    expect(line, 'the discount line is shown').toBeDefined()
    const sent = line?.coupon
    const fields =
      sent && typeof sent === 'object' ? Object.keys(sent as object).sort() : []
    for (const field of [
      'maxRedemptions',
      'redemptions',
      'validUntil',
      'active',
      'customer',
    ]) {
      expect
        .soft(
          fields,
          `coupon "${field}" sent to the link holder (sent: ${JSON.stringify(sent)})`,
        )
        .not.toContain(field)
    }
  })
})
