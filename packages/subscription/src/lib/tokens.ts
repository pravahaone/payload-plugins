import { confirmationExpiry, createToken } from '@pravahaone/shared/payload'

export { createToken, confirmationExpiry }

/**
 * How soon a repeat request for the same address is treated as a resend of
 * an in-flight one rather than a new one. Shared by the anonymous subscribe
 * endpoint and the authenticated preference center, which both write a
 * `pending` row and mail a confirmation link. Not a token lifetime: a
 * "don't re-mail the same person for clicking twice" cooldown, short
 * enough not to delay a genuine second attempt.
 */
const RESUBSCRIBE_COOLDOWN_MS = 1000 * 60 * 5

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
