import { APIError } from 'payload'
import type { Endpoint, PayloadRequest } from 'payload'

import { getId } from '@pravahaone/shared'
import { readJsonBody, createRefusalError } from '@pravahaone/shared/payload'

import { getStoreOptions } from '../options'
import { cancelOrder } from '../payments/hold'
import { confirmPayAgain, createPayAgainSession } from '../payments/pay-again'
import { verifyOrderLinkKey } from '../server/order-link'
import {
  COUPONS_SLUG,
  LOCATIONS_SLUG,
  ORDERS_SLUG,
  PRODUCTS_SLUG,
  VARIANTS_SLUG,
} from '../slugs'
import type { Order } from '../types'

/**
 * Returns the link key a guest's request carries: the query's (`?key=`),
 * else the body's.
 */
const readOrderKey = async (req: PayloadRequest): Promise<unknown> =>
  req.query?.key ??
  (req.method === 'GET'
    ? undefined
    : (await readJsonBody<{ key?: unknown }>(req).catch(() => null))?.key)

/**
 * Returns whether a guest's link to an order still opens it
 * (`retention.guestOrderLinkDays`).
 */
const linkStillOpens = (req: PayloadRequest, order: Order): boolean => {
  const days = getStoreOptions(req.payload).retention.guestOrderLinkDays
  return (
    days === false ||
    Date.now() < new Date(order.createdAt).getTime() + days * 86_400_000
  )
}

/**
 * Returns the order in the route, which must be the signed-in customer's, or
 * one opened by the key its guest's email carried, for as long as
 * `retention.guestOrderLinkDays` lets the link open it. The key still opens
 * it once an account has claimed it: it proves the email was received. Staff
 * act on orders in the admin panel, under the collection's own access.
 * Anything else is not found, which tells nothing.
 */
const ownOrder = async (req: PayloadRequest): Promise<Order> => {
  const id = req.routeParams?.id as string | undefined
  // server-string: a request no page sends
  if (typeof id !== 'string' || !id) throw new APIError('Which order?', 400)
  const order = (await req.payload.findByID({
    collection: ORDERS_SLUG,
    depth: 0,
    disableErrors: true,
    id,
    overrideAccess: true,
    req,
  })) as null | Order
  const owner =
    Boolean(order) &&
    ((req.user && String(getId(order?.customer)) === String(req.user.id)) ||
      (verifyOrderLinkKey(
        req.payload,
        String(order?.id),
        await readOrderKey(req),
      ) &&
        linkStillOpens(req, order!)))
  if (!order || !owner) {
    throw createRefusalError(
      404,
      'store.refusals.orderNotFound',
      'Order not found.',
    )
  }
  return order
}

/**
 * The fields a guest's order page shows (`OrderRow`), and nothing else: the
 * order is read with `overrideAccess`, so the account that claimed it,
 * staff's notes on payments taken and the transactions are left out here.
 */
const GUEST_VIEW = {
  amount: true,
  contactPhone: true,
  createdAt: true,
  currency: true,
  fulfillment: true,
  fulfillmentMethod: true,
  items: true,
  lines: true,
  note: true,
  payment: {
    authorizedAt: true,
    captureBy: true,
    cardBrand: true,
    cardLast4: true,
    entries: { amount: true },
    method: true,
    paidAt: true,
    payAgainBy: true,
    refundedAmount: true,
    status: true,
  },
  pickupLocation: true,
  shippingAddress: true,
  status: true,
} as const

/**
 * The `GET /api/orders/:id/view?key=` endpoint, which returns a guest's order
 * as its page shows it, opened by the link's key.
 */
export const viewOrderEndpoint: Endpoint = {
  method: 'get',
  path: '/:id/view',
  handler: async (req) => {
    const { id } = await ownOrder(req)
    // As the owner's list reads it: the items' titles, the location's name.
    const order = (await req.payload.findByID({
      collection: ORDERS_SLUG,
      depth: 1,
      id,
      overrideAccess: true,
      populate: {
        // A discount line's coupon by its code: its limits are staff's.
        [COUPONS_SLUG]: { code: true },
        [LOCATIONS_SLUG]: { name: true },
        [PRODUCTS_SLUG]: { title: true },
        [VARIANTS_SLUG]: { title: true },
      } as never,
      req,
      select: GUEST_VIEW as never,
    })) as Order
    // answer: the order as its page shows it
    return Response.json(order)
  },
}

/**
 * The `POST /api/orders/:id/cancel` endpoint, by which the customer cancels
 * a pending order of theirs. The hold is released, or the money refunded
 * once it was charged, and both sides are emailed. Answers what became of
 * the money, or 409 once the order has moved on.
 */
export const cancelOrderEndpoint: Endpoint = {
  method: 'post',
  path: '/:id/cancel',
  handler: async (req) => {
    const order = await ownOrder(req)
    const money = await cancelOrder({ order, payload: req.payload, req })
    // answer: whether the hold was released or the money refunded
    return Response.json({ money })
  },
}

/**
 * The `POST /api/orders/:id/pay-again` endpoint, which opens the payment a
 * customer makes again after their hold declined and answers with the
 * Stripe Checkout page to send them to, which returns to the order in
 * `locale`.
 */
export const payAgainEndpoint: Endpoint = {
  method: 'post',
  path: '/:id/pay-again',
  handler: async (req) => {
    const order = await ownOrder(req)
    const body = await readJsonBody<{ key?: unknown; locale?: unknown }>(req)
    // answer: the Stripe Checkout page's address, for the order's own customer
    return Response.json(
      await createPayAgainSession({
        key: typeof body?.key === 'string' ? body.key : null,
        locale: body?.locale,
        order,
        req,
      }),
    )
  },
}

/**
 * The `POST /api/orders/:id/paid` endpoint, by which the browser reports the
 * Checkout session it paid again in; the server checks it with Stripe and
 * records it once.
 */
export const paidAgainEndpoint: Endpoint = {
  method: 'post',
  path: '/:id/paid',
  handler: async (req) => {
    const order = await ownOrder(req)
    const body = await readJsonBody<{ sessionID?: unknown }>(req)
    const sessionId = body?.sessionID
    if (typeof sessionId !== 'string' || !sessionId.startsWith('cs_')) {
      // server-string: a request no page sends
      throw new APIError('A Checkout session is required.', 400)
    }
    const outcome = await confirmPayAgain({ order, req, sessionId })
    // answer: whether the payment was recorded
    return Response.json({ outcome })
  },
}
