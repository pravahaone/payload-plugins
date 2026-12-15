import { fetchJson, postJson, type Outcome } from '@pravahaone/shared'

import { requireRecentSignIn } from './recent-sign-in-required'

/** One kind of record a member would lose with their account. */
export type DeletionImpactRow = {
  collection: string
  count: number
  field: string
  label?: string
}

/**
 * Proof that the person at the keyboard is the account holder: the
 * password, and a second factor, where the account has each.
 */
export type StepUp = {
  code?: string
  method?: 'backup' | 'otp' | 'totp'
  password?: string
}

/** Returns what closing the account would remove; `[]` if the server fails. */
export const fetchDeletionImpact = async (): Promise<DeletionImpactRow[]> =>
  (
    await fetchJson<{ counts?: DeletionImpactRow[] }>(
      '/users/account-deletion-impact',
    )
  )?.counts ?? []

/** Asks to close the account, proven by `stepUp`; emails a link to confirm. */
export const requestAccountDeletion = (
  stepUp: StepUp,
): Promise<Outcome<unknown>> =>
  requireRecentSignIn(
    postJson('/users/request-account-deletion', 'POST', stepUp),
  )

/** Withdraws a request to close the account. */
export const cancelAccountDeletion = (): Promise<Outcome<unknown>> =>
  postJson('/users/cancel-account-deletion', 'POST')

/** Closes the account from the link mailed to confirm it. */
export const confirmAccountDeletion = (
  token: string,
): Promise<Outcome<{ alreadyClosed?: boolean }>> =>
  postJson('/users/confirm-account-deletion', 'POST', { token })
