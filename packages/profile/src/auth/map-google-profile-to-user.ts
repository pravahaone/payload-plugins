import type { GoogleProfile } from 'better-auth/social-providers'

import type { BasePayload } from 'payload'

import { mapVerifiedEmailToClaimPrimary } from './map-verified-email-to-claim-primary'

/**
 * Returns Better Auth's `google.mapProfileToUser`, which reads Google's
 * verified address and passes it to `mapVerifiedEmailToClaimPrimary`.
 */
export const mapGoogleProfileToUser =
  (getPayload: () => BasePayload) => (profile: GoogleProfile) =>
    mapVerifiedEmailToClaimPrimary(
      profile.email,
      profile.email_verified,
      getPayload(),
    )
