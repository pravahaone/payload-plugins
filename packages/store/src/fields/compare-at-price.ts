import type { NumberField } from 'payload'

import { validateWholeAmount } from '@pravahaone/payload-payment'

import { tr } from '../translations/labels'

/**
 * A higher price the page shows struck through beside the price, for a
 * sale: shown only, never charged. In the smallest unit of the store's
 * currency.
 */
export const compareAtPriceField = (): NumberField => ({
  name: 'compareAtPrice',
  type: 'number',
  min: 0,
  validate: validateWholeAmount,
  label: tr('store:compareAtPrice.label'),
  admin: {
    description: tr('store:compareAtPrice.description'),
  },
})
