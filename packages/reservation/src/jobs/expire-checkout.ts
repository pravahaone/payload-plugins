import type { TaskConfig } from 'payload'

import { getStripeClient } from '@pravahaone/payload-payment/stripe'

/** The slug of the task that expires a cancelled booking's Stripe checkout. */
export const EXPIRE_CHECKOUT_TASK = 'reservationExpireCheckout'

/**
 * The task that expires one Stripe Checkout session once the cancellation that
 * queued it has committed (`expireCheckoutOnCancel`). A session Stripe will not
 * expire (already paid or expired) completes the job; any other error is
 * thrown, for a retry.
 */
export const expireCheckoutTask: TaskConfig<{
  input: { session: string }
  output: object
}> = {
  slug: EXPIRE_CHECKOUT_TASK,
  inputSchema: [{ name: 'session', type: 'text', required: true }],
  retries: 3,
  handler: async ({ input, req }) => {
    await getStripeClient(req.payload)
      .checkout.sessions.expire(input.session)
      .catch((error: unknown) => {
        if ((error as { type?: string })?.type !== 'StripeInvalidRequestError')
          throw error
      })
    return { output: {} }
  },
}
