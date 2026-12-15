import type { CollectionSlug, Config } from 'payload'

import { suppressMailOnAccountChange } from './suppress-mail-on-account-change'

/**
 * Returns a config change that adds {@link suppressMailOnAccountChange} to
 * the app's auth collection; throws when the collection is not in the config.
 * Adds no fields, since a subscriber is not an account.
 */
export const usersExtension =
  (users: CollectionSlug) =>
  (config: Config): Config => {
    if (!config.collections?.some(({ slug }) => slug === users)) {
      throw new Error(
        `subscription: no collection with slug "${users}"; list the plugin that adds it before this one, or name the app's in \`slugMap.users\`.`,
      )
    }
    config.collections = config.collections.map((collection) =>
      collection.slug === users
        ? {
            ...collection,
            hooks: {
              ...collection.hooks,
              beforeChange: [
                ...(collection.hooks?.beforeChange ?? []),
                suppressMailOnAccountChange,
              ],
            },
          }
        : collection,
    )
    return config
  }
