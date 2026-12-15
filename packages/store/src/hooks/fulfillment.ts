import { APIError } from 'payload'
import type {
  CollectionAfterChangeHook,
  CollectionBeforeChangeHook,
} from 'payload'

import { closeReportWhenPaid } from '@pravahaone/payload-payment'
import { sumPaymentEntries } from '@pravahaone/payload-payment/lib'
import { sanitizeError } from '@pravahaone/payload-payment/stripe'
import { createRefusalError } from '@pravahaone/shared/payload'

import { sendOrderShippedEmail } from '../email/order-shipped'
import { getPickupLocationName } from '../lib/delivery'
import { isHandedOver } from '../lib/fulfillment'
import { isMoneyHeld, needsCapture } from '../lib/hold'
import { formatOrderNumber, getTotal } from '../lib/orders'
import { getOrderCurrency } from '../options'
import { captureHold, getState, sendOrderUpdate } from '../payments/hold'
import { buildMailItems } from '../payments/lines'
import { resolveBuyer } from '../server/buyer'
import { TRANSACTIONS_SLUG } from '../slugs'
import type { Order } from '../types'

/** Sets the date the order is shipped or collected, once. */
export const setFulfilledAt: CollectionBeforeChangeHook<Order> = ({
  data,
  originalDoc,
}) => {
  const status = data.fulfillment?.status
  const was = originalDoc?.fulfillment?.status ?? 'pending'
  if (
    isHandedOver(status) &&
    (!isHandedOver(was) || !data.fulfillment?.fulfilledAt)
  ) {
    return {
      ...data,
      fulfillment: {
        ...data.fulfillment,
        fulfilledAt: data.fulfillment?.fulfilledAt ?? new Date().toISOString(),
      },
    }
  }
  return data
}

/**
 * Marks an order to be paid when collected as paid once the payments
 * recorded on it cover its total, whoever wrote them: staff at the counter,
 * or the payments inbox for money sent ahead. Worked out on every save, so
 * nobody sets it by hand. A save that does not carry the entries keeps the
 * ones the order has.
 */
export const setPickupPaymentStatus: CollectionBeforeChangeHook<Order> = ({
  data,
  originalDoc,
}) => {
  const status = data.payment?.status ?? originalDoc?.payment?.status
  if (status !== 'due') return data
  const entries = data.payment?.entries ?? originalDoc?.payment?.entries ?? []
  const total = getTotal({ ...originalDoc, ...data })
  if (total <= 0 || sumPaymentEntries(entries) < total) return data
  return {
    ...data,
    payment: {
      ...originalDoc?.payment,
      ...data.payment,
      method: entries.at(-1)?.method ?? null,
      paidAt: new Date().toISOString(),
      status: 'paid',
    },
  }
}

/**
 * Refuses to mark an order shipped or collected unless its money is held on
 * the card or taken (`isMoneyHeld`): an order still `due` cannot be marked
 * collected, nor one whose hold declined, or whose money went back, marked
 * shipped or collected. At a counter, the payment recorded on the order is
 * the approval and may be entered in the same save. An order cancelled,
 * refunded or completed is not marked shipped or collected at all.
 */
export const assertCanFulfillOrder: CollectionBeforeChangeHook<Order> = ({
  data,
  originalDoc,
  req,
}) => {
  const status = data.fulfillment?.status
  const was = originalDoc?.fulfillment?.status ?? 'pending'
  if (!originalDoc || !isHandedOver(status) || isHandedOver(was)) return data
  if ((data.status ?? originalDoc.status) !== 'processing') {
    // server-string: said to staff, who mark an order fulfilled from the admin panel
    throw new APIError(
      'This order is no longer being processed, so it cannot be marked shipped or collected.',
      409,
    )
  }
  const payment = data.payment?.status ?? originalDoc.payment?.status
  if (isMoneyHeld(payment)) return data
  if (payment === 'failed') {
    // server-string: said to staff, who mark an order fulfilled from the admin panel
    throw new APIError(
      'The card declined when the hold was charged, so this order is not paid. Record a payment on it first (it can be in the same save), or wait for the customer to pay again.',
      409,
    )
  }
  if (payment === 'due') {
    // server-string: said to staff, who mark an order collected from the admin panel
    throw new APIError(
      'This order is to be paid when collected and is not paid yet. Record the payment on it first (it can be in the same save); it can then be marked collected.',
      409,
    )
  }
  // server-string: staff saving an order in the panel, worded there by req.t
  throw new APIError(req.t('store:orders.noMoneyBehind' as never), 409)
}

/**
 * Charges the hold behind an order when it is marked shipped or collected,
 * before the status is saved, so an order is never marked fulfilled unpaid.
 * A hold that declines has already been recorded, with the customer asked
 * to pay again and staff told; the save is refused with the reason and the
 * status stays pending. A validation, which saves nothing, charges nothing.
 */
export const captureOnFulfillment: CollectionBeforeChangeHook<Order> = async ({
  data,
  operation,
  originalDoc,
  req,
}) => {
  if (operation === 'validate') return data
  const status = data.fulfillment?.status
  const was = originalDoc?.fulfillment?.status ?? 'pending'
  if (!originalDoc || !isHandedOver(status) || isHandedOver(was)) return data
  if (!needsCapture(getState(originalDoc))) return data
  const result = await captureHold({
    order: originalDoc,
    payload: req.payload,
  }).catch((error: unknown) => {
    req.payload.logger.error({
      ...sanitizeError(error),
      msg: 'store: capture failed',
    })
    // server-string: said to staff, who mark an order fulfilled from the admin panel
    throw new APIError(
      'The hold could not be charged just now; the order is unchanged and stays pending. Try again in a few minutes.',
      502,
      undefined,
      true,
    )
  })
  if (result.outcome === 'declined') {
    // server-string: said to staff, who mark an order fulfilled from the admin panel
    throw new APIError(
      'The card declined when the hold was charged; the order is unpaid and stays pending. The customer has been asked to pay again.',
      409,
    )
  }
  if (result.outcome === 'captured') {
    return { ...data, payment: { ...data.payment, ...result.payment } }
  }
  return data
}

