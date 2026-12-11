// What the store module reads of its dev config's generated types, for
// `tools/scripts/fallback-types.mjs` to derive `src/types.fallback.ts` from: the ecommerce plugin's eight collections as the module
// shapes them, its own three and its global, and the corner of the site's auth
// collection it reads: a customer's name, email, language, public id,
// processor customer and the cart join. A location and an upload are the
// location and content modules', optional peers, so each is the few fields
// read of one, written here. `OrderStatus` is the plugin's own
// definition an order's status is typed by.

const config = {
  order: [
    'OrderStatus',
    'User',
    'Product',
    'Variant',
    'VariantType',
    'VariantOption',
    'Category',
    'ProductCollection',
    'Cart',
    'Order',
    'Transaction',
    'Coupon',
    'StoreSetting',
  ],
  related:
    'User|Media|Location|PaymentReport|Product|Variant|VariantType|VariantOption|Category|ProductCollection|Cart|Order|Transaction|Coupon',
  pick: {
    User: [
      'name',
      'givenName',
      'familyName',
      'addresses',
      'email',
      'preferredLocale',
      'publicId',
      'stripeCustomerId',
      'cart',
    ],
  },
  header: `/*
 * The store module's documents where the site has generated no types: the
 * fallbacks \`ResolveDocument\` and \`ResolveGlobal\` (\`./types.ts\`)
 * stand in with. They are the
 * module's own shape (what \`pnpm generate:types\` writes for the dev
 * config), with ids widened to \`number | string\`, since a site chooses its
 * id type, the auth collection reduced to what the module reads of it, the
 * payment module's documents its own types, and a location and an upload
 * the few fields read of one. A field the module's own code reads
 * that is missing here fails
 * \`check:types:untyped\`, so this file is kept to what is read; a field
 * nothing reads may stay.
 * Derived by \`tools/scripts/fallback-types.mjs\` from
 * \`scripts/fallback-types.config.mjs\`, never edited by hand;
 * \`check:types:fallback\` says when it is stale.
 *
 * Types only: nothing here runs, and nothing here imports a file that does.
 */
import type { SerializedEditorState } from '@payloadcms/richtext-lexical/lexical'

import type { PaymentReport } from '@pravahaone/payload-payment/types'

/** A rich-text field's value, whatever nodes its editor allows. */
export type RichText = SerializedEditorState

/** An upload of the site's, as Payload keeps one and this module reads it. */
export interface Media {
  id: number | string
  alt?: string | null
  url?: string | null
  updatedAt: string
  createdAt: string
}

/** A location of the location module, an optional peer, as far as this module reads one. */
export interface Location {
  id: number | string
  active?: boolean | null
  address?: { country?: string | null; state?: string | null } | null
  name: string
  offersPickup?: boolean | null
  slug?: string | null
}

`,
}

export default config
