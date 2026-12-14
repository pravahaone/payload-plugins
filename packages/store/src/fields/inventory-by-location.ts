import type { ArrayField, CheckboxField, Condition } from 'payload'

import { LOCATIONS_SLUG } from '../slugs'
import { tr } from '../translations/labels'

/**
 * Stock per location for products and variants, in place of the ecommerce
 * plugin's flat `inventory` number: one count per location the item is kept
 * at, with no total beside it. A location left out is not tracked there,
 * which says more than zero. Only locations that `offersPickup` can be
 * chosen, so stock is never recorded where an order cannot be collected.
 *
 * Staff keep the count. Where the item's `trackStock` is on, an order takes
 * from it when placed and gives it back once when cancelled or lapsed;
 * otherwise the count is a record only.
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

/**
 * The `trackStock` checkbox: whether orders take from the item's counts and
 * give back to them (`takeStock`, `returnStock`); off, the counts are a
 * record only.
 */
export const trackStockField = ({
  condition,
}: {
  condition?: Condition
} = {}): CheckboxField => ({
  name: 'trackStock',
  type: 'checkbox',
  defaultValue: false,
  label: tr('store:stock.trackStock'),
  admin: {
    description: tr('store:stock.trackStockDescription'),
    ...(condition ? { condition } : {}),
  },
})