/**
 * Closes the transaction behind an order to be paid when collected once its
 * recorded payments make it paid, and opens it again when a payment taken
 * back makes it owe again.
 */
export const closeTransactionOnPickupPayment: CollectionAfterChangeHook<
  Order
> = async ({ doc, previousDoc, req }) => {
  const was = previousDoc?.payment?.status
  const is = doc.payment?.status
  const status =
    was === 'due' && is === 'paid'
      ? 'succeeded'
      : was === 'paid' && is === 'due'
        ? 'pending'
        : null
  if (!status) return doc
  for (const transaction of doc.transactions ?? []) {
    const id =
      typeof transaction === 'object' && transaction
        ? transaction.id
        : transaction
    if (!id) continue
    await req.payload.update({
      collection: TRANSACTIONS_SLUG,
      data: { status },
      depth: 0,
      id,
      overrideAccess: true,
      req,
    })
  }
  return doc
}

/**
 * Refuses to mark an order ready for pickup unless it is collected at a
 * location, pending and processing, with its money held, taken or due at the
 * counter: not when its card declined or its money went back. Marking it
 * ready charges nothing; the hold is charged when the order is collected.
 */
export const assertCanMarkOrderReady: CollectionBeforeChangeHook<Order> = ({
  data,
  originalDoc,
}) => {
  if (data.fulfillment?.status !== 'ready') return data
  const was = originalDoc?.fulfillment?.status ?? 'pending'
  if (was === 'ready') return data
  const order = { ...originalDoc, ...data }
  if (
    was !== 'pending' ||
    order.fulfillmentMethod !== 'pickup' ||
    order.status !== 'processing' ||
    !(order.payment?.status === 'due' || isMoneyHeld(order.payment?.status))
  ) {
    // server-string: said to staff, who mark an order ready from the admin panel
    throw new APIError(
      'Only an order to be collected, still pending and not declined, can be marked ready for pickup.',
      409,
    )
  }
  return data
}

/** Refuses a shipped order without a contact phone; a pickup needs none. */
export const assertPhoneForShipping: CollectionBeforeChangeHook<Order> = ({
  data,
}) => {
  if (data.fulfillmentMethod === 'ship' && !data.contactPhone?.trim()) {
    throw createRefusalError(
      400,
      'store.refusals.phoneNeeded',
      'A shipped order needs a contact phone.',
    )
  }
  return data
}

/**
 * Emails the customer once when their order becomes `ready`, naming where to
 * collect it.
 */
export const sendReadyEmailOnChange: CollectionAfterChangeHook<Order> = async ({
  doc,
  previousDoc,
  req,
}) => {
  const now = doc.fulfillment?.status
  const before = previousDoc?.fulfillment?.status
  if (now !== 'ready' || before === 'ready') return doc
  await sendOrderUpdate(
    req.payload,
    doc,
    {
      kind: 'ready',
      location: await getPickupLocationName(
        req.payload,
        { ...doc, fulfillmentMethod: 'pickup' },
        req,
      ),
    },
    req,
  )
  return doc
}

/**
 * Emails the customer once when their order becomes `collected`.
 */
export const sendCollectedEmailOnChange: CollectionAfterChangeHook<
  Order
> = async ({ doc, previousDoc, req }) => {
  const now = doc.fulfillment?.status
  const before = previousDoc?.fulfillment?.status
  if (now !== 'collected' || before === 'collected') return doc
  await sendOrderUpdate(req.payload, doc, { kind: 'collected' }, req)
  return doc
}

/**
 * Emails the customer when their order becomes `shipped`, with the carrier's
 * reference when staff entered one. A status set back and forward emails
 * again, since the parcel was posted again.
 */
export const sendShippedEmailOnChange: CollectionAfterChangeHook<
  Order
> = async ({ doc, previousDoc, req }) => {
  const now = doc.fulfillment?.status
  const before = previousDoc?.fulfillment?.status
  if (now !== 'shipped' || before === 'shipped') return doc

  const buyer = await resolveBuyer(req.payload, doc, req)
  if (!buyer) return doc
  await sendOrderShippedEmail({
    currency: getOrderCurrency(doc, req.payload),
    customerEmail: buyer.email,
    customerLocale: buyer.locale,
    customerName: buyer.name,
    // The saved document carries product ids; the mail names the products.
    items: await buildMailItems(req.payload, doc.items, req),
    orderNumber: formatOrderNumber(doc.id),
    payload: req.payload,
    req,
    total: getTotal(doc),
    trackingReference: doc.fulfillment?.trackingReference,
  })
  return doc
}

/**
 * Closes the payment report still open on an order once the order is paid
 * (at the counter, entered by staff): it needs nothing more from the report.
 */
export const settleReportWhenPaid = closeReportWhenPaid({
  isPaid: (doc) =>
    (doc.payment as { status?: null | string } | null)?.status === 'paid',
  reportOf: (doc) => (doc.payment as { report?: unknown } | null)?.report,
}) as CollectionAfterChangeHook<Order>
