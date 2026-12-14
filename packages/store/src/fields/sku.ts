import type { TextField } from 'payload'

import { tr } from '../translations/labels'

/**
 * The stock-keeping unit: one code per product or variant, unique across
 * its collection, so a spreadsheet imported later updates the product or
 * variant it names instead of adding a second one. Optional, since a product
 * sold by variant needs it on the variants alone.
 */
export const skuField = (): TextField => ({
  name: 'sku',
  type: 'text',
  index: true,
  unique: true,
  label: tr('store:sku.label'),
  admin: {
    description: tr('store:sku.description'),
  },
  // A blank code is no code: two products without one never collide.
  hooks: {
    beforeValidate: [
      ({ value }) =>
        typeof value === 'string' && value.trim() ? value.trim() : null,
    ],
  },
})
