import { postJson, type Outcome } from '@pravahaone/shared'

/**
 * Finishes the account a provider made, for the person who holds its
 * session. `acceptedTerms` is the tick beside the terms: without it the
 * server refuses, as it refuses a sign-up.
 */
export const finishJoining = (
  acceptedTerms: boolean,
): Promise<Outcome<unknown>> =>
  postJson('/auth/join/finish', 'POST', { acceptedTerms })

/**
 * Deletes the unfinished account a provider made and ends its session, so
 * its owner can sign in to another account.
 */
export const discardJoining = (): Promise<Outcome<unknown>> =>
  postJson('/auth/join/discard', 'POST', {})
