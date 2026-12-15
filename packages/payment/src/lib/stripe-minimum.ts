import { getMinorUnits } from './format-amount'

/**
 * Stripe's least charge per currency, in major units
 * (docs.stripe.com/currencies).
 */
const STRIPE_MINIMUMS: Record<string, number> = {
  aed: 2,
  ars: 0.5,
  aud: 0.5,
  brl: 0.5,
  cad: 0.5,
  chf: 0.5,
  cop: 0.5,
  czk: 15,
  dkk: 2.5,
  eur: 0.5,
  gbp: 0.3,
  hkd: 4,
  huf: 175,
  idr: 0.5,
  ils: 0.5,
  inr: 0.5,
  jpy: 50,
  krw: 50,
  mxn: 10,
  myr: 2,
  nok: 3,
  nzd: 0.5,
  php: 0.5,
  pln: 2,
  ron: 2,
  rub: 0.5,
  sek: 3,
  sgd: 0.5,
  thb: 10,
  usd: 0.5,
  zar: 0.5,
}

/**
 * Returns the least Stripe charges in a currency, in its smallest unit; 0
 * where Stripe lists none. shortcut: the charge's own currency's minimum,
 * which holds while the account settles in it; a charge converted to another
 * settlement currency must meet that one's, which this does not check.
 */
export const getStripeMinimum = (currency: string): number =>
  Math.round(
    (STRIPE_MINIMUMS[currency.toLowerCase()] ?? 0) * getMinorUnits(currency),
  )
