import type { ResolveDocument } from '@pravahaone/shared/payload'

import type {
  CartUntyped,
  CategoryUntyped,
  CouponUntyped,
  Location as LocationUntyped,
  Media as MediaUntyped,
  OrderUntyped,
  ProductCollectionUntyped,
  ProductUntyped,
  TransactionUntyped,
  UserUntyped,
  VariantOptionUntyped,
  VariantTypeUntyped,
  VariantUntyped,
} from './types.fallback'

/**
 * A product as the app's generated types describe it, with whatever its
 * other plugins add, or the plugin's own type where the app has generated
 * none.
 */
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
export type ProductCollection = ResolveDocument<
  'product-collections',
  ProductCollectionUntyped
>
export type Category = ResolveDocument<'categories', CategoryUntyped>
export type Coupon = ResolveDocument<'coupons', CouponUntyped>
/** A document of the app's upload collection, `media`. */
export type Media = ResolveDocument<'media', MediaUntyped>
/**
 * An account of the app's auth collection, as the plugin reads a customer:
 * the name, email, language, addresses and phones, Stripe customer, public id
 * and cart.
 */
export type User = ResolveDocument<'users', UserUntyped>

/**
 * A location of the location plugin, with the field this plugin adds: whether
 * orders may be collected there.
 */
export type StoreLocation = ResolveDocument<'locations', LocationUntyped> & {
  offersPickup?: boolean | null
}

/** A location an order may be collected at, as the checkout offers it. */
export type PickupLocation = { id: string; name: string }
