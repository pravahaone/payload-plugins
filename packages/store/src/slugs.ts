/*
 * The ecommerce plugin names its collections and the module keeps the
 * names: a site's generated types, its seed and its queries all
 * spell them this way.
 */
export const PRODUCTS_SLUG = 'products' as const
export const VARIANTS_SLUG = 'variants' as const
export const VARIANT_TYPES_SLUG = 'variantTypes' as const
export const VARIANT_OPTIONS_SLUG = 'variantOptions' as const
export const CARTS_SLUG = 'carts' as const
export const ORDERS_SLUG = 'orders' as const
export const TRANSACTIONS_SLUG = 'transactions' as const
export const ADDRESSES_SLUG = 'addresses' as const

/** The module's own flat merchandising groups. */
export const PRODUCT_COLLECTIONS_SLUG = 'product-collections' as const

/** The module's own coupons and its rules global. */
export const COUPONS_SLUG = 'coupons' as const
export const STORE_SETTINGS_SLUG = 'store-settings' as const

/**
 * The location module's places, named rather than imported: optional, read where the site has them.
 */
export const LOCATIONS_SLUG = 'locations' as const

/** The store's nested taxonomy of products. */
export const CATEGORIES_SLUG = 'categories' as const
