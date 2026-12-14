import { send, type Outcome } from '@pravahaone/shared'

import { recentlySignedIn } from './sign-in-again'

/** Makes a verified phone the account's primary one. */
export const promotePhone = (number: string): Promise<Outcome<unknown>> =>
  recentlySignedIn(send('/users/promote-phone', 'POST', { number }))

/** The answer to sending a code: whether the number was verified already. */
export type PhoneCodeSent = { alreadyVerified?: boolean }

/**
 * Texts a verification code to one of the account's phones. Refused while a
 * code was sent too recently, with `retryAfterMs` at `errors[0].data`.
 */
export const requestPhoneVerification = (
  number: string,
): Promise<Outcome<PhoneCodeSent>> =>
  send('/users/request-phone-verification', 'POST', { number })

/** Verifies a phone with the code texted to it; it may become the primary. */
export const verifyPhone = (
  number: string,
  code: string,
): Promise<Outcome<{ becamePrimary?: boolean }>> =>
  send('/users/verify-phone', 'POST', { code, number })
