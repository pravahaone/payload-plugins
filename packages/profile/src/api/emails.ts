import type { PendingEmailLink } from '@pravahaone/payload-profile/types'
import { docsOf, send, type Outcome } from '@pravahaone/shared'

import { recentlySignedIn } from './sign-in-again'

/**
 * The addresses added to the account and waiting for their link; none
 * where the server did not answer. The verified ones are the signed-in
 * user's document's own (`useCurrentUser`).
 */
export const pendingEmailsOf = async (
  userId: number | string,
): Promise<PendingEmailLink[]> =>
  (await docsOf<PendingEmailLink>(
    `/pending-email-links?where[owner][equals]=${encodeURIComponent(String(userId))}&limit=50&depth=0`,
  )) ?? []

/**
 * Add a secondary address: a link is mailed to it. The answer never says
 * whether the address was free; a 429 says the account asked for one within
 * the minute, with `retryAfterMs` in the refusal.
 */
export const requestAddEmail = (newEmail: string): Promise<Outcome<unknown>> =>
  recentlySignedIn(send('/users/request-add-email', 'POST', { newEmail }))

/**
 * What the link mailed to an added address would do, before it is
 * confirmed: the address, and who asked, their own address masked.
 */
export const previewAddEmail = (
  token: string,
): Promise<Outcome<{ email: string; requester: string }>> =>
  send('/users/preview-add-email', 'POST', { token })

/** Confirm an added address from the link mailed to it. */
export const confirmAddEmail = (
  token: string,
): Promise<Outcome<{ alreadyAdded?: boolean }>> =>
  send('/users/confirm-add-email', 'POST', { token })

/** Make a verified address the primary one; the account's password confirms it, where it has one. */
export const promoteEmail = (
  address: string,
  password?: string,
): Promise<Outcome<unknown>> =>
  recentlySignedIn(send('/users/promote-email', 'POST', { address, password }))

/** Remove a secondary address. */
export const removeEmail = (address: string): Promise<Outcome<unknown>> =>
  recentlySignedIn(send('/users/remove-email', 'POST', { address }))

/** Withdraw an address added and not yet confirmed. */
export const cancelAddEmail = (address: string): Promise<Outcome<unknown>> =>
  send('/users/cancel-add-email', 'POST', { address })

/** Undo a change of primary address from the link mailed to the old one. */
export const revertEmail = (
  token: string,
): Promise<Outcome<{ alreadyReverted?: boolean }>> =>
  send('/users/revert-email', 'POST', { token })
