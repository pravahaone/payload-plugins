import type {
  CollectionConfig,
  Field,
  Plugin,
  TextFieldSingleValidation,
} from 'payload'
import {
  deepMergeWithCombinedArrays,
  fieldAffectsData,
  fieldIsPresentationalOnly,
} from 'payload/shared'

import type { AddressComponent } from '@pravahaone/payload-fields/address'
import { decodeDataURL } from '@pravahaone/payload-fields/data-url'
import {
  genderField,
  type GenderOption,
} from '@pravahaone/payload-fields/gender'
import type { HonorificOption } from '@pravahaone/payload-fields/name'
import {
  assertNoDeleteRefused,
  restrictAuthorshipToStaff,
} from '@pravahaone/shared/payload'

import {
  canManageCredentialsField,
  canReadUsersField,
  defaultUsersAccess,
} from '../access'
import { queueRecordClaims } from '../account/claim-records'
import { MAX_AVATAR_LENGTH } from '../auth/avatar-sources'
import type { TermsVersionSource } from '../auth/build-terms-acceptance'
import { getStrongSecondSteps } from '../auth/second-step'
import { sessionStrategy } from '../auth/session-strategy'
import { birthdateFields } from '../fields/birthdate'
import { addressesField, phonesField } from '../fields/contact-lists'
import { emailGroup, normalizeStoredEmail } from '../fields/email-group'
import { nameGroup } from '../fields/name-group'
import { relationshipInvitationsField } from '../fields/relationship-invitations'
import { relationshipsField } from '../fields/relationships'
import { recordTierChanges, tiersField } from '../fields/tiers'
import { isUploadedAvatar } from '../lib/avatar-src'
import { disableUiFields } from '../lib/disabled'
import { MAX_ADDRESSES, MAX_PHONE_NUMBERS } from '../lib/row-limits'
import type { Tier } from '../lib/tiers'
import { getProfileOptions } from '../options'
import { tr } from '../translations/labels'
import { addUserPreferences, USERS_SLUG } from './base'
import { acceptTermsEndpoint } from './endpoints/accept-terms'
import { accountDeletionImpactEndpoint } from './endpoints/account-deletion-impact'
import { cancelAccountDeletionEndpoint } from './endpoints/cancel-account-deletion'
import { cancelAddEmailEndpoint } from './endpoints/cancel-add-email'
import { confirmAccountDeletionEndpoint } from './endpoints/confirm-account-deletion'
import { confirmAddEmailEndpoint } from './endpoints/confirm-add-email'
import { eraseEndpoint } from './endpoints/erase'
import { exportDataEndpoint } from './endpoints/export-data'
import { memorializeEndpoint } from './endpoints/memorialize'
import { optionalStepsEndpoint } from './endpoints/optional-steps'
import { previewAddEmailEndpoint } from './endpoints/preview-add-email'
import { promoteEmailEndpoint } from './endpoints/promote-email'
import { promotePhoneEndpoint } from './endpoints/promote-phone'
import { reassignRecordsEndpoint } from './endpoints/reassign-records'
import {
  endRelationshipEndpoint,
  relatedPeopleEndpoint,
} from './endpoints/related-people'
import {
  answerRelationshipInvitationEndpoint,
  cancelRelationshipInvitationEndpoint,
  inviteRelationshipEndpoint,
  previewRelationshipInvitationEndpoint,
} from './endpoints/relationship-invitations'
import { removeEmailEndpoint } from './endpoints/remove-email'
import { requestAccountDeletionEndpoint } from './endpoints/request-account-deletion'
import { requestAddEmailEndpoint } from './endpoints/request-add-email'
import { requestEmailChangeEndpoint } from './endpoints/request-email-change'
import { requestMergeEndpoint } from './endpoints/request-merge'
import { requestOwnMergeEndpoint } from './endpoints/request-own-merge'
import { requestPhoneVerificationEndpoint } from './endpoints/request-phone-verification'
import { resendVerificationEndpoint } from './endpoints/resend-verification'
import { revertEmailEndpoint } from './endpoints/revert-email'
import { verifyPhoneEndpoint } from './endpoints/verify-phone'
import { addAvatar } from './hooks/add-avatar'
import {
  assertCanRestoreAccount,
  recordRestore,
} from './hooks/assert-can-restore-account'
import { assertErasedBeforeDelete } from './hooks/assert-erased-before-delete'
import { assertNameKept } from './hooks/assert-name-kept'
import { assertNoStaffOnlyHonorific } from './hooks/assert-no-staff-only-honorific'
import { assertNoUserDocuments } from './hooks/assert-no-user-documents'
import { assertVerifiedPhoneForSms } from './hooks/assert-verified-phone-for-sms'
import { deleteUserRows } from './hooks/delete-user-rows'
import { lockOwnRow } from './hooks/lock-own-row'
import { prepareCreatedAccount } from './hooks/prepare-created-account'
import { recordSmsConsent } from './hooks/record-sms-consent'
import { recordTermsAcceptance } from './hooks/record-terms-acceptance'
import { setMinorRestriction } from './hooks/set-minor-restriction'
import { setNameFromParts } from './hooks/set-name-from-parts'
import { setPhoneVerification } from './hooks/set-phone-verification'
import { setSmsConsent } from './hooks/set-sms-consent'
import {
  lockRelatedRows,
  syncInverseRelationships,
} from './hooks/sync-inverse-relationships'
import {
  syncPrimaryEmail,
  sendPendingEmailChangeNotice,
} from './hooks/sync-primary-email'
import { syncPrimaryPhone } from './hooks/sync-primary-phone'
import { validateBirthdate } from './hooks/validate-birthdate'

