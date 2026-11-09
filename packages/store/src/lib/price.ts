/**
 * The plugin stores a price per currency as `priceIn<CODE>` with an
 * `priceIn<CODE>Enabled` switch beside it. The switch decides: a number
 * left behind a switch that is off is not a price. A variant's price never
 * falls back to its product's: a variant with pricing unset is "price
 * unavailable", not "the product's price".
 */
export const priceOf = (
  doc: null | object | undefined,
  currencyCode: string,
): number | undefined => {
  if (!doc) return undefined
  const key = `priceIn${currencyCode.toUpperCase()}`
  const fields = doc as Record<string, unknown>
  const amount = fields[key]
  return fields[`${key}Enabled`] && typeof amount === 'number'
    ? amount
    : undefined
}

/** The plugin's price field names for a currency, for a query's `populate`. */
export const priceFieldsOf = (currencyCode: string): Record<string, true> => {
  const key = `priceIn${currencyCode.toUpperCase()}`
  return { [key]: true, [`${key}Enabled`]: true }
}
