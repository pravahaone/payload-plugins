import { APIError } from 'payload'
import type {
  CollectionAfterChangeHook,
  CollectionBeforeChangeHook,
} from 'payload'

import { reportEndsWhenPaid } from '@pravahaone/payload-payment'
import { sumPaymentEntries } from '@pravahaone/payload-payment/lib'
import { loggedError } from '@pravahaone/payload-payment/stripe'
import { refuse } from '@pravahaone/shared/payload'

import { sendOrderShippedEmail } from '../email/order-shipped'
import { pickupLocationName } from '../lib/delivery'
import { handedOver } from '../lib/fulfillment'
import { holdsMoney, needsCapture } from '../lib/hold'
import { orderNumberOf, totalOf } from '../lib/orders'
import { orderCurrencyOf } from '../options'
import { captureHold, stateOf, tellCustomer } from '../payments/hold'
import { mailItemsOf } from '../payments/lines'
import { resolveBuyer } from '../server/buyer'
import { TRANSACTIONS_SLUG } from '../slugs'
import type { Order } from '../types'

/** Sets the date the order is shipped or collected, once. */
export const stampFulfilledAt: CollectionBeforeChangeHook<Order> = ({
  data,
  originalDoc,
}) => {
  const status = data.fulfillment?.status
  const was = originalDoc?.fulfillment?.status ?? 'pending'
  if (
    handedOver(status) &&
    (!handedOver(was) || !data.fulfillment?.fulfilledAt)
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
export const settleAtPickup: CollectionBeforeChangeHook<Order> = ({
  data,
  originalDoc,
}) => {
  const status = data.payment?.status ?? originalDoc?.payment?.status
  if (status !== 'due') return data
  const entries = data.payment?.entries ?? originalDoc?.payment?.entries ?? []
  const total = totalOf({ ...originalDoc, ...data })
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
 * The goods leave only against money held on the card or taken
 * (`holdsMoney`): an order still `due` cannot be marked collected, nor one
 * whose hold declined, or whose money went back, marked shipped or
 * collected. At a counter the payment recorded on the ledger is the
 * approval, and may be entered in the same save. An order cancelled,
 * refunded or completed is not marked shipped or collected at all.
 */
export const paidBeforeCollected: CollectionBeforeChangeHook<Order> = ({
  data,
  originalDoc,
  req,
}) => {
  const status = data.fulfillment?.status
  const was = originalDoc?.fulfillment?.status ?? 'pending'
  if (!originalDoc || !handedOver(status) || handedOver(was)) return data
  if ((data.status ?? originalDoc.status) !== 'processing') {
    // server-string: said to staff, who mark an order fulfilled from the admin panel
    throw new APIError(
      'This order is no longer being processed, so it cannot be marked shipped or collected.',
      409,
    )
  }
  const payment = data.payment?.status ?? originalDoc.payment?.status
  if (holdsMoney(payment)) return data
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
  if (!originalDoc || !handedOver(status) || handedOver(was)) return data
  if (!needsCapture(stateOf(originalDoc))) return data
  const result = await captureHold({
    order: originalDoc,
    payload: req.payload,
  }).catch((error: unknown) => {
    req.payload.logger.error({
      ...loggedError(error),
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
export const closeWhenPaidAtPickup: CollectionAfterChangeHook<Order> = async ({
  doc,
  previousDoc,
  req,
}) => {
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
 * Ready for pickup is a step of an order collected at a location, from
 * pending, while it is processing and its money is held, taken or due at
 * the counter: not when its card declined or its money went back. It
 * charges nothing: the hold is charged when the order is collected.
 */
export const readyOnlyForPickup: CollectionBeforeChangeHook<Order> = ({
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
    !(order.payment?.status === 'due' || holdsMoney(order.payment?.status))
  ) {
    // server-string: said to staff, who mark an order ready from the admin panel
    throw new APIError(
      'Only an order to be collected, still pending and not declined, can be marked ready for pickup.',
      409,
    )
  }
  return data
}

/** A shipment needs a phone to reach the customer about; a pickup does not. */
export const requirePhoneForShipping: CollectionBeforeChangeHook<Order> = ({
  data,
}) => {
  if (data.fulfillmentMethod === 'ship' && !data.contactPhone?.trim()) {
    throw refuse(
      400,
      'store.refusals.phoneNeeded',
      'A shipped order needs a contact phone.',
    )
  }
  return data
}

/**
 * The customer hears when their order is ready to collect, where: the
 * transition to `ready` mails them once.
 */
export const mailOnReady: CollectionAfterChangeHook<Order> = async ({
  doc,
  previousDoc,
  req,
}) => {
  const now = doc.fulfillment?.status
  const before = previousDoc?.fulfillment?.status
  if (now !== 'ready' || before === 'ready') return doc
  await tellCustomer(
    req.payload,
    doc,
    {
      kind: 'ready',
      location: await pickupLocationName(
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
 * The customer hears when their order is handed over: the transition to
 * `collected` mails them once.
 */
export const mailOnCollected: CollectionAfterChangeHook<Order> = async ({
  doc,
  previousDoc,
  req,
}) => {
  const now = doc.fulfillment?.status
  const before = previousDoc?.fulfillment?.status
  if (now !== 'collected' || before === 'collected') return doc
  await tellCustomer(req.payload, doc, { kind: 'collected' }, req)
  return doc
}

/**
 * The customer hears when their order is posted: the transition to
 * `shipped` mails them once, with the carrier's reference when staff
 * entered one. A status set back and forward mails again, since the
 * parcel was posted again.
 */
export const mailOnShipped: CollectionAfterChangeHook<Order> = async ({
  doc,
  previousDoc,
  req,
}) => {
  const now = doc.fulfillment?.status
  const before = previousDoc?.fulfillment?.status
  if (now !== 'shipped' || before === 'shipped') return doc

  const buyer = await resolveBuyer(req.payload, doc, req)
  if (!buyer) return doc
  await sendOrderShippedEmail({
    currency: orderCurrencyOf(doc, req.payload),
    customerEmail: buyer.email,
    customerLocale: buyer.locale,
    customerName: buyer.name,
    // The saved document carries product ids; the mail names the products.
    items: await mailItemsOf(req.payload, doc.items, req),
    orderNumber: orderNumberOf(doc.id),
    payload: req.payload,
    req,
    total: totalOf(doc),
    trackingReference: doc.fulfillment?.trackingReference,
  })
  return doc
}

/**
 * An order paid while a payment its customer reported is still open (at
 * the counter, typed in by staff) needs nothing more from the report.
 */
export const settleReportWhenPaid = reportEndsWhenPaid({
  isPaid: (doc) =>
    (doc.payment as { status?: null | string } | null)?.status === 'paid',
  reportOf: (doc) => (doc.payment as { report?: unknown } | null)?.report,
}) as CollectionAfterChangeHook<Order>
