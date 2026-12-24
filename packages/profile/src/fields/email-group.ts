import type { ArrayField, Field, FieldHook } from 'payload'
import { deepMergeWithSourceArrays } from 'payload/shared'

import { normalizeEmail } from '@pravahaone/shared'

import { canManageCredentialsField } from '../access'
import { tr } from '../translations/labels'

type EmailGroupType = (options?: { overrides?: Partial<ArrayField> }) => Field

/**
 * Rewrites an address into its stored form, lower case and trimmed, as
 * Payload's own auth email field keeps it: the unique index cannot tell cases
 * apart.
 */
export const normalizeStoredEmail: FieldHook = ({ value }) =>
  typeof value === 'string' ? normalizeEmail(value) : value

/**
 * Returns the `emails` field: every address a profile holds, one row each,
 * unique across all profiles. A row means verified; pending additions live
 * in `pending-email-links`. The row with `isPrimary` is mirrored onto
 * `users.email`, Better Auth's key. Only the plugin's own writes, with
 * `overrideAccess`, change the array, and `address` is also staff-only, as
 * a second guard; Payload drops a field a request may not write.
 */
export const emailGroup: EmailGroupType = ({ overrides = {} } = {}) => {
  const generatedEmailGroup: Field = {
    name: 'emails',
    type: 'array',
    access: {
      update: canManageCredentialsField,
    },
    admin: {
      description: tr('profile:emailsDescription'),
      initCollapsed: true,
    },
    fields: [
      {
        type: 'row',
        fields: [
          {
            name: 'address',
            type: 'email',
            required: true,
            unique: true,
            index: true,
            hooks: { beforeChange: [normalizeStoredEmail] },
            access: {
              update: canManageCredentialsField,
            },
            admin: {
              description: tr('profile:emailAddressDescription'),
              readOnly: true,
              width: '60%',
            },
          },
          {
            name: 'isPrimary',
            type: 'checkbox',
            defaultValue: false,
            admin: {
              description: tr('profile:emailIsPrimaryDescription'),
              readOnly: true,
              width: '40%',
            },
            // At most one primary; a profile not yet verified has none.
            validate: (value, { data, req }) => {
              if (!value) return true

              const emails =
                (data as Partial<{ emails: { isPrimary?: boolean }[] }>)
                  ?.emails || []
              return (
                emails.filter((row) => row.isPrimary).length < 2 ||
                req.t('profile:emailOnePrimary' as never)
              )
            },
          },
        ],
      },
      // The provider that last verified this address, for the account
      // page's badge; only `tagLinkedEmailProvider` sets it.
      {
        type: 'row',
        fields: [
          {
            name: 'provider',
            type: 'select',
            options: [
              { label: tr('profile:emailProviderGoogle'), value: 'google' },
              { label: tr('profile:emailProviderApple'), value: 'apple' },
            ],
            admin: {
              description: tr('profile:emailProviderDescription'),
              readOnly: true,
              width: '40%',
            },
          },
          {
            name: 'linkedAccountId',
            type: 'text',
            admin: {
              description: tr('profile:emailLinkedAccountIdDescription'),
              readOnly: true,
              width: '60%',
            },
          },
        ],
      },
      // Whether the member keeps this address private with Apple, so mail
      // to it goes through Apple's relay; only `tagLinkedEmailProvider`
      // sets it.
      {
        name: 'isPrivateRelay',
        type: 'checkbox',
        defaultValue: false,
        label: tr('profile:emailIsPrivateRelay'),
        admin: { readOnly: true },
      },
      // The email-change revert, set on the outgoing primary row and
      // emailed to it; redeemed without a session, and never readable by the
      // member, whose session may be the stolen one.
      {
        type: 'row',
        fields: [
          {
            name: 'revertTokenHash',
            type: 'text',
            // The token's SHA-256, hidden as Payload hides its own tokens; the
            // revert reads it with `showHiddenFields`. Payload refills it from
            // the stored row of the same id when a write leaves it out.
            hidden: true,
            index: true,
            access: { read: canManageCredentialsField },
          },
          {
            name: 'revertTokenExpiresAt',
            type: 'date',
            access: { read: canManageCredentialsField },
            admin: {
              date: { pickerAppearance: 'dayAndTime' },
              readOnly: true,
            },
          },
        ],
      },
    ],
  }

  return deepMergeWithSourceArrays(generatedEmailGroup, overrides)
}
