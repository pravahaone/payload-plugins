import type {
  CollectionBeforeChangeHook,
  CollectionSlug,
  Config,
} from 'payload'

import { throwOnBulkErrors } from '@pravahaone/shared/payload'

import { ADDRESSES_SLUG, CARTS_SLUG } from '../slugs'
import { tr } from '../translations/labels'

/**
 * An account's erasure (profile's `erasedAt` set) deletes its address book,
 * in the same write, as the mailing module suppresses its address: a
 * failure here aborts the erasure's scrub rather than trailing it. Orders
 * keep the address they were shipped to, as records.
 */
export const eraseAddressBook: CollectionBeforeChangeHook<{
  erasedAt?: null | string
  id: number | string
}> = async ({ data, operation, originalDoc, req }) => {
  if (operation !== 'update' || !originalDoc) return data
  if (!data.erasedAt || originalDoc.erasedAt) return data
  throwOnBulkErrors(
    await req.payload.delete({
      collection: ADDRESSES_SLUG,
      overrideAccess: true,
      req,
      where: { customer: { equals: originalDoc.id } },
    }),
  )
  // For the erasure's journal entry, which names only what was done.
  ;((req.context.erasedAlso ??= []) as string[]).push(
    "the store's saved addresses deleted",
  )
  return data
}

/**
 * The store's part of the users collection: the reverse join the plugin's
 * checkout reads to find a signed-in customer's cart, which the plugin
 * leaves to the project to define, without which authenticated checkout
 * finds no cart and fails silently; and `eraseAddressBook`. The store
 * plugin runs after the profile plugin, whose fields come first.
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
          hooks: {
            ...collection.hooks,
            beforeChange: [
              ...(collection.hooks?.beforeChange ?? []),
              eraseAddressBook,
            ],
          },
          fields: [
            ...collection.fields,
            {
              name: 'cart',
              type: 'join',
              collection: CARTS_SLUG,
              on: 'customer',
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
