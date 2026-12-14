import type { Field } from 'payload'

import { LOCATIONS_SLUG, PRODUCTS_SLUG, VARIANTS_SLUG } from '../slugs'
import { tr } from '../translations/labels'

/**
 * Field access that lets only the plugin's own code, which skips field
 * access, write the value.
 */
const serverOnly = { create: () => false, update: () => false }

/**
 * What an order took from stock when it was placed, location by location,
 * and when it was given back: kept so a cancel or a lapse returns exactly
 * that, once. Only items whose `trackStock` is on are taken.
 */
export const orderStockField = (): Field => ({
  name: 'stock',
  type: 'group',
  access: serverOnly,
  admin: {
    description: tr('store:stock.orderDescription'),
    readOnly: true,
  },
  fields: [
    {
      name: 'taken',
      type: 'array',
      fields: [
        {
          type: 'row',
          fields: [
            {
              name: 'product',
              type: 'relationship',
              relationTo: PRODUCTS_SLUG,
              required: true,
              admin: { width: '30%' },
            },
            {
              name: 'variant',
              type: 'relationship',
              relationTo: VARIANTS_SLUG,
              admin: { width: '25%' },
            },
            {
              name: 'location',
              type: 'relationship',
              relationTo: LOCATIONS_SLUG,
              required: true,
              admin: { width: '30%' },
            },
            {
              name: 'quantity',
              type: 'number',
              required: true,
              admin: { width: '15%' },
            },
          ],
        },
      ],
    },
    {
      name: 'returnedAt',
      type: 'date',
      admin: { description: tr('store:stock.returnedAtDescription') },
    },
  ],
})
