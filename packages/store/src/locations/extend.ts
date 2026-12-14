import type {
  CollectionAfterChangeHook,
  CollectionAfterDeleteHook,
  Config,
  Payload,
} from 'payload'

import {
  sideEffectsDisabled,
  siteLocaleCodesOf,
} from '@pravahaone/shared/payload'

import { checkoutPath } from '../lib/routes'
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
  for (const locale of siteLocaleCodesOf(payload)) {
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
 * Adds the `offersPickup` checkbox to the location plugin's `locations`:
 * whether orders can be collected there. It limits the choices of the stock
 * per location and of an order's `pickupLocation`, so stock is never
 * recorded where an order cannot be handed out, and the checkout is
 * revalidated when the set of pickup locations changes. With `hooks: false`,
 * for a disabled plugin, it adds the checkbox alone. Throws when the app has
 * no `locations` collection.
 */
export const locationsStore = (
  config: Config,
  { hooks = true }: { hooks?: boolean } = {},
): Config => {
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
          hooks: hooks
            ? {
                ...collection.hooks,
                afterChange: [
                  ...(collection.hooks?.afterChange ?? []),
                  revalidatePickupAfterChange,
                ],
                afterDelete: [
                  ...(collection.hooks?.afterDelete ?? []),
                  revalidatePickupAfterDelete,
                ],
              }
            : collection.hooks,
        }
      : collection,
  )
  return config
}
