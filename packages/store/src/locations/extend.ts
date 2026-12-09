import type {
  CollectionAfterChangeHook,
  CollectionAfterDeleteHook,
  Config,
  Payload,
} from 'payload'

import { sideEffectsDisabled } from '@pravahaone/shared/payload'

import { checkoutPath } from '../lib/routes'
import { localeCodesOf } from '../locales'
import { storeOptions } from '../options'
import { LOCATIONS_SLUG } from '../slugs'
import { tr } from '../translations/labels'
import type { StoreLocation } from '../types'

type Pickup = {
  active?: boolean | null
  name?: null | string
  offersPickup?: boolean | null
}

/** Whether a location is in the checkout's picker, and under what name. */
const picked = (doc: null | Pickup | undefined) =>
  doc?.active && doc.offersPickup ? (doc.name ?? '') : null

const revalidateCheckout = (payload: Payload) => {
  const { revalidate } = storeOptions(payload)
  if (!revalidate) return
  for (const locale of localeCodesOf(payload)) {
    revalidate.path(checkoutPath(locale))
  }
}

/**
 * The checkout lists the locations an order can be collected at, and is
 * built ahead of time; a location that starts or stops offering pickup,
 * opens or closes, or is renamed while it offers it, rebuilds the
 * checkout in every language rather than waiting out its revalidation.
 * Skipped under `context.disableSideEffects` or `context.disableRevalidate`,
 * as every revalidation is.
 */
const revalidatePickupAfterChange: CollectionAfterChangeHook<StoreLocation> = ({
  doc,
  previousDoc,
  req: { context, payload },
}) => {
  if (
    !sideEffectsDisabled(context, 'disableRevalidate') &&
    picked(doc) !== picked(previousDoc)
  ) {
    revalidateCheckout(payload)
  }
  return doc
}

const revalidatePickupAfterDelete: CollectionAfterDeleteHook<StoreLocation> = ({
  doc,
  req: { context, payload },
}) => {
  if (
    !sideEffectsDisabled(context, 'disableRevalidate') &&
    picked(doc) !== null
  ) {
    revalidateCheckout(payload)
  }
  return doc
}

/**
 * What the store needs of a location: whether orders can be collected
 * there. A pickup point is the same place as everything else, so the flag
 * lives on the location rather than in a store-only list; it gates the
 * pickers of the per-location stock rows and an order's `pickupLocation`,
 * so stock is never recorded for a place that cannot hand out an order,
 * and the checkout is rebuilt when the set of pickup points changes.
 */
export const locationsStore = (config: Config): Config => {
  if (!config.collections?.some(({ slug }) => slug === LOCATIONS_SLUG)) {
    throw new Error(
      `store: no collection with slug "${LOCATIONS_SLUG}"; list locationPlugin() before this one.`,
    )
  }
  config.collections = config.collections.map((collection) =>
    collection.slug === LOCATIONS_SLUG
      ? {
          ...collection,
          fields: [
            ...collection.fields,
            {
              name: 'offersPickup',
              type: 'checkbox',
              defaultValue: false,
              admin: {
                description: tr('store:locations.offersPickupDescription'),
              },
            },
          ],
          hooks: {
            ...collection.hooks,
            afterChange: [
              ...(collection.hooks?.afterChange ?? []),
              revalidatePickupAfterChange,
            ],
            afterDelete: [
              ...(collection.hooks?.afterDelete ?? []),
              revalidatePickupAfterDelete,
            ],
          },
        }
      : collection,
  )
  return config
}
