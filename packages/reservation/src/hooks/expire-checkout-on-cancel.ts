import type {
  CollectionAfterChangeHook,
  CollectionAfterDeleteHook,
} from 'payload'

import { isStripeConfigured } from '@pravahaone/payload-payment/stripe'

import { EXPIRE_CHECKOUT_TASK } from '../jobs/expire-checkout'
import type { Reservation, Registration } from '../types'

/**
 * Expires the Stripe checkout of a booking cancelled with money still due, so a
 * tab left open cannot pay for a place that is gone. Runs also with the skip
 * flag (`shouldSkipHooks`), which other cancellation paths set, but not when
 * Stripe's own expiry or failure cancelled it (`context.checkoutClosed`). The
 * call is queued (`expireCheckoutTask`), since Stripe is not called inside a
 * write's transaction.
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
    isStripeConfigured(req.payload)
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
 * Expires the Stripe checkout of a booking deleted with money still due, as for
 * a cancelled one.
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
    isStripeConfigured(req.payload)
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
