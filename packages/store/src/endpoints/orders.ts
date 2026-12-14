import { APIError } from 'payload'
import type { Endpoint, PayloadRequest } from 'payload'

import { idOf } from '@pravahaone/shared'
import { readJsonBody, refuse } from '@pravahaone/shared/payload'

import { storeOptions } from '../options'
import { cancelOrder } from '../payments/hold'
import { confirmPayAgain, openPayAgain } from '../payments/pay-again'
import { verifyOrderLinkKey } from '../server/order-link'
import {
  LOCATIONS_SLUG,
  ORDERS_SLUG,
  PRODUCTS_SLUG,
  VARIANTS_SLUG,
} from '../slugs'
import type { Order } from '../types'

/** The link key a guest's request carries: the query's (`?key=`), else the body's. */
const readOrderKey = async (req: PayloadRequest): Promise<unknown> =>
  req.query?.key ??
  (req.method === 'GET'
    ? undefined
    : (await readJsonBody<{ key?: unknown }>(req).catch(() => null))?.key)

/** Whether a guest's link to an order still opens it (`retention.guestOrderLinkDays`). */
const linkStillOpens = (req: PayloadRequest, order: Order): boolean => {
  const days = storeOptions(req.payload).retention.guestOrderLinkDays
  return (
    days === false ||
    Date.now() < new Date(order.createdAt).getTime() + days * 86_400_000
  )
}

/**
 * The order in the route, which must be the signed-in customer's, or one
 * opened by the key its guest's mail carried, for as long as the site lets a
 * link open it, which
 * still opens it once an account has claimed it: the key proves the mail
 * was received, before a claim and after. Staff act on orders from the
 * admin, under the collection's own access. Anything else is not found,
 * which tells nothing.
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
    ((req.user && String(idOf(order?.customer)) === String(req.user.id)) ||
      (verifyOrderLinkKey(
        req.payload,
        String(order?.id),
        await readOrderKey(req),
      ) &&
        linkStillOpens(req, order!)))
  if (!order || !owner) {
    throw refuse(404, 'store.refusals.orderNotFound', 'Order not found.')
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
      await openPayAgain({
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
