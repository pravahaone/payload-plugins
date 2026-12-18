'use client'

import type { User } from '@pravahaone/payload-profile/types'

import { getEnrollmentEligibility } from '../../lib/enrollment-eligibility'
import { useSignInMethods } from './queries'

/**
 * Returns whether this person may enroll a second factor or a passkey right
 * now: what the two-factor section and the profile-enrichment nudge both ask,
 * from the one read of the account's providers and passkeys.
 * `getEnrollmentEligibility` in `lib` holds the rule: a verified address.
 *
 * Read from Better Auth rather than the Payload document: linked accounts
 * and passkeys live in Better Auth's own tables, and a change the library's
 * cards make to either reads them again.
 *
 * Takes a nullable `user`, so a caller invokes it on every render, the ones
 * before the session has loaded included; the eligibility is `null` until
 * there is a member and an answer. `signIn` is the site's ways in, as the
 * page was given them.
 */
export const useEnrollmentEligibility = (
  user: null | undefined | User,
  signIn?: { passkey?: boolean; password?: boolean },
) => {
  const { accounts, passkeys } = useSignInMethods(user?.id)

  return {
    eligibility:
      user && accounts && passkeys
        ? getEnrollmentEligibility({
            accounts,
            emailVerified: Boolean(user.emailVerified),
            passkeyCount: passkeys.length,
            signIn,
          })
        : null,
  }
}
