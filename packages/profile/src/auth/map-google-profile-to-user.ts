import type { GoogleProfile } from 'better-auth/social-providers'

import type { BasePayload } from 'payload'

import { mapVerifiedEmailToClaimPrimary } from './social-secondary-email-linking'

/**
 * `google.mapProfileToUser` - see `social-secondary-email-linking.ts` for the
 * full mechanism and reasoning (shared with `map-apple-profile-to-user.ts`).
 * This file only extracts Google's own verified-email shape.
 */
export const mapGoogleProfileToUser =
  (getPayload: () => BasePayload) => (profile: GoogleProfile) =>
    mapVerifiedEmailToClaimPrimary(
      profile.email,
      profile.email_verified,
      getPayload(),
    )
