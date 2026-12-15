/** The processor's rates a donor may cover, as `processingFee` gives them. */
export type ProcessingFeeRates = {
  /** The amount added to every charge, in the smallest unit of the currency. */
  fixed: number
  /** Percent of the whole charge, 2.9 for 2.9%. */
  percent: number
  /** Percent a recurring charge pays on top, 0.7 for 0.7%. */
  recurringPercent: number
}

/** Stripe's standard rates, the default of `processingFee`. */
export const DEFAULT_PROCESSING_FEE_RATES: ProcessingFeeRates = {
  fixed: 30,
  percent: 2.9,
  recurringPercent: 0.7,
}

type Frequency = 'monthly' | 'one-time'

/** Returns what arrives of a charge once the processor has taken its fees. */
export const getArrivingAmount = (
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

/**
 * Returns the fee a donor adds to `donation`, in the smallest unit of the
 * currency, so that all of it arrives: the least total that arrives whole at
 * the rates given.
 */
export const getCoveredFee = (
  donation: number,
  rates: ProcessingFeeRates,
  frequency: Frequency,
): number => {
  const percent =
    (rates.percent + (frequency === 'monthly' ? rates.recurringPercent : 0)) /
    100
  if (!(donation > 0) || percent < 0 || percent >= 1 || rates.fixed < 0)
    return 0
  // The exact bound, then up for the rounding, then down to the least charge.
  let total = Math.ceil((donation + rates.fixed) / (1 - percent))
  while (getArrivingAmount(total, rates, frequency) < donation) total += 1
  while (getArrivingAmount(total - 1, rates, frequency) >= donation) total -= 1
  return total - donation
}
