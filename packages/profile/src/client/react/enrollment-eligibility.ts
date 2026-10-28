'use client'

import { getEnrollmentEligibility } from '@pravahaone/payload-profile/lib'
import type { User } from '@pravahaone/payload-profile/types'

import { useSignInMethods } from './queries'

/**
 * Returns whether this person may enroll a second factor or a passkey right
 * now: what the two-factor section and the profile-enrichment nudge both ask,
 * from the one read of the account's providers and passkeys.
 * `getEnrollmentEligibility` in `lib` holds the rule: magic link and email
 * code are not a qualifying first factor; a password, a social account or
 * an existing passkey are.
 *
 * Read from Better Auth rather than the Payload document: linked accounts
 * and passkeys live in Better Auth's own tables, and a change the library's
 * cards make to either reads them again.
 *
 * Takes a nullable `user`, so a caller invokes it on every render, the ones
 * before the session has loaded included; the eligibility is `null` until
 * there is a member and an answer.
 */
export const useEnrollmentEligibility = (user: null | undefined | User) => {
  const { accounts, passkeys } = useSignInMethods(user?.id)

  return {
    eligibility:
      user && accounts && passkeys
        ? getEnrollmentEligibility({
            accounts,
            emailVerified: Boolean(user.emailVerified),
            passkeyCount: passkeys.length,
          })
        : null,
  }
}
