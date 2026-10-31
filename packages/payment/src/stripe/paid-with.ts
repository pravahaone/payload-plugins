import Stripe from 'stripe'

import type { PaymentMethod } from '../lib/payment-methods'

/**
 * The plugin's method for the type Stripe names on a charge
 * (`payment_method_details.type`): a card and the wallets over one are a
 * card, a bank debit of any scheme is a bank transfer, PayPal is PayPal,
 * anything else is other. The processor is never the method; the type itself is kept beside it as `processorMethod`.
 */
export const paymentMethodOf = (
  type: null | string | undefined,
): PaymentMethod => {
  if (type === 'card' || type === 'card_present' || type === 'link') {
    return 'card'
  }
  if (type === 'paypal') return 'paypal'
  if (
    type === 'us_bank_account' ||
    type === 'ach_debit' ||
    type === 'sepa_debit' ||
    type === 'bacs_debit' ||
    type === 'acss_debit' ||
    type === 'au_becs_debit' ||
    type === 'nz_bank_account'
  ) {
    return 'bank-transfer'
  }
  return 'other'
}

/** What a Stripe payment was paid with, as a record stores it. */
export type StripePaidWith = {
  /** A card's brand, for a statement. */
  cardBrand?: string
  /** A card's last four, for a statement. */
  cardLast4?: string
  /** The charge, which the Dashboard finds. */
  chargeId?: string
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
    cardBrand: details?.card?.brand ?? undefined,
    cardLast4: details?.card?.last4 ?? undefined,
    chargeId: charge?.id,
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
