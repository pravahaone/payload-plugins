import {
  createLinkKey,
  verifyLinkKey,
  type LinkSecrets,
} from '@pravahaone/shared/payload'

/**
 * The label under which a visitor's stay link key signs the stay's id, so the
 * id alone, in an address bar or a coordinator's note, never opens the stay.
 */
const STAY_LINK = 'pravaha:reservation-stay-link:v1'

/**
 * Computes the key a link to this stay carries. `secret` is the Payload
 * instance's.
 */
export const computeStayLinkKey = (secret: string, stayId: number | string) =>
  createLinkKey(secret, STAY_LINK, stayId)

/**
 * Returns whether `key` is the one this server makes for the stay, under
 * Payload's current secret or one it keeps from before a rotation.
 */
export const verifyStayLinkKey = (
  secrets: LinkSecrets,
  stayId: number | string,
  key: unknown,
) => verifyLinkKey(secrets, STAY_LINK, stayId, key)
