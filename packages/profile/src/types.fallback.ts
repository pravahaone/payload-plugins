/*
 * The profile module's documents where the site has generated no types: the
 * fallback `ResolveDocument` (`./types.ts`) stands in with. They are the module's own
 * shape (what `pnpm generate:types` writes for the dev config), with ids
 * widened to `number | string`, since a site chooses its id type, the
 * timezone and country literals collapsed to the plugin's own types. The
 * auth collection is carried whole: this module owns it, and the modules
 * that read a corner of it type that corner themselves. A field the
 * module's own code reads that is missing here fails
 * `check:types:untyped`. Derived by
 * `tools/scripts/fallback-types.mjs` from
 * `scripts/fallback-types.config.mjs`, never edited by hand;
 * `check:types:fallback` says when it is stale.
 *
 * Types only: nothing here runs, and nothing here imports a file that does.
 */
import type { CountryCode } from '@pravahaone/payload-fields/address'

export interface UserUntyped {
  id: number | string
  publicId?: string | null
  name?: string | null
  preferredLocale?: string | null
  timezone?: string | null
  deviceTimezone?: string | null
  localeResetFrom?: string | null
  twoFactorOtpChannel?: ('email' | 'sms') | null
  email: string
  emailVerified?: boolean | null
  twoFactorEnabled?: boolean | null
  joinUnfinished?: boolean | null
  twoFactorResetAt?: string | null
  twoFactorResetTokenHash?: string | null
  phoneNumber?: string | null
  phoneNumberVerified?: boolean | null
  image?: string | null
  givenName?: string | null
  familyName?: string | null
  honorificPrefix?: ('mr' | 'mrs' | 'ms' | 'dr' | 'rev' | 'prof') | null
  additionalName?: string | null
  honorificSuffix?: ('jr' | 'sr' | 'phd') | null
  pronouns?: ('he-him' | 'she-her' | 'they-them') | null
  gender?: ('female' | 'male' | 'other' | 'prefer-not-to-say') | null
  termsAcceptedVersion?: string | null
  termsAcceptedAt?: string | null
  termsAcceptedVersionId?: string | null
  termsAcceptedLocale?: string | null
  termsAcceptedMinimumAge?: number | null
  birthdate?: string | null
  minorRestrictedAt?: string | null
  relationships?:
    | {
        type:
          | 'spouse'
          | 'parent'
          | 'children'
          | 'sibling'
          | 'relatedTo'
          | 'colleague'
          | 'knows'
          | 'handles-affairs'
          | 'affairs-handled-by'
        relatedUser: number | string | UserUntyped
        note?: string | null
        id?: string | null
      }[]
    | null
  relationshipInvitations?:
    | {
        type: 'spouse' | 'parent' | 'children' | 'sibling' | 'relatedTo'
        email?: string | null
        tokenHash?: string | null
        invitedAt: string
        expiresAt: string
        id?: string | null
      }[]
    | null
  memorializedAt?: string | null
  deathDate?: string | null
  erasedAt?: string | null
  deletionRequestedAt?: string | null
  deletionTokenHash?: string | null
  deletionTokenExpiresAt?: string | null
  stepUpAttempts?: number | null
  stepUpLockUntil?: string | null
  emails?:
    | {
        address: string
        isPrimary?: boolean | null
        provider?: ('google' | 'apple') | null
        linkedAccountId?: string | null
        isPrivateRelay?: boolean | null
        revertTokenHash?: string | null
        revertTokenExpiresAt?: string | null
        id?: string | null
      }[]
    | null
  addresses?:
    | {
        label?: string | null
        streetAddress?: string | null
        extendedAddress?: string | null
        dependentLocality?: string | null
        locality?: string | null
        region?: string | null
        postalCode?: string | null
        country?: CountryCode | null
        isPrimary?: boolean | null
        appleMapsAuid?: string | null
        googleMapsPlaceId?: string | null
        openStreetMapId?: string | null
        latitude?: number | null
        longitude?: number | null
        addressValidationStatus?: string | null
        addressValidationCheckedAt?: string | null
        id?: string | null
      }[]
    | null
  phones?:
    | {
        label?: string | null
        number: string
        country?: string | null
        ext?: string | null
        nationalNumber?: string | null
        isPrimary?: boolean | null
        verified?: boolean | null
        verifiedAt?: string | null
        verificationRequestedAt?: string | null
        smsConsent?: {
          agreed?: boolean | null
          agreedAt?: string | null
          locale?: string | null
          words?: string | null
        }
        id?: string | null
      }[]
    | null
  createdBy?: {
    relationTo: 'users'
    value: number | string | UserUntyped
  } | null
  updatedBy?: {
    relationTo: 'users'
    value: number | string | UserUntyped
  } | null
  updatedAt: string
  createdAt: string
  deletedAt?: string | null
  collection: 'users'
}
export interface PendingEmailLinkUntyped {
  id: number | string
  address: string
  owner: number | string | UserUntyped
  tokenHash: string
  tokenExpiresAt: string
  updatedAt: string
  createdAt: string
}
export interface UserDocumentUntyped {
  id: number | string
  owner: number | string | UserUntyped
  title: string
  description?: string | null
  category?: ('general' | 'tax-receipt') | null
  createdBy?: {
    relationTo: 'users'
    value: number | string | UserUntyped
  } | null
  updatedBy?: {
    relationTo: 'users'
    value: number | string | UserUntyped
  } | null
  updatedAt: string
  createdAt: string
  url?: string | null
  thumbnailURL?: string | null
  filename?: string | null
  mimeType?: string | null
  filesize?: number | null
  width?: number | null
  height?: number | null
  _stored?: boolean | null
  _transforms?: Record<string, unknown> | null
  original?: {
    filename?: string | null
    url?: string | null
    mimeType?: string | null
    filesize?: number | null
    width?: number | null
    height?: number | null
    prefix?: string | null
    _objectKey?: string | null
    _stored?: boolean | null
  }
  focalX?: number | null
  focalY?: number | null
}
export interface UserJournalUntyped {
  id: number | string
  user: number | string | UserUntyped
  event:
    | 'closure-requested'
    | 'closed'
    | 'restored'
    | 'erasure-requested'
    | 'erasure-warned'
    | 'erased'
    | 'email-changed'
    | 'email-added'
    | 'phone-verified'
    | 'phone-changed'
    | 'roles-changed'
    | 'relationship-changed'
    | 'memorialized'
    | 'records-reassigned'
    | 'age-restricted'
    | 'age-restriction-lifted'
    | 'age-refused'
    | 'sar-answered'
    | 'terms-accepted'
    | 'sms-consent-given'
    | 'sms-consent-ended'
    | 'tiers-changed'
    | 'two-factor-reset'
    | 'other'
  detail?: string | null
  createdBy?: {
    relationTo: 'users'
    value: number | string | UserUntyped
  } | null
  detailErased?: boolean | null
  updatedBy?: {
    relationTo: 'users'
    value: number | string | UserUntyped
  } | null
  updatedAt: string
  createdAt: string
}
export interface UserMergeRequestUntyped {
  id: number | string
  survivor?: (number | string | null) | UserUntyped
  loser?: (number | string | null) | UserUntyped
  survivorEmailSnapshot: string
  loserEmailSnapshot: string
  status: 'pending' | 'confirmed' | 'completed' | 'cancelled' | 'expired'
  memberStarted?: boolean | null
  createdBy?: {
    relationTo: 'users'
    value: number | string | UserUntyped
  } | null
  note?: string | null
  survivorTokenHash?: string | null
  survivorTokenExpiresAt?: string | null
  survivorConfirmedAt?: string | null
  loserTokenHash?: string | null
  loserTokenExpiresAt?: string | null
  loserConfirmedAt?: string | null
  completedAt?: string | null
  cancelledAt?: string | null
  updatedBy?: {
    relationTo: 'users'
    value: number | string | UserUntyped
  } | null
  updatedAt: string
  createdAt: string
}
export interface UserNoteUntyped {
  id: number | string
  user: number | string | UserUntyped
  body: string
  visibleToSubject?: boolean | null
  createdBy?: {
    relationTo: 'users'
    value: number | string | UserUntyped
  } | null
  updatedBy?: {
    relationTo: 'users'
    value: number | string | UserUntyped
  } | null
  updatedAt: string
  createdAt: string
}
