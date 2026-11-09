/**
 * The identifier schemes a product or variant may carry; `other` takes a
 * label of its own.
 */
export const IDENTIFIER_TYPE_OPTIONS = [
  { label: 'ISBN', value: 'isbn' },
  { label: 'UPC', value: 'upc' },
  { label: 'EAN', value: 'ean' },
  { label: 'ASIN', value: 'asin' },
  { label: 'GTIN', value: 'gtin' },
  { label: 'MPN', value: 'mpn' },
  { label: 'Other', value: 'other' },
] as const
export type IdentifierType = (typeof IDENTIFIER_TYPE_OPTIONS)[number]['value']
