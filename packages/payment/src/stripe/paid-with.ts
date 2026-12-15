import type Stripe from 'stripe'

import type { PaymentMethod } from '../lib/payment-methods'
import { isStripeResourceMissing } from './client'
import { getPaymentMethod } from './get-payment-method'

/** What a Stripe payment was paid with, as a record stores it. */
export type StripePaidWith = {
  /** The part of the charge already refunded; none where nothing was. */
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
  /**
   * Stripe's own name for the payment method type (`link`,
   * `us_bank_account`, `cashapp`).
   */
  processorMethod?: string
}

/**
 * Returns what a payment intent was paid with, read from its latest charge.
 * `intent` is an id, read with its latest charge expanded, or an intent
 * already in hand whose `latest_charge` is an id or an object.
 *
 * An intent with no charge, or one Stripe says does not exist, gives
 * `other` and now. Any other failed read throws, so a webhook handler fails
 * and Stripe delivers the event again, rather than the record saying
 * `other` for good; a caller that would rather record what it has catches.
 */
export const getStripePaidWith = async (
  stripe: Stripe,
  intent: Pick<Stripe.PaymentIntent, 'latest_charge'> | string,
): Promise<StripePaidWith> => {
  const charge = await retrieveCharge(stripe, intent)
  const details = charge?.payment_method_details
  return {
    ...(charge?.amount_refunded
      ? { amountRefunded: charge.amount_refunded }
      : {}),
    cardBrand: details?.card?.brand ?? undefined,
    cardLast4: details?.card?.last4 ?? undefined,
    chargeId: charge?.id,
    ...(charge?.disputed ? { disputed: true } : {}),
    method: getPaymentMethod(details?.type),
    paidAt: (charge
      ? new Date(charge.created * 1000)
      : new Date()
    ).toISOString(),
    processorMethod: details?.type,
  }
}

const retrieveCharge = async (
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
    if (isStripeResourceMissing(error)) return null
    throw error
  }
}
