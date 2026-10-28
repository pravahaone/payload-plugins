import { read, send, type Outcome } from '@pravahaone/shared'

import { recentlySignedIn } from './sign-in-again'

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
export const deletionImpact = async (): Promise<DeletionImpactRow[]> =>
  (
    await read<{ counts?: DeletionImpactRow[] }>(
      '/users/account-deletion-impact',
    )
  )?.counts ?? []

/** Ask to close the account, proven by `stepUp`; a link to confirm is mailed. */
export const requestAccountDeletion = (
  stepUp: StepUp,
): Promise<Outcome<unknown>> =>
  recentlySignedIn(send('/users/request-account-deletion', 'POST', stepUp))

/** Withdraw a request to close the account. */
export const cancelAccountDeletion = (): Promise<Outcome<unknown>> =>
  send('/users/cancel-account-deletion', 'POST')

/** Close the account from the link mailed to confirm it. */
export const confirmAccountDeletion = (
  token: string,
): Promise<Outcome<{ alreadyClosed?: boolean }>> =>
  send('/users/confirm-account-deletion', 'POST', { token })
