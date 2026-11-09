/**
 * TanStack Query hooks over the requests of the `api` entry, in the app's
 * query client and with no markup, for a React app to build its own store
 * pages on. The cart, the addresses and the payment are the ecommerce
 * plugin's `@payloadcms/plugin-ecommerce/client/react`, whose provider takes
 * the payment methods declared here.
 * @packageDocumentation
 */
export { STORE_PAYMENT_METHODS } from './payment-methods'
export { useCartQuote, useGuestOrder, useOrders } from './queries'