/**
 * Returns whether an avatar may be stored: Google's profile photo, which the
 * sign-in writes, or an image carried in the value itself, whose bytes are
 * of the type it names (`decodeDataURL`). Any other URL would have each
 * reader's browser call a server of the member's choosing. Neither may be
 * longer than `MAX_AVATAR_LENGTH`, whichever route writes it: a sign-up can
 * carry a picture too. A longer one the account already holds stays, and so
 * does an uploaded one whatever its bytes, so that the account's other fields
 * can still be saved.
 */
const isAvatarSource = (value: string, held?: null | string): boolean => {
  if (value.length > MAX_AVATAR_LENGTH && value !== held) return false
  if (isUploadedAvatar(value)) {
    return value === held || decodeDataURL(value) !== undefined
  }
  try {
    const url = new URL(value)
    return (
      url.protocol === 'https:' &&
      url.hostname.endsWith('.googleusercontent.com')
    )
  } catch {
    return false
  }
}

/**
 * Returns a field's own name, a `ui` field's included: what one field puts in
 * another's place by.
 */
const getFieldName = (field: Field): string | undefined =>
  fieldAffectsData(field) || fieldIsPresentationalOnly(field)
    ? field.name
    : undefined

/**
 * Returns a date only the identity endpoints write: stamped to the minute
 * unless `day` makes it a calendar day, read-only to staff unless `readOnly` is
 * false, in the sidebar unless `sidebar` is false, and read by staff alone
 * where `read` says so.
 */
const identityDate = (
  name: string,
  {
    day = false,
    description,
    read = false,
    readOnly = true,
    sidebar = true,
  }: {
    day?: boolean
    description?: ReturnType<typeof tr>
    read?: boolean
    readOnly?: boolean
    sidebar?: boolean
  } = {},
): Field => ({
  name,
  type: 'date',
  access: {
    create: canManageCredentialsField,
    ...(read ? { read: canManageCredentialsField } : {}),
    update: canManageCredentialsField,
  },
  admin: {
    date: { pickerAppearance: day ? 'dayOnly' : 'dayAndTime' },
    ...(description ? { description } : {}),
    ...(sidebar ? { position: 'sidebar' as const } : {}),
    ...(readOnly ? { readOnly: true } : {}),
  },
})

