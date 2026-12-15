import type { AppleProfile } from 'better-auth/social-providers'

import type { BasePayload } from 'payload'

import { mapVerifiedEmailToClaimPrimary } from './map-verified-email-to-claim-primary'

/**
 * Returns Better Auth's `apple.mapProfileToUser`, which reads Apple's
 * verified address and passes it to `mapVerifiedEmailToClaimPrimary`.
 * Apple's `email_verified` is true on every authorization, for a real, an
 * iCloud or a Hide My Email address, and may come as the string `"true"`, so
 * it is coerced as Better Auth's own parsing does. A Hide My Email address
 * verified as a secondary resolves like any other.
 */
export const mapAppleProfileToUser =
  (getPayload: () => BasePayload) => (profile: AppleProfile) =>
    mapVerifiedEmailToClaimPrimary(
      profile.email,
      profile.email_verified === true || profile.email_verified === 'true',
      getPayload(),
    )
