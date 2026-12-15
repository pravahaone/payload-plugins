// The ecommerce plugin's collection slugs, kept as it names them: an app's
// generated types, seed and queries spell them this way.
export const PRODUCTS_SLUG = 'products' as const
export const VARIANTS_SLUG = 'variants' as const
export const VARIANT_TYPES_SLUG = 'variantTypes' as const
export const VARIANT_OPTIONS_SLUG = 'variantOptions' as const
export const CARTS_SLUG = 'carts' as const
export const ORDERS_SLUG = 'orders' as const
export const TRANSACTIONS_SLUG = 'transactions' as const

/** The plugin's product collections: flat groups for merchandising. */
export const PRODUCT_COLLECTIONS_SLUG = 'product-collections' as const

/** The plugin's coupons. */
export const COUPONS_SLUG = 'coupons' as const

/**
 * The location plugin's collection, read by its slug and never imported: the
 * plugin reads it where the app has it.
 */
export const LOCATIONS_SLUG = 'locations' as const

/** The store's nested taxonomy of products. */
export const CATEGORIES_SLUG = 'categories' as const
