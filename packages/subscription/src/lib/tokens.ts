import {
  getConfirmationExpiry,
  createLinkKey,
  createToken,
  hashToken,
  verifyLinkKey,
  type LinkSecrets,
} from '@pravahaone/shared/payload'

export { createToken, getConfirmationExpiry, hashToken }

const UNSUBSCRIBE_LINK = 'pravaha:subscription-unsubscribe:v1'

/**
 * Returns an unsubscribe link's token: the subscriber's id signed with the
 * Payload secret, made again for every mail and never stored.
 */
export const createUnsubscribeToken = (secret: string, id: number | string) =>
  `${id}.${createLinkKey(secret, UNSUBSCRIBE_LINK, id)}`

/**
 * Returns the subscriber id an unsubscribe token signs, or undefined when it
 * is not one this server made under Payload's current or a previous secret.
 */
export const parseUnsubscribeToken = (
  secrets: LinkSecrets,
  token: string,
): string | undefined => {
  const dot = token.lastIndexOf('.')
  if (dot < 1) return undefined
  const id = token.slice(0, dot)
  return verifyLinkKey(secrets, UNSUBSCRIBE_LINK, id, token.slice(dot + 1))
    ? id
    : undefined
}

/**
 * How long after the latest request for an address no tag is added and no
 * confirmation mailed, so a form cannot flood a stranger's mailbox.
 */
const RESUBSCRIBE_COOLDOWN_MS = 1000 * 60 * 60

/** Returns the latest `requestedAt` in epoch milliseconds, or `0` if none. */
const lastRequestedAtMs = (
  subscriptions: readonly { requestedAt?: string | null }[] | null | undefined,
): number =>
  (subscriptions ?? []).reduce<number>((latest, row) => {
    const requestedAtMs = row.requestedAt
      ? new Date(row.requestedAt).getTime()
      : NaN
    return Number.isFinite(requestedAtMs) && requestedAtMs > latest
      ? requestedAtMs
      : latest
  }, 0)

/** Returns whether a request at `now` falls within the cooldown. */
export const isInResubscribeCooldown = (
  subscriptions: readonly { requestedAt?: string | null }[] | null | undefined,
  now = Date.now(),
): boolean => {
  const last = lastRequestedAtMs(subscriptions)
  return last > 0 && now - last < RESUBSCRIBE_COOLDOWN_MS
}
