/**
 * An amount in its currency's smallest unit (Stripe's convention: 2500 is
 * $25.00 and ¥2,500) as a localized string in `locale`, the reader's
 * language in the site's country (`formattingLocale`); `trimWhole` drops
 * the fraction of a whole amount ("$25"). It shows the digits Stripe
 * charges, not the runtime's: "LBP 1,354.50", "ISK 2,116".
 */
export const formatAmount = (
  amountInSmallestUnit: number,
  currency: string,
  locale: string,
  { trimWhole = false }: { trimWhole?: boolean } = {},
): string => {
  const units = minorUnitsOf(currency)
  const digits =
    trimWhole && amountInSmallestUnit % units === 0
      ? 0
      : Math.round(Math.log10(units / chargeStepOf(currency)))
  return new Intl.NumberFormat(locale, {
    currency: currency.toUpperCase(),
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
    style: 'currency',
  }).format(amountInSmallestUnit / units)
}

/**
 * An amount typed in the currency's major unit (`12.50`) in its smallest
 * unit (1250); null when blank or not a number. A field's input and its
 * check read it the same way.
 */
export const minorOf = (typed: string, currency: string): null | number => {
  const trimmed = typed.trim()
  const value = trimmed ? Number(trimmed) : Number.NaN
  return Number.isFinite(value)
    ? Math.round(value * minorUnitsOf(currency))
    : null
}

/** An amount in the smallest unit as it is typed in the major one (`12.5`), for a field's value. */
export const typedOf = (minor: number, currency: string): string =>
  String(minor / minorUnitsOf(currency))

/** The currencies Stripe counts in whole units; not ISK and UGX (`chargeStepOf`). */
const WHOLE_UNITS = new Set([
  'bif',
  'clp',
  'djf',
  'gnf',
  'jpy',
  'kmf',
  'krw',
  'mga',
  'pyg',
  'rwf',
  'vnd',
  'vuv',
  'xaf',
  'xof',
  'xpf',
])

/** The currencies Stripe counts in thousandths. */
const THOUSANDTHS = new Set(['bhd', 'jod', 'kwd', 'omr', 'tnd'])

/** Returns how many minor units a major unit holds, by Stripe's lists, not the runtime's. */
export const minorUnitsOf = (currency: string): number => {
  const code = currency.toLowerCase()
  return WHOLE_UNITS.has(code) ? 1 : THOUSANDTHS.has(code) ? 1000 : 100
}

/** The currencies Stripe counts in hundredths but charges in whole units. */
const WHOLE_CHARGES = new Set(['isk', 'ugx'])

/**
 * Returns the step, in minor units, of an amount Stripe charges: 100 where
 * the hundredths must be 00.
 */
export const chargeStepOf = (currency: string): number =>
  WHOLE_CHARGES.has(currency.toLowerCase()) ? 100 : 1
