import type { Endpoint } from 'payload'

import { readJsonBody, createRefusalError } from '@pravahaone/shared/payload'

import { PICKUP_PAYMENT_METHOD } from '../lib/hold'
import { getOpenCartId } from '../server/cart'
import {
  isFulfillmentRequest,
  resolveFulfillment,
  type FulfillmentRequest,
} from '../server/fulfillment'
import { quoteCart } from '../server/quote'

/**
 * The body of a quote request: the fulfillment, the code entered, and the
 * cart the page shows.
 */
type QuoteRequest = {
  cartID?: unknown
  coupon?: null | string
  fulfillment: FulfillmentRequest
  secret?: unknown
}

/**
 * The `POST /api/carts/quote` endpoint, which returns the lines a cart would
 * be charged for a fulfillment (subtotal, discounts, tax, shipping, total),
 * the coupon applied or why the code entered was refused, and whether the
 * order may be paid when it is collected. The cart is the signed-in
 * customer's, or a guest's named by its id and secret. The fulfillment names
 * a pickup location, a saved or a given address, or a country alone; the
 * checkout shows this before the card is asked for, and the payment step
 * prices the cart the same way again.
 */
export const createQuoteEndpoint = (currencyCode: string): Endpoint => ({
  method: 'post',
  path: '/quote',
  handler: async (req) => {
    const body = await readJsonBody<Partial<QuoteRequest>>(req)
    if (!isFulfillmentRequest(body?.fulfillment)) {
      throw createRefusalError(
        400,
        'store.refusals.fulfillmentNeeded',
        'A fulfillment (pickup, or ship to an address or a country) is required.',
      )
    }
    const cartId = await getOpenCartId(req, {
      cartId: body.cartID,
      secret: body.secret,
    })
    if (!cartId) {
      throw createRefusalError(
        404,
        'store.refusals.noCart',
        'You have no cart to price.',
      )
    }
    const customerId = req.user ? String(req.user.id) : null
    const { fulfillment } = await resolveFulfillment({
      customerId,
      payload: req.payload,
      req,
      request: body.fulfillment,
    })

    const result = await quoteCart({
      cartId,
      couponCode: typeof body?.coupon === 'string' ? body.coupon : null,
      currencyCode,
      customerId,
      fulfillment,
      locale: req.locale,
      payload: req.payload,
      req,
    })
    return Response.json({
      coupon: result.coupon
        ? {
            code: result.coupon.code,
            kind: result.coupon.kind,
            value: result.coupon.value,
          }
        : null,
      couponRefusal: result.couponRefusal ?? null,
      // Whether this order may be paid when it is collected: the app takes
      // payment at pickup, and this order is collected.
      payAtPickup:
        fulfillment.method === 'pickup' &&
        (req.payload.config.endpoints ?? []).some(
          (endpoint) =>
            endpoint.path === `/payments/${PICKUP_PAYMENT_METHOD}/initiate`,
        ),
      quote: result.quote,
    })
  },
})