/**
 * Returns a part of the terms acceptance, written by the server alone, as
 * `termsAcceptedVersion` is.
 */
const termsEvidence = (
  name: string,
  type: 'number' | 'text',
  description: ReturnType<typeof tr>,
): Field =>
  ({
    name,
    type,
    access: {
      create: canManageCredentialsField,
      update: canManageCredentialsField,
    },
    admin: { description, readOnly: true },
  }) as Field

/** Field access for a holder of `manageCredentials` and the plugin's writes. */
const identityOnly = {
  create: canManageCredentialsField,
  read: canManageCredentialsField,
  update: canManageCredentialsField,
}

/**
 * Returns the account's own preferences the plugin adds: which channel a
 * one-time code comes by, and the locale a sign-in found unsupported. They sit
 * in the admin panel's preferences group; their data paths are top-level.
 */
const preferenceFields = (locales: readonly string[]): Field[] => [
  {
    // The unsupported locale a sign-in replaced, for the account page's
    // one-time notice; cleared when it is dismissed.
    name: 'localeResetFrom',
    type: 'select',
    options: [...locales],
    jsonSchema: [({ jsonSchema: { enum: _codes, ...schema } }) => schema],
    admin: {
      description: tr('profile:localeResetFromDescription'),
    },
  },
  {
    // The channel the `otp` second factor comes by, the member's to choose.
    // `sms` needs a verified primary phone: `assertVerifiedPhoneForSms`
    // refuses it otherwise, and `syncPrimaryPhone` resets it to `email`.
    name: 'twoFactorOtpChannel',
    type: 'select',
    defaultValue: 'email',
    options: [
      { label: ({ t }) => t('general:email'), value: 'email' },
      { label: tr('profile:twoFactorOtpChannelSms'), value: 'sms' },
    ],
    admin: {
      description: tr('profile:twoFactorOtpChannelDescription'),
    },
  },
]

/**
 * Extends the users collection, the app's or the plugin's own base, with the
 * account model: Better Auth's strategy and the fields its schema names, the
 * profile fields, and the endpoints and hooks that keep them consistent.
 * `profilePlugin()` installs it.
 */
