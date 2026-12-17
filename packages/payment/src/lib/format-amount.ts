/**
 * Returns an amount in its currency's smallest unit (Stripe's convention:
 * 2500 is $25.00 and ¥2,500) as a localized string in `locale`, the reader's
 * language in the app's country (`getFormattingLocale`); `trimWhole` drops
 * the fraction of a whole amount ("$25"). It shows the digits Stripe
 * charges, not the runtime's: "LBP 1,354.50", "ISK 2,116".
 */
export const formatAmount = (
  amountInSmallestUnit: number,
  currency: string,
  locale: string,
  { trimWhole = false }: { trimWhole?: boolean } = {},
): string => {
  const units = getMinorUnits(currency)
  const digits =
    trimWhole && amountInSmallestUnit % units === 0
      ? 0
      : Math.round(Math.log10(units / getChargeStep(currency)))
  return new Intl.NumberFormat(locale, {
    currency: currency.toUpperCase(),
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
    style: 'currency',
  }).format(amountInSmallestUnit / units)
}

/**
 * Returns an amount typed in the currency's major unit (`12.50`) in its
 * smallest unit (1250); `null` unless plain digits with no more decimals
 * than the currency has. A field's input and its check read it the same way.
 */
export const parseAmount = (typed: string, currency: string): null | number => {
  const plain = /^-?(\d*)(?:\.(\d*))?$/.exec(typed.trim())
  if (!plain || !`${plain[1]}${plain[2] ?? ''}`) return null
  const units = getMinorUnits(currency)
  if ((plain[2] ?? '').length > Math.round(Math.log10(units))) return null
  return Math.round(Number(typed.trim()) * units)
}

/** Returns a minor-unit amount as typed in the major unit (`12.5`). */
export const formatAmountInput = (minor: number, currency: string): string =>
  String(minor / getMinorUnits(currency))

/** The currencies Stripe counts in whole units; not ISK and UGX. */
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

/** Returns how many minor units a major unit holds, by Stripe's lists. */
export const getMinorUnits = (currency: string): number => {
  const code = currency.toLowerCase()
  return WHOLE_UNITS.has(code) ? 1 : THOUSANDTHS.has(code) ? 1000 : 100
}

/** The currencies Stripe counts in hundredths but charges in whole units. */
const WHOLE_CHARGES = new Set(['isk', 'ugx'])

/**
 * Returns the step, in minor units, of an amount Stripe charges: 100 where
 * the hundredths must be 00.
 */
export const getChargeStep = (currency: string): number =>
  WHOLE_CHARGES.has(currency.toLowerCase()) ? 100 : 1
