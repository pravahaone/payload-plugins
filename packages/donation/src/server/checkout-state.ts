import type { Payload } from 'payload'

import { loggedError } from '@pravahaone/payload-payment/stripe'

import { getStripeClient } from '../stripe/client'

/**
 * Returns where a finished checkout's payment stands, for the page Stripe
 * returns to: `paid` once Stripe holds it (a card), `processing` while a bank
 * debit clears, which takes days; `undefined` when the session cannot be
 * read. It names no amount and no donor, so a session id is all it needs.
 */
export const checkoutStateOf = async (
  payload: Payload,
  sessionId: string,
): Promise<'paid' | 'processing' | undefined> => {
  if (!sessionId.startsWith('cs_')) return undefined
  try {
    const session =
      await getStripeClient(payload).checkout.sessions.retrieve(sessionId)
    if (session.status !== 'complete') return undefined
    return session.payment_status === 'unpaid' ? 'processing' : 'paid'
  } catch (error) {
    payload.logger.warn({
      ...loggedError(error),
      msg: 'checkout state: unreadable',
    })
    return undefined
  }
}