export const usersExtension =
  ({
    contact,
    currentTermsVersion,
    disabled = false,
    genders,
    honorifics,
    honorificSuffixes,
    locales,
    tiers = [],
  }: {
    /**
     * The country a number or an address names none in, and the lookup on
     * the addresses: the app's own search and check where it gives them,
     * else Google's.
     */
    contact: {
      check?: AddressComponent
      defaultCountry: string
      google: { apiKey?: string; uspsCass?: boolean }
      search?: AddressComponent
    }
    currentTermsVersion: TermsVersionSource
    /**
     * Whether only the fields and the hooks that keep their data consistent
     * are added, erasure's among them: no endpoint, session, admin view,
     * email or queued claim.
     */
    disabled?: boolean
    genders: readonly GenderOption[]
    honorifics: readonly HonorificOption[]
    honorificSuffixes: readonly HonorificOption[]
    locales: readonly string[]
    /** The app's tiers; with none, the collection has no `tiers` field. */
    tiers?: readonly Tier[]
  }): Plugin =>
  (config) => {
    const enabled: Pick<CollectionConfig, 'endpoints' | 'hooks' | 'trash'> & {
      fields: Field[]
    } = {
      trash: true,
      endpoints: [
        acceptTermsEndpoint(currentTermsVersion),
        // The member's optional steps, read once for every surface.
        optionalStepsEndpoint,
        // Staff: erasure, memorializing, reassigning records, starting a merge.
        eraseEndpoint,
        memorializeEndpoint,
        reassignRecordsEndpoint,
        requestMergeEndpoint,
        // The member's own addresses; `previewAddEmailEndpoint`,
        // `confirmAddEmailEndpoint` and `revertEmailEndpoint` take a mailed
        // token with no session.
        promoteEmailEndpoint,
        removeEmailEndpoint,
        resendVerificationEndpoint,
        requestEmailChangeEndpoint,
        requestAddEmailEndpoint,
        cancelAddEmailEndpoint,
        previewAddEmailEndpoint,
        confirmAddEmailEndpoint,
        revertEmailEndpoint,
        // The only way to Better Auth's phone OTP, whose own routes are
        // disabled.
        requestPhoneVerificationEndpoint,
        verifyPhoneEndpoint,
        promotePhoneEndpoint,
        // The member's own related people, read and ended.
        relatedPeopleEndpoint,
        endRelationshipEndpoint,
        // Invitations to record a relationship; preview and answer take the
        // link's token, preview with no session.
        inviteRelationshipEndpoint,
        cancelRelationshipInvitationEndpoint,
        previewRelationshipInvitationEndpoint,
        answerRelationshipInvitationEndpoint,
        // Duplicate accounts: a merge the member starts.
        requestOwnMergeEndpoint,
        // The member's own data, as one file.
        exportDataEndpoint,
        // Self-service closure, never erasure; confirm redeems a mailed token
        // with no session.
        accountDeletionImpactEndpoint,
        requestAccountDeletionEndpoint,
        cancelAccountDeletionEndpoint,
        confirmAccountDeletionEndpoint,
      ],
      hooks: {
        afterChange: [
          setMinorRestriction,
          // Emailed once the write that set its token has committed.
          sendPendingEmailChangeNotice,
          syncInverseRelationships,
          // An address newly verified claims the app's `records` at it.
          queueRecordClaims,
          ...(tiers.length > 0 ? [recordTierChanges] : []),
          recordRestore,
          recordTermsAcceptance,
          recordSmsConsent,
        ],
        // Collection hooks, since each reads the stored document; the phone
        // guard runs before the channel guard and before `isPrimary`'s
        // validate, which read what it leaves.
        beforeValidate: [
          prepareCreatedAccount,
          validateBirthdate,
          assertNoStaffOnlyHonorific,
          setPhoneVerification,
          setSmsConsent,
          assertVerifiedPhoneForSms,
          assertNameKept,
        ],
        // The mirrors move the primary row and `email`/`phoneNumber` in one
        // write, so they never diverge.
        beforeChange: [
          assertCanRestoreAccount,
          setNameFromParts,
          syncPrimaryEmail,
          syncPrimaryPhone,
          // Last, once nothing before it can refuse the save.
          lockRelatedRows,
        ],
        // The auth adapter rejects the delete while a row still requires the
        // user, so the plugin's own rows go first; the documents staff keep
        // are records, so they refuse it instead.
        beforeDelete: [
          assertErasedBeforeDelete,
          assertNoUserDocuments,
          deleteUserRows,
        ],
        // A refused account keeps its rows, deleted with others too.
        afterOperation: [assertNoDeleteRefused],
        // Before Payload reads the account, so the save reads what a write
        // under way commits.
        beforeOperation: [lockOwnRow],
        afterMe: [
          addAvatar,
          // Whether the member's second step is an authenticator app, and
          // whether `twoFactor.mode` is `'mandatory'`, which the account
          // pages read; the app's row itself is staff's to read.
          async ({ req, response }) => {
            const answer = response as {
              user?: null | { id: number | string; twoFactorEnabled?: boolean }
            }
            if (!answer.user) return response
            const app = answer.user.twoFactorEnabled
              ? (await getStrongSecondSteps(req.payload, answer.user.id)).app
              : false
            return {
              ...answer,
              user: {
                ...answer.user,
                authenticatorApp: app,
                twoFactorMandatory:
                  getProfileOptions(req.payload).twoFactor.mode === 'mandatory',
              },
            }
          },
        ],
      },
      fields: [
        // Better Auth's schema fields, under these names. A member may update
        // their own document, so every field only the system writes is
        // staff-only by field access; Payload silently drops a field a
        // request may not write, and system writers pass `overrideAccess`.
        {
          name: 'email',
          type: 'email',
          required: true,
          unique: true,
          hooks: { beforeChange: [normalizeStoredEmail] },
          index: true,
          // A member's PATCH would pass no claim guard and no verification.
          access: {
            update: canManageCredentialsField,
          },
        },
        {
          name: 'emailVerified',
          type: 'checkbox',
          defaultValue: false,
          // A member who could set it would skip verification.
          access: {
            update: canManageCredentialsField,
          },
          admin: {
            description: tr('profile:emailVerifiedDescription'),
          },
        },
        // Better Auth's own flag, which its adapter would add with no access
        // of its own: an owner who set it would put a staff role in force
        // unenrolled, and staff who cleared it would open the account to
        // its mailbox. Only Better Auth changes it.
        {
          name: 'twoFactorEnabled',
          type: 'checkbox',
          defaultValue: false,
          access: {
            create: canManageCredentialsField,
            update: () => false,
          },
          admin: { position: 'sidebar', readOnly: true },
          hooks: {
            // With `twoFactor.mode` `'mandatory'`, every account starts with it
            // on, by any route.
            beforeChange: [
              ({ operation, req, value }) =>
                operation === 'create' &&
                getProfileOptions(req.payload).twoFactor.mode === 'mandatory'
                  ? true
                  : value,
            ],
          },
        },
        // On while an account a provider made has not accepted the terms
        // (`joiningPlugin`): it reaches nothing until its owner finishes
        // or discards it. Only the server sets and clears it.
        {
          name: 'joinUnfinished',
          type: 'checkbox',
          label: tr('profile:users.joinUnfinished'),
          defaultValue: false,
          access: {
            create: () => false,
            update: () => false,
          },
          admin: { position: 'sidebar', readOnly: true },
        },
        // A member's reset of a lost authenticator app
        // (`twoFactorResetPlugin`), started by the button on the page its
        // mailed link opens. Staff see it and may cancel it by clearing it,
        // never start or move it.
        {
          ...identityDate('twoFactorResetAt', {
            description: tr('profile:twoFactorResetAtDescription'),
          }),
          hooks: {
            beforeChange: [
              ({ previousValue, siblingData, value }) => {
                if (value !== null && value !== undefined) return previousValue
                // A cancel takes the mailed link with it, or pressing its
                // button again would start a new wait.
                if (previousValue) siblingData.twoFactorResetTokenHash = null
                return null
              },
            ],
          },
        } as Field,
        {
          name: 'twoFactorResetTokenHash',
          type: 'text',
          index: true,
          // The SHA-256 of the reset link's token, hidden as Payload hides
          // its own tokens.
          hidden: true,
          access: {
            create: canManageCredentialsField,
            read: canManageCredentialsField,
            update: canManageCredentialsField,
          },
        },
        // Better Auth's phone-number schema, which the adapter drops without
        // these fields; `syncPrimaryPhone` derives both from the verified
        // primary in `phones`.
        {
          type: 'row',
          fields: [
            {
              name: 'phoneNumber',
              type: 'text',
              unique: true,
              index: true,
              access: { update: canManageCredentialsField },
              admin: {
                description: tr('profile:phoneNumberDescription'),
                readOnly: true,
                width: '60%',
              },
            },
            {
              name: 'phoneNumberVerified',
              type: 'checkbox',
              defaultValue: false,
              access: { update: canManageCredentialsField },
              admin: {
                description: tr('profile:phoneNumberVerifiedDescription'),
                readOnly: true,
                width: '40%',
              },
            },
          ],
        },
        {
          name: 'resendVerification',
          type: 'ui',
          admin: {
            components: {
              Field:
                '@pravahaone/payload-profile/client#ResendVerificationButton',
            },
          },
        },
        {
          // Stored, since Better Auth writes it on social sign-up;
          // `setNameFromParts` builds it from the name fields until the person
          // sets their own.
          name: 'name',
          type: 'text',
          admin: {
            description: tr('profile:nameDescription'),
            readOnly: true,
          },
        },
        {
          name: 'image',
          type: 'text',
          validate: ((value, { previousValue, req }) =>
            !value ||
            isAvatarSource(value, previousValue) ||
            req.t(
              'profile:imageRefused' as never,
            )) satisfies TextFieldSingleValidation,
          admin: {
            description: tr('profile:imageDescription'),
          },
        },
        ...nameGroup(honorifics, honorificSuffixes),
        // Optional, never required; the app's `genders`, shared with bookings.
        genderField(genders, {
          label: tr('profile:gender'),
          admin: { description: tr('profile:genderDescription') },
        }),
        // Which terms were accepted, and when, never a bare boolean. A newer
        // version shows as a badge on the avatar, never a blocking page.
        {
          type: 'row',
          fields: [
            {
              name: 'termsAcceptedVersion',
              type: 'text',
              access: {
                // No member forges an acceptance; signup writes it with
                // access overridden.
                create: canManageCredentialsField,
                update: canManageCredentialsField,
              },
              admin: {
                description: tr('profile:termsAcceptedVersionDescription'),
                readOnly: true,
              },
            },
            identityDate('termsAcceptedAt', {
              description: tr('profile:termsAcceptedAtDescription'),
              sidebar: false,
            }),
          ],
        },
        // The text accepted (the published version's id), the page's
        // language, and the minimum age the statement named.
        {
          type: 'row',
          fields: [
            termsEvidence(
              'termsAcceptedVersionId',
              'text',
              tr('profile:termsAcceptedVersionIdDescription'),
            ),
            termsEvidence(
              'termsAcceptedLocale',
              'text',
              tr('profile:termsAcceptedLocaleDescription'),
            ),
            termsEvidence(
              'termsAcceptedMinimumAge',
              'number',
              tr('profile:termsAcceptedMinimumAgeDescription'),
            ),
          ],
        },
        ...birthdateFields(),
        relationshipsField(),
        relationshipInvitationsField(),
        // An account whose owner has died, still in good standing;
        // only `memorializeEndpoint` sets it, and it blocks sign-in.
        identityDate('memorializedAt', {
          description: tr('profile:memorializedAtDescription'),
        }),
        // schema.org's `deathDate`, as staff are told it; plaintext, unlike
        // the birthdate. `memorializedAt` is when staff acted.
        identityDate('deathDate', {
          day: true,
          description: tr('profile:deathDateDescription'),
          readOnly: false,
        }),
        // When the personal data was cleared under Article 17, where
        // `deletedAt` is closure; it stays after erasure as its evidence, and
        // releases the address at once.
        identityDate('erasedAt', {
          description: tr('profile:erasedAtDescription'),
        }),
        // A member closing their own account: closure, never erasure.
        // The owner reads this state, never the token below; only the
        // closure endpoints write it.
        identityDate('deletionRequestedAt', {
          description: tr('profile:deletionRequestedAtDescription'),
        }),
        {
          type: 'row',
          fields: [
            {
              name: 'deletionTokenHash',
              type: 'text',
              index: true,
              // The SHA-256 of a bearer token redeemed with no session, so
              // `hidden` as Payload hides its own tokens and read with
              // `showHiddenFields`; a session alone never closes the account.
              hidden: true,
              access: {
                create: canManageCredentialsField,
                read: canManageCredentialsField,
                update: canManageCredentialsField,
              },
            },
            identityDate('deletionTokenExpiresAt', {
              read: true,
              sidebar: false,
            }),
          ],
        },
        // Wrong step-up passwords or codes and the lock they set
        // (`account/step-up.ts`), hidden as Payload hides its login lock.
        {
          name: 'stepUpAttempts',
          type: 'number',
          defaultValue: 0,
          hidden: true,
          access: identityOnly,
        },
        {
          name: 'stepUpLockUntil',
          type: 'date',
          hidden: true,
          access: identityOnly,
        },
        {
          name: 'startMerge',
          type: 'ui',
          admin: {
            components: {
              Field: '@pravahaone/payload-profile/client#StartMergeButton',
            },
          },
        },
        emailGroup(),
        // The member's postal addresses. The row limits are shared with the
        // account page's forms.
        addressesField({ ...contact, maxRows: MAX_ADDRESSES }),
        phonesField({
          defaultCountry: contact.defaultCountry,
          maxRows: MAX_PHONE_NUMBERS,
          // A holder of `manageCredentials` may mark a number verified.
          verificationAccess: canManageCredentialsField,
        }),
        ...(tiers.length > 0 ? [tiersField(tiers)] : []),
      ],
    }
    // Erasure and the delete rely on the data hooks, which stay; the email
    // change notice, the queued claim and the session's answer go.
    const account = disabled
      ? {
          ...enabled,
          endpoints: [],
          fields: disableUiFields(enabled.fields),
          hooks: {
            ...enabled.hooks,
            afterChange: enabled.hooks?.afterChange?.filter(
              (hook) =>
                hook !== sendPendingEmailChangeNotice &&
                hook !== queueRecordClaims,
            ),
            afterMe: [],
          },
        }
      : enabled
    if (!config.collections?.some(({ slug }) => slug === USERS_SLUG)) {
      throw new Error(
        `profile: no collection with slug "${USERS_SLUG}"; list the plugin that adds it before this one.`,
      )
    }
    // A field the account words again (the base's `name`) takes that
    // field's place; the rest follow the base's. Hooks and endpoints run
    // after the base's.
    const replacing = new Map(
      account.fields.flatMap((field) => {
        const name = getFieldName(field)
        return name ? [[name, field] as const] : []
      }),
    )
    config.collections = config.collections.map((collection) => {
      if (collection.slug !== USERS_SLUG) return collection
      const named = new Set(
        collection.fields.flatMap((f) => getFieldName(f) ?? []),
      )
      const appAuth = typeof collection.auth === 'object' ? collection.auth : {}
      // Who made or changed an account is for whoever reads people.
      return restrictAuthorshipToStaff(
        {
          ...collection,
          // An operation the app sets no rule for is not left to Payload's own.
          access: {
            ...collection.access,
            create: collection.access?.create ?? defaultUsersAccess.create,
            delete: collection.access?.delete ?? defaultUsersAccess.delete,
            read: collection.access?.read ?? defaultUsersAccess.read,
            readVersions:
              collection.access?.readVersions ??
              defaultUsersAccess.readVersions,
            unlock: collection.access?.unlock ?? defaultUsersAccess.unlock,
            update: collection.access?.update ?? defaultUsersAccess.update,
          },
          // The app's auth settings stand; Better Auth's session signs in,
          // from the app's origins, ahead of any strategy the app adds, and
          // Payload's password sign-in is off, disabled or not: its columns
          // would change the schema.
          auth: {
            ...appAuth,
            disableLocalStrategy: true,
            strategies: [
              ...(disabled ? [] : [sessionStrategy()]),
              ...(appAuth.strategies ?? []),
            ],
          },
          endpoints: [
            ...(collection.endpoints || []),
            ...(account.endpoints || []),
          ],
          fields: [
            ...collection.fields.map(
              (field) => replacing.get(getFieldName(field) ?? '') ?? field,
            ),
            ...account.fields.filter(
              (field) => !named.has(getFieldName(field) ?? ''),
            ),
          ],
          hooks: deepMergeWithCombinedArrays(
            collection.hooks ?? {},
            account.hooks ?? {},
          ),
          trash: account.trash,
        },
        canReadUsersField,
      )
    })
    const users = config.collections.find(({ slug }) => slug === USERS_SLUG)
    if (users) addUserPreferences(users, preferenceFields(locales))
    return config
  }
