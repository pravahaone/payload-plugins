import {
  createLinkKey,
  verifyLinkKey,
  type LinkSecrets,
} from '@pravahaone/shared/payload'

/**
 * A guest's order is opened by a link whose key signs the order's id under
 * this label: the id alone, in a receipt or a URL
 * bar, never makes one.
 */
const ORDER_LINK = 'pravaha:store-order-link:v1'

/** The key a link to this order carries. `secret` is the Payload instance's. */
export const orderLinkKey = (secret: string, orderId: number | string) =>
  createLinkKey(secret, ORDER_LINK, orderId)

/**
 * Whether `key` is the one this server makes for the order, under
 * Payload's current secret or one it keeps from before a rotation.
 */
export const verifyOrderLinkKey = (
  secrets: LinkSecrets,
  orderId: number | string,
  key: unknown,
) => verifyLinkKey(secrets, ORDER_LINK, orderId, key)
