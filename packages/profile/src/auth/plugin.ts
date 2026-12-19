import {
  betterAuthCollections,
  createBetterAuthPlugin,
} from '@delmaredigital/payload-better-auth'

import type { CollectionConfig, Plugin } from 'payload'
import { fieldAffectsData } from 'payload/shared'

import { can, nobody } from '../access'
import type { ResolvedProfileOptions } from '../options'
import {
  buildBetterAuthSchemaOptions,
  createAuth,
  listSocialProviders,
} from './better-auth.config'
import type { TermsVersionSource } from './build-terms-acceptance'
import {
  setPasswordChangedFlag,
  sendPasswordChangedNotice,
} from './password-changed-notice'
import { sendSignInAddedNoticeOnCreate } from './sign-in-added-notice'
import { syncSecondStepFlagOnPasskeyChange } from './sync-second-step-flag'

/**
 * Adds to a Better Auth collection the indexes its schema asks for, which the
 * adapter drops: a
 * verification is looked up by its identifier, a passkey by its credential and
 * an account by its provider's id, the last two unique.
 */
const withAuthIndexes = (
  modelKey: string,
  collection: CollectionConfig,
): CollectionConfig => {
  if (modelKey === 'account') {
    return {
      ...collection,
      indexes: [
        ...(collection.indexes ?? []),
        { fields: ['providerId', 'accountId'], unique: true },
      ],
    }
  }
  const field =
    modelKey === 'verification'
      ? { name: 'identifier', set: { index: true } }
      : modelKey === 'passkey'
        ? { name: 'credentialID', set: { index: true, unique: true } }
        : undefined
  if (!field) return collection
  return {
    ...collection,
    fields: collection.fields.map((candidate) =>
      fieldAffectsData(candidate) && candidate.name === field.name
        ? ({ ...candidate, ...field.set } as typeof candidate)
        : candidate,
    ),
  }
}

/**
 * Returns the plugin that adds the collections Better Auth stores in (sessions,
 * accounts, verifications, passkeys and the rest), built from the plugin's
 * resolved options. Users is authored here, so it is skipped.
 */
export const authCollections = (options: ResolvedProfileOptions): Plugin =>
  betterAuthCollections({
    betterAuthOptions: buildBetterAuthSchemaOptions(options),
    skipCollections: ['user'],
    // Only the adapter writes a row, with access overridden: a session made by
    // hand would let staff act as a member untraced. Reading and deleting
    // (revoking) one takes `profile.manageCredentials`.
    access: {
      create: nobody,
      read: can('manageCredentials'),
      update: nobody,
      delete: can('manageCredentials'),
    },
    // Credential rows carry no authorship stamps; the adapter leaves them
    // unversioned itself. A row's `user` is not a record about the person,
    // so the records registry leaves it out.
    customizeCollection: (modelKey, collection) => {
      const plain = withAuthIndexes(modelKey, {
        ...collection,
        authorship: false,
      })

      // The adapter runs Better Auth's `Date.now()` default once, when the
      // config is built, which would write that moment into the schema;
      // Better Auth sets the field on every write itself.
      if (modelKey === 'rateLimit') {
        return {
          ...plain,
          fields: plain.fields.map((field) =>
            fieldAffectsData(field) && field.name === 'lastRequest'
              ? { ...field, defaultValue: undefined }
              : field,
          ),
        }
      }

      // Nobody deletes a second factor by hand: a lost app goes through the
      // member's own reset, so nobody on the staff can be talked into it.
      if (modelKey === 'twoFactor') {
        return { ...plain, access: { ...plain.access, delete: nobody } }
      }

      if (
        modelKey !== 'session' &&
        modelKey !== 'account' &&
        modelKey !== 'passkey'
      ) {
        return plain
      }

      // A changed password, and a way in added, are mailed to the owner,
      // and a passkey counts as the account's second step, unless the plugin
      // is disabled.
      const hooks = options.disabled
        ? plain.hooks
        : modelKey === 'account'
          ? {
              ...plain.hooks,
              afterChange: [
                ...(plain.hooks?.afterChange ?? []),
                sendPasswordChangedNotice,
                sendSignInAddedNoticeOnCreate,
              ],
              beforeChange: [
                ...(plain.hooks?.beforeChange ?? []),
                setPasswordChangedFlag,
              ],
            }
          : modelKey === 'passkey'
            ? {
                ...plain.hooks,
                afterChange: [
                  ...(plain.hooks?.afterChange ?? []),
                  syncSecondStepFlagOnPasskeyChange,
                  sendSignInAddedNoticeOnCreate,
                ],
              }
            : plain.hooks

      return {
        ...plain,
        hooks,
        fields: plain.fields.map((field) =>
          field.type === 'relationship' && field.name === 'user'
            ? {
                ...field,
                custom: { ...field.custom, excludeFromRecordsRegistry: true },
              }
            : field,
        ),
      }
    },
    // The adapter's first-user hook writes one role string, which an app's
    // own role field may not hold; the app grants its first admin itself.
    firstUserAdmin: false,
    acknowledgeRoleGuardDisabled: true,
  })

/**
 * Returns the Better Auth adapter's Payload plugin, which builds the live
 * instance at init and adds the admin login views.
 */
export const betterAuthPlugin = (
  currentTermsVersion: TermsVersionSource,
  options: ResolvedProfileOptions,
): Plugin =>
  createBetterAuthPlugin({
    createAuth: (payload) => createAuth(payload, currentTermsVersion),
    admin: {
      // The adapter shows passkey and two-factor management only for the
      // Better Auth plugins it reads here, never from `createAuth`.
      betterAuthOptions: buildBetterAuthSchemaOptions(options),
      login: {
        // The adapter's role check reads its `roleField` (`role`), which
        // the plugin does not add: `users.access.admin` decides instead.
        requiredRole: null,
        // Accounts are created on the app's sign-in pages only.
        enableSignUp: false,
        // The adapter draws a button for each of these that is registered.
        enableSocial: listSocialProviders(options),
        enablePasskey: 'auto',
      },
    },
  })
