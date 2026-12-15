/**
 * Returns a document's price in a currency, or undefined when it has none.
 * The ecommerce plugin stores a price per currency as `priceIn<CODE>` beside
 * a `priceIn<CODE>Enabled` checkbox; a number whose checkbox is off is not a
 * price. A variant with no price has none: it never takes its product's.
 */
export const getPrice = (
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

/**
 * Returns the ecommerce plugin's price field names for a currency, for a
 * query's `populate`.
 */
export const getPriceFields = (currencyCode: string): Record<string, true> => {
  const key = `priceIn${currencyCode.toUpperCase()}`
  return { [key]: true, [`${key}Enabled`]: true }
}
