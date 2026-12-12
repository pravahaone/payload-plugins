import {
  confirmationExpiry,
  createLinkKey,
  createToken,
  hashToken,
  verifyLinkKey,
  type LinkSecrets,
} from '@pravahaone/shared/payload'

export { createToken, confirmationExpiry, hashToken }

const UNSUBSCRIBE_LINK = 'pravaha:subscription-unsubscribe:v1'

/** An unsubscribe link's token: the subscriber's id signed with the Payload secret, made again for every mail and never stored. */
export const unsubscribeToken = (secret: string, id: number | string) =>
  `${id}.${createLinkKey(secret, UNSUBSCRIBE_LINK, id)}`

/**
 * The subscriber id an unsubscribe token signs, or undefined when it is not
 * one this server made under Payload's current or a previous secret.
 */
export const subscriberOfUnsubscribeToken = (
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
 * How soon a repeat request for the same address is treated as a resend of
 * an in-flight one rather than a new one. Shared by the anonymous subscribe
 * endpoint and the authenticated preference center, which both write a
 * `pending` row and mail a confirmation link. Not a token lifetime: at
 * most one confirmation mail an hour to an address, however often a form
 * names it, so the form cannot be used to flood a stranger's mailbox.
 */
const RESUBSCRIBE_COOLDOWN_MS = 1000 * 60 * 60

/**
 * The most recent `requestedAt` across a user's subscription rows, as an
 * epoch millisecond, or `0` when there are none.
 */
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

/** Whether a request now falls inside the cooldown after the latest one. */
export const withinResubscribeCooldown = (
  subscriptions: readonly { requestedAt?: string | null }[] | null | undefined,
  now = Date.now(),
): boolean => {
  const last = lastRequestedAtMs(subscriptions)
  return last > 0 && now - last < RESUBSCRIBE_COOLDOWN_MS
}
