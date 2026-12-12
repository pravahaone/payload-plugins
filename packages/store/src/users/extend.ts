import type { CollectionSlug, Config } from 'payload'

import { CARTS_SLUG } from '../slugs'
import { tr } from '../translations/labels'

/**
 * The store's part of the users collection: the reverse join the plugin's
 * checkout reads to find a signed-in customer's cart, which the plugin
 * leaves to the project to define, without which authenticated checkout
 * finds no cart and fails silently. The store plugin runs after the
 * profile plugin, whose fields come first.
 */
export const usersStore = (config: Config, users: CollectionSlug): Config => {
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
              // A cart once ordered is spent: the plugin's checkout takes
              // the first cart listed, which must be one still open.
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
