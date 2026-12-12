import type {
  CollectionAfterChangeHook,
  CollectionAfterDeleteHook,
} from 'payload'

import { stripeConfigured } from '@pravahaone/payload-payment/stripe'

import { EXPIRE_CHECKOUT_TASK } from '../jobs/expire-checkout'
import type { Reservation, Registration } from '../types'

/**
 * A booking cancelled with money still due has its Stripe page closed, so
 * a tab left open cannot pay for a place that is gone. On every path,
 * a skip flag included (`skipsHooks`), since a cancellation's other paths
 * set one, but not when Stripe's own expiry or failure cancelled it
 * (`context.checkoutClosed`). Queued with the save (`expireCheckoutTask`),
 * since Stripe is not called inside a write's transaction.
 */
export const expireCheckoutOnCancel: CollectionAfterChangeHook<
  Reservation | Registration
> = async ({ context, doc, previousDoc, req }) => {
  const payment = doc.payment as
    | { status?: null | string; checkoutId?: null | string }
    | undefined
  const session = payment?.checkoutId
  if (
    !context?.checkoutClosed &&
    doc.status === 'cancelled' &&
    previousDoc?.status !== 'cancelled' &&
    payment?.status === 'due' &&
    session &&
    stripeConfigured(req.payload)
  ) {
    await req.payload.jobs.queue({
      input: { session },
      overrideAccess: true,
      req,
      task: EXPIRE_CHECKOUT_TASK,
    } as never)
  }
  return doc
}

/**
 * A booking deleted with money still due has its Stripe page closed, as a
 * cancelled one has: a tab left open cannot pay for a booking that is gone.
 */
export const expireCheckoutOnDelete: CollectionAfterDeleteHook<
  Reservation | Registration
> = async ({ doc, req }) => {
  const payment = doc.payment as
    | { status?: null | string; checkoutId?: null | string }
    | undefined
  if (
    payment?.status === 'due' &&
    payment.checkoutId &&
    stripeConfigured(req.payload)
  ) {
    await req.payload.jobs.queue({
      input: { session: payment.checkoutId },
      overrideAccess: true,
      req,
      task: EXPIRE_CHECKOUT_TASK,
    } as never)
  }
  return doc
}
