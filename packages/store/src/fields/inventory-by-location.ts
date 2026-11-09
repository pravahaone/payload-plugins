import type { ArrayField, Condition } from 'payload'

import { LOCATIONS_SLUG } from '../slugs'
import { tr } from '../translations/labels'

/**
 * Per-location stock for products and variants, replacing the plugin's flat
 * `inventory` number: one count per place the item is kept, with no total
 * beside it as a second source of truth. A row means "tracked, this many on
 * hand there"; a location left out is not tracked there, which says more
 * than zero. The picker offers only locations that `offersPickup`, so stock
 * is never recorded where an order cannot be collected.
 *
 * Staff keep the count: nothing checks it at the cart or decrements it on
 * confirmation, as oversell is a staff correction at this scale.
 *
 * `condition` is the caller's: a product shows the field only while it has
 * no variants (the ecommerce plugin's own condition for `inventory`); a
 * variant always has its own.
 */
export const inventoryByLocationField = ({
  condition,
}: {
  condition?: Condition
} = {}): ArrayField => ({
  name: 'inventoryByLocation',
  type: 'array',
  labels: {
    singular: tr('store:stock.locationStock'),
    plural: tr('store:stock.stockByLocation'),
  },
  admin: {
    description: tr('store:stock.description'),
    ...(condition ? { condition } : {}),
  },
  fields: [
    {
      name: 'location',
      type: 'relationship',
      relationTo: LOCATIONS_SLUG,
      required: true,
      filterOptions: {
        offersPickup: { equals: true },
      },
    },
    {
      name: 'quantity',
      type: 'number',
      required: true,
      defaultValue: 0,
      min: 0,
    },
  ],
})
