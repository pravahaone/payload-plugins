import type { AppleProfile } from 'better-auth/social-providers'

import type { BasePayload } from 'payload'

import { mapVerifiedEmailToClaimPrimary } from './social-secondary-email-linking'

/**
 * `apple.mapProfileToUser`. See `social-secondary-email-linking.ts` for the
 * full mechanism and reasoning (shared with `mapGoogleProfileToUser`). This
 * file only extracts Apple's own verified-email shape.
 *
 * Apple's `email_verified` is `true` on every authorization, unconditionally:
 * there is no "unverified Apple email" case, for a real address, an
 * icloud.com address, or a Hide My Email relay address alike. It is typed
 * `true | "true"` (Apple sometimes sends the string form), so it is coerced
 * the same way the provider's own parsing does.
 *
 * A Hide My Email relay address is not special-cased: if one was ever added
 * and verified as a secondary (unusual, but not excluded by `users.emails`'
 * own rules), this resolves it exactly like any other verified address,
 * through the same mechanism as Google.
 */
export const mapAppleProfileToUser =
  (getPayload: () => BasePayload) => (profile: AppleProfile) =>
    mapVerifiedEmailToClaimPrimary(
      profile.email,
      profile.email_verified === true || profile.email_verified === 'true',
      getPayload(),
    )
