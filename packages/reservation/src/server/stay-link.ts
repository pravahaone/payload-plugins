import {
  createLinkKey,
  verifyLinkKey,
  type LinkSecrets,
} from '@pravahaone/shared/payload'

/**
 * A visitor's stay is opened by a link whose key signs the stay's id under
 * this label: the id alone, in a URL bar or a
 * coordinator's note, never makes one.
 */
const STAY_LINK = 'pravaha:reservation-stay-link:v1'

/** The key a link to this stay carries. `secret` is the Payload instance's. */
export const stayLinkKey = (secret: string, stayId: number | string) =>
  createLinkKey(secret, STAY_LINK, stayId)

/**
 * Whether `key` is the one this server makes for the stay, under Payload's
 * current secret or one it keeps from before a rotation.
 */
export const verifyStayLinkKey = (
  secrets: LinkSecrets,
  stayId: number | string,
  key: unknown,
) => verifyLinkKey(secrets, STAY_LINK, stayId, key)
