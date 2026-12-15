/**
 * The path segment every store page sits under; its own page is the catalog.
 * A link field stores it with no locale; {@link buildStorePath} adds one.
 */
export const STORE_SEGMENT = 'store'

/** Returns the locale-prefixed path of the catalog or of a page beneath it. */
export const buildStorePath = (locale: string, subpath?: string): string =>
  subpath
    ? `/${locale}/${STORE_SEGMENT}/${subpath}`
    : `/${locale}/${STORE_SEGMENT}`

/** Returns the locale-prefixed path of a product's page. */
export const buildProductPath = (locale: string, slug: string): string =>
  buildStorePath(locale, `products/${slug}`)

/** Returns the locale-prefixed path of the checkout. */
export const buildCheckoutPath = (locale: string): string =>
  buildStorePath(locale, 'checkout')

/** Returns whether a locale-prefixed path is `/<locale>/store` or under it. */
export const isStorePath = (pathname: string | null | undefined): boolean =>
  pathname?.split('/')[2] === STORE_SEGMENT

/** The path of the account page that lists the customer's orders. */
export const ORDERS_PATH = '/account/orders'

/** Returns the locale-prefixed orders path, naming the order just placed. */
export const buildOrdersPath = (
  locale: string,
  placed?: number | string,
): string =>
  placed
    ? `/${locale}${ORDERS_PATH}?placed=${encodeURIComponent(String(placed))}`
    : `/${locale}${ORDERS_PATH}`

/** Returns the locale-prefixed path of a guest's order, with its link's key. */
export const buildGuestOrderPath = (
  locale: string,
  orderId: number | string,
  key: string,
): string =>
  `${buildStorePath(locale, `orders/${encodeURIComponent(String(orderId))}`)}?key=${encodeURIComponent(key)}`

/** The paths of the plugin's pages and all under them; the app mounts each. */
export const STORE_PATHS = [`/${STORE_SEGMENT}`, ORDERS_PATH] as const
