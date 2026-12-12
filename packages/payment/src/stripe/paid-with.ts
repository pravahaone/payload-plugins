import Stripe from 'stripe'

import type { PaymentMethod } from '../lib/payment-methods'
import { paymentMethodOf } from './method'

/** What a Stripe payment was paid with, as a record stores it. */
export type StripePaidWith = {
  /** What of the charge went back already; none where nothing did. */
  amountRefunded?: number
  /** A card's brand, for a statement. */
  cardBrand?: string
  /** A card's last four, for a statement. */
  cardLast4?: string
  /** The charge, which the Dashboard finds. */
  chargeId?: string
  /** The payer's bank disputed the charge. */
  disputed?: boolean
  /** The plugin's method. */
  method: PaymentMethod
  /** When the charge was made; now, where no charge could be read. */
  paidAt: string
  /** Stripe's own name for the instrument (`link`, `us_bank_account`, `cashapp`). */
  processorMethod?: string
}

/**
 * Whether Stripe answered that the thing asked for does not exist: an
 * answer that will not change, so not one to retry.
 */
export const stripeResourceMissing = (error: unknown): boolean =>
  error instanceof Stripe.errors.StripeInvalidRequestError &&
  error.code === 'resource_missing'

/**
 * The charge behind a payment intent: the intent by id, read with its
 * latest charge expanded, or an intent already in hand with its
 * `latest_charge` an id or an object. An intent with no charge, or one
 * Stripe says does not exist, gives `other` and now, the reference kept
 * for the Dashboard. A read that fails otherwise throws, so a webhook
 * handler fails and Stripe delivers the event again, rather than the
 * record saying `other` for good; a caller that would rather record what
 * it has catches.
 */
export const stripePaidWith = async (
  stripe: Stripe,
  intent: Pick<Stripe.PaymentIntent, 'latest_charge'> | string,
): Promise<StripePaidWith> => {
  const charge = await chargeOf(stripe, intent)
  const details = charge?.payment_method_details
  return {
    ...(charge?.amount_refunded
      ? { amountRefunded: charge.amount_refunded }
      : {}),
    cardBrand: details?.card?.brand ?? undefined,
    cardLast4: details?.card?.last4 ?? undefined,
    chargeId: charge?.id,
    ...(charge?.disputed ? { disputed: true } : {}),
    method: paymentMethodOf(details?.type),
    paidAt: (charge
      ? new Date(charge.created * 1000)
      : new Date()
    ).toISOString(),
    processorMethod: details?.type,
  }
}

const chargeOf = async (
  stripe: Stripe,
  intent: Pick<Stripe.PaymentIntent, 'latest_charge'> | string,
): Promise<null | Stripe.Charge> => {
  try {
    const latest =
      typeof intent === 'string'
        ? (
            await stripe.paymentIntents.retrieve(intent, {
              expand: ['latest_charge'],
            })
          ).latest_charge
        : intent.latest_charge
    if (!latest) return null
    return typeof latest === 'string'
      ? await stripe.charges.retrieve(latest)
      : latest
  } catch (error) {
    if (stripeResourceMissing(error)) return null
    throw error
  }
}
