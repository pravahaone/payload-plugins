/*
 * Document types of the store module, resolved through Payload's
 * `GeneratedTypes` augmentation rather than a generated file of this
 * package: a site's `payload-types.ts` describes these collections
 * with whatever its other modules add, and the module's code must accept
 * exactly that shape. Inside this package, `dev/payload-types.ts` provides
 * the augmentation; in a site, its own generated types do; in a site
 * that has generated none, the fallbacks in `types.fallback.ts` stand in
 * (`ResolveDocument` and `ResolveGlobal`, below).
 *
 * Types only: nothing here runs, and nothing here imports a file that does.
 */
import type { GeneratedTypes } from 'payload'

import type {
  AddressUntyped,
  CartUntyped,
  CategoryUntyped,
  CouponUntyped,
  Location as LocationUntyped,
  Media as MediaUntyped,
  OrderUntyped,
  ProductCollectionUntyped,
  ProductUntyped,
  StoreSettingUntyped,
  TransactionUntyped,
  UserUntyped,
  VariantOptionUntyped,
  VariantTypeUntyped,
  VariantUntyped,
} from './types.fallback'

/** The site's generated type for a collection, or the module's fallback where it has none. */
type ResolveDocument<Slug extends string, Fallback> = GeneratedTypes extends {
  collections: { [K in Slug]: infer Doc }
}
  ? Doc
  : Fallback

/** The site's generated type for a global, or the module's fallback where it has none. */
type ResolveGlobal<Slug extends string, Fallback> = GeneratedTypes extends {
  globals: { [K in Slug]: infer Doc }
}
  ? Doc
  : Fallback

export type Product = ResolveDocument<'products', ProductUntyped>
export type Variant = ResolveDocument<'variants', VariantUntyped>
export type VariantType = ResolveDocument<'variantTypes', VariantTypeUntyped>
export type VariantOption = ResolveDocument<
  'variantOptions',
  VariantOptionUntyped
>
export type Cart = ResolveDocument<'carts', CartUntyped>
export type Order = ResolveDocument<'orders', OrderUntyped>
export type Transaction = ResolveDocument<'transactions', TransactionUntyped>
export type Address = ResolveDocument<'addresses', AddressUntyped>
export type ProductCollection = ResolveDocument<
  'product-collections',
  ProductCollectionUntyped
>
export type Category = ResolveDocument<'categories', CategoryUntyped>
export type Coupon = ResolveDocument<'coupons', CouponUntyped>
export type StoreSettings = ResolveGlobal<'store-settings', StoreSettingUntyped>
/** The site's upload collection, `media`, or the module's fallback where it has no generated types. */
export type Media = ResolveDocument<'media', MediaUntyped>
/** The site's auth collection, as the module reads a customer: the name, the email, the language, the addresses and phones, the processor's customer, the public id, the cart. */
export type User = ResolveDocument<'users', UserUntyped>

/** A location as this module extends it: whether orders may be collected there, added to the location module's collection. */
export type StoreLocation = ResolveDocument<'locations', LocationUntyped> & {
  offersPickup?: boolean | null
}

/** A location an order may be collected at, as the checkout offers it. */
export type PickupLocation = { id: string; name: string }
