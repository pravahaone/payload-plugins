import type { CollectionSlug, Config } from 'payload'

import { CARTS_SLUG } from '../slugs'
import { tr } from '../translations/labels'

/**
 * Adds the `cart` join to the users collection. The ecommerce plugin's
 * checkout reads it to find a signed-in customer's cart but leaves it to the
 * app to define; without it, a signed-in checkout finds no cart and fails
 * silently. Throws when the app has no collection with the `users` slug.
 */
export const extendUsersForStore = (
  config: Config,
  users: CollectionSlug,
): Config => {
  if (!config.collections?.some(({ slug }) => slug === users)) {
    throw new Error(
      `store: no collection with slug "${users}"; list the plugin that adds it before this one.`,
    )
  }
  config.collections = config.collections.map((collection) =>
    collection.slug === users
      ? {
          ...collection,
          fields: [
            ...collection.fields,
            {
              name: 'cart',
              type: 'join',
              collection: CARTS_SLUG,
              on: 'customer',
              // An ordered cart is left out: the ecommerce plugin's checkout
              // takes the first cart listed, which must be one still open.
              where: { purchasedAt: { exists: false } },
              admin: {
                description: tr('store:users.cartDescription'),
              },
            },
          ],
        }
      : collection,
  )
  return config
}
