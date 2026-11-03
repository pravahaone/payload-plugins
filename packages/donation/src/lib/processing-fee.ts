/**
 * What a donor may add so the whole gift arrives after the card processor's
 * fee: a percentage of the whole charge and a fixed amount, plus on a monthly
 * gift Billing's percentage, a fee of its own. Each
 * percentage is rounded up to the cent, the worst a processor rounds, and the
 * total is the least that arrives whole. The rates are the organization's card
 * rates, and bank debit costs less, so a covered fee never falls short.
 */
export type ProcessingFeeRates = {
  /** Cents added to every charge, in the currency's minor units. */
  fixed: number
  /** Percent of the whole charge, 2.9 for 2.9%. */
  percent: number
  /** Percent a recurring charge pays on top, 0.7 for 0.7%. */
  recurringPercent: number
}

/** Stripe's standard card rate and Billing's pay-as-you-go percentage. */
export const DEFAULT_PROCESSING_FEE_RATES: ProcessingFeeRates = {
  fixed: 30,
  percent: 2.9,
  recurringPercent: 0.7,
}

type Frequency = 'monthly' | 'one-time'

/** What arrives of a charge once the processor has taken its fees. */
export const arrivesOf = (
  charge: number,
  rates: ProcessingFeeRates,
  frequency: Frequency,
): number =>
  charge -
  Math.ceil((charge * rates.percent) / 100) -
  rates.fixed -
  (frequency === 'monthly'
    ? Math.ceil((charge * rates.recurringPercent) / 100)
    : 0)

/** The fee a donor adds to `gift` (minor units) so all of it arrives. */
export const coveredFeeOf = (
  gift: number,
  rates: ProcessingFeeRates,
  frequency: Frequency,
): number => {
  const percent =
    (rates.percent + (frequency === 'monthly' ? rates.recurringPercent : 0)) /
    100
  if (!(gift > 0) || percent < 0 || percent >= 1 || rates.fixed < 0) return 0
  // The exact bound, then up for the rounding, then down to the least charge.
  let total = Math.ceil((gift + rates.fixed) / (1 - percent))
  while (arrivesOf(total, rates, frequency) < gift) total += 1
  while (arrivesOf(total - 1, rates, frequency) >= gift) total -= 1
  return total - gift
}
