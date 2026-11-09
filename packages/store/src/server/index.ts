/**
 * Server functions of the store plugin that an app may call: the catalog
 * readers, the pricing of a cart, the fulfillment resolved against the
 * database and the recording of a paid order.
 * @packageDocumentation
 */
export { storeServer } from './catalog'
export type { PickupLocation } from '../types'
export { quoteCart, readStoreRules, resolveCoupon } from './quote'
export { resolveFulfillment, type FulfillmentRequest } from './fulfillment'
export { recordOrder } from '../payments/confirm'
export { orderNumberOf } from '../payments/lines'
