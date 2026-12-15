import {
  createLinkKey,
  verifyLinkKey,
  type LinkSecrets,
} from '@pravahaone/shared/payload'

/**
 * The label under which a guest's order link key signs the order's id: the
 * id alone, in a receipt or a URL bar, never opens the order.
 */
const ORDER_LINK = 'pravaha:store-order-link:v1'

/**
 * Returns the key a link to this order carries. `secret` is the Payload
 * instance's.
 */
export const computeOrderLinkKey = (secret: string, orderId: number | string) =>
  createLinkKey(secret, ORDER_LINK, orderId)

/**
 * Returns whether `key` is the one this server makes for the order, under
 * Payload's current secret or one it keeps from before a rotation.
 */
export const verifyOrderLinkKey = (
  secrets: LinkSecrets,
  orderId: number | string,
  key: unknown,
) => verifyLinkKey(secrets, ORDER_LINK, orderId, key)
