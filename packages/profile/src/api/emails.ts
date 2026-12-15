import type { PendingEmailLink } from '@pravahaone/payload-profile/types'
import { fetchDocuments, postJson, type Outcome } from '@pravahaone/shared'

import { requireRecentSignIn } from './recent-sign-in-required'

/**
 * Returns the added addresses waiting for their link (none where the server did
 * not answer); verified ones are on `useCurrentUser`.
 */
export const fetchPendingEmails = async (
  userId: number | string,
): Promise<PendingEmailLink[]> =>
  (await fetchDocuments<PendingEmailLink>(
    `/pending-email-links?where[owner][equals]=${encodeURIComponent(String(userId))}&limit=50&depth=0`,
  )) ?? []

/**
 * Adds a secondary address, mailing it a link. The answer never says whether it
 * was free; a 429 carries `retryAfterMs` at `errors[0].data`.
 */
export const requestAddEmail = (newEmail: string): Promise<Outcome<unknown>> =>
  requireRecentSignIn(
    postJson('/users/request-add-email', 'POST', { newEmail }),
  )

/** Returns the address an added address's link adds, and who asked, masked. */
export const fetchAddEmailPreview = (
  token: string,
): Promise<Outcome<{ email: string; requester: string }>> =>
  postJson('/users/preview-add-email', 'POST', { token })

/** Confirms an added address from the link mailed to it. */
export const confirmAddEmail = (
  token: string,
): Promise<Outcome<{ alreadyAdded?: boolean }>> =>
  postJson('/users/confirm-add-email', 'POST', { token })

/** Makes a verified address primary; the password confirms it, if any. */
export const promoteEmail = (
  address: string,
  password?: string,
): Promise<Outcome<unknown>> =>
  requireRecentSignIn(
    postJson('/users/promote-email', 'POST', { address, password }),
  )

/** Removes a secondary address. */
export const removeEmail = (address: string): Promise<Outcome<unknown>> =>
  requireRecentSignIn(postJson('/users/remove-email', 'POST', { address }))

/** Withdraws an address added and not yet confirmed. */
export const cancelAddEmail = (address: string): Promise<Outcome<unknown>> =>
  postJson('/users/cancel-add-email', 'POST', { address })

/** Undoes a change of primary address from the link mailed to the old one. */
export const revertEmail = (
  token: string,
): Promise<Outcome<{ alreadyReverted?: boolean }>> =>
  postJson('/users/revert-email', 'POST', { token })
