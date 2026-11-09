/**
 * The site segment every store page hangs beneath, the catalog its
 * landing page; alone, with no locale, it is what a link field stores, and
 * `storePath()` is the locale-prefixed path.
 */
export const STORE_SEGMENT = 'store'

/** The locale-prefixed path of a store page: the catalog, or a subpath beneath it. */
export const storePath = (locale: string, subpath?: string): string =>
  subpath
    ? `/${locale}/${STORE_SEGMENT}/${subpath}`
    : `/${locale}/${STORE_SEGMENT}`

/** The locale-prefixed path of a product's page. */
export const productPath = (locale: string, slug: string): string =>
  storePath(locale, `products/${slug}`)

/** The locale-prefixed path of the checkout. */
export const checkoutPath = (locale: string): string =>
  storePath(locale, 'checkout')

/** Whether a locale-prefixed pathname is inside the store: `/en/store`, `/en/store/checkout`, never `/en/storefront`. */
export const isStorePath = (pathname: string | null | undefined): boolean =>
  pathname?.split('/')[2] === STORE_SEGMENT

/** The account section that lists the customer's orders; the app mounts a page at it. */
export const ORDERS_PATH = '/account/orders'

/** The locale-prefixed path of the customer's orders, naming the order just placed when there is one. */
export const ordersPath = (locale: string, placed?: number | string): string =>
  placed
    ? `/${locale}${ORDERS_PATH}?placed=${encodeURIComponent(String(placed))}`
    : `/${locale}${ORDERS_PATH}`

/** The locale-prefixed path of a guest's order, opened by its link's key. */
export const guestOrderPath = (
  locale: string,
  orderId: number | string,
  key: string,
): string =>
  `${storePath(locale, `orders/${encodeURIComponent(String(orderId))}`)}?key=${encodeURIComponent(key)}`

/** The site paths the module's pages occupy, everything beneath each included; the app mounts a page at each. */
export const STORE_PATHS = [`/${STORE_SEGMENT}`, ORDERS_PATH] as const
