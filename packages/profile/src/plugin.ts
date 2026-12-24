import { definePlugin } from 'payload'

import { payloadFields } from '@pravahaone/payload-fields'
import { getSiteCountry } from '@pravahaone/shared'
import {
  mergeTranslations,
  PLUGIN_ORDER,
  assertPermissionsGiven,
  warnWithoutTransactions,
  applyCollectionOverride,
} from '@pravahaone/shared/payload'

import { claimNewRecordsTask, claimRecordsTask } from './account/claim-records'
import { deleteExpiredTask } from './account/delete-expired'
import { eraseClosedAccountsTask } from './account/erase-closed'
import type { TermsVersionSource } from './auth/build-terms-acceptance'
import { authCollections, betterAuthPlugin } from './auth/plugin'
import { getBootWarnings } from './boot-warnings'
import { PendingEmailLinks } from './collections/pending-email-links'
import { createUserDocumentsCollection } from './collections/user-documents/create-user-documents-collection'
import { UserJournal } from './collections/user-journal'
import { UserMergeRequests } from './collections/user-merge-requests/user-merge-requests'
import { UserNotes } from './collections/user-notes/user-notes'
import { disableTask, disableUiFields } from './lib/disabled'
import {
  profileOptionsStore,
  resolveProfileOptions,
  type ProfileOptions as ProfileSettings,
} from './options'
import { PROFILE_PERMISSIONS } from './roles'
import { translations } from './translations'
import { USERS_SLUG, createUsersCollection } from './users/base'
import { usersExtension } from './users/users-extension'

/** The slug the plugin registers under; a plugin finds it in `plugins`. */
const PROFILE_PLUGIN_SLUG = '@pravahaone/payload-profile'

/**
 * The options `profilePlugin` takes: the settings, plus the terms version
 * and the languages the account screens need. The plugin reads none of them
 * from the environment.
 */
export type ProfileOptions = ProfileSettings & {
  /**
   * The version of the terms a member must have accepted, read at sign-in
   * and sign-up. Without it, a sign-up records no version and logs a
   * warning.
   */
  currentTermsVersion?: TermsVersionSource
  /**
   * The languages a member may choose for the app's emails and screens, as
   * the `users.locale` select offers them.
   * @default the app's `localization` locales, else `['en']`
   */
  locales?: readonly string[]
}

declare module 'payload' {
  interface RegisteredPlugins {
    [PROFILE_PLUGIN_SLUG]: ProfileOptions
  }
}

/**
 * The account model as a Payload plugin: the `users` collection extended
 * with Better Auth, the plugin's own collections and its endpoints. It
 * throws when the database adapter makes numeric ids.
 *
 * @example
 * ```ts
 * plugins: [
 *   profilePlugin({
 *     access: {
 *       readUsers: ({ req }) => req.user?.role === 'admin',
 *       // ...each of the nine permissions
 *     },
 *     auth: { baseUrl: 'https://example.com' },
 *   }),
 * ]
 * ```
 */
export const profilePlugin = definePlugin<ProfileOptions>({
  slug: PROFILE_PLUGIN_SLUG,
  order: PLUGIN_ORDER.accounts,
  plugin: async ({ config: payloadConfig, options }) => {
    const { currentTermsVersion: terms, locales, ...settings } = options
    const currentTermsVersion = terms ?? (() => Promise.resolve(null))
    assertPermissionsGiven('profile', PROFILE_PERMISSIONS, options.access)
    // Better Auth is told the database makes every id, and reads each as
    // text: with numeric ids a sign-up fails when its account is linked.
    if (payloadConfig.db?.defaultIDType === 'number') {
      throw new Error(
        "profile: the database adapter needs text ids for accounts; set its `idType` to 'uuidv7' or 'uuid'.",
      )
    }
    const resolved = resolveProfileOptions(
      settings,
      getSiteCountry({ config: payloadConfig }),
    )
    const { disabled } = resolved
    profileOptionsStore.remember(payloadConfig, resolved)
    // The claim by address runs on the app's job queue, where the app names
    // records to claim: on a verification, and a pass over rows written at
    // an address already held. With `disabled`, the tasks do nothing.
    const claims = [claimRecordsTask, claimNewRecordsTask].map((task) =>
      disabled ? disableTask(task) : task,
    )
    payloadConfig.jobs = {
      ...payloadConfig.jobs,
      tasks: [
        ...(payloadConfig.jobs?.tasks ?? []),
        // Once a day, closed accounts past their window are erased (the
        // task reads `recovery.eraseAfterWindow`) and expired sessions,
        // links and codes deleted. The data stays when disabled, so both run.
        eraseClosedAccountsTask as never,
        deleteExpiredTask as never,
        ...(resolved.records.length > 0 ? (claims as never[]) : []),
      ],
    }

    const { localization } = payloadConfig
    const siteLocales =
      locales ??
      (localization
        ? localization.locales.map((locale) =>
            typeof locale === 'string' ? locale : locale.code,
          )
        : ['en'])
    const hasUsers = payloadConfig.collections?.some(
      (collection) => collection.slug === USERS_SLUG,
    )

    // The admin panel's strings for what the plugin adds, in the app's
    // languages; the app's own values win.
    mergeTranslations(payloadConfig, translations)
    payloadFields({ disabled })(payloadConfig)

    const overrides = resolved.overrides
    payloadConfig.collections = [
      ...(payloadConfig.collections ?? []),
      ...(hasUsers ? [] : [createUsersCollection(siteLocales)]),
      await applyCollectionOverride(
        'profile',
        PendingEmailLinks,
        overrides.pendingEmailLinks,
      ),
      await applyCollectionOverride(
        'profile',
        createUserDocumentsCollection(options.documents?.staticDir),
        overrides.userDocuments,
      ),
      await applyCollectionOverride(
        'profile',
        UserJournal,
        overrides.userJournal,
      ),
      await applyCollectionOverride(
        'profile',
        disabled
          ? {
              ...UserMergeRequests,
              endpoints: [],
              fields: disableUiFields(UserMergeRequests.fields),
            }
          : UserMergeRequests,
        overrides.userMergeRequests,
      ),
      await applyCollectionOverride('profile', UserNotes, overrides.userNotes),
    ]

    let result = await usersExtension({
      contact: {
        ...resolved.address,
        defaultCountry: resolved.site.defaultCountry,
      },
      currentTermsVersion,
      disabled,
      genders: resolved.genders,
      honorifics: resolved.honorifics,
      honorificSuffixes: resolved.honorificSuffixes,
      locales: siteLocales,
      tiers: resolved.tiers,
    })(payloadConfig)
    result = await authCollections(resolved)(result)
    // With `disabled`, the plugin stops here with the schema added: Better
    // Auth is not mounted, so nobody signs in, and nothing runs at start-up.
    if (disabled) return result

    // The admin panel's account picture follows `avatars.gravatar`, so the
    // admin panel asks Gravatar for nothing unless the app turns it on.
    result.admin = {
      ...result.admin,
      avatar:
        result.admin?.avatar ??
        (resolved.avatars.gravatar ? 'gravatar' : 'default'),
      components: {
        ...result.admin?.components,
        providers: [
          ...(result.admin?.components?.providers ?? []),
          '@pravahaone/payload-profile/client#AdminUserSync',
        ],
      },
    }
    const { onInit } = result
    result.onInit = async (payload) => {
      await onInit?.(payload)
      // Phone codes and numbers, address claims, relationships, invitations
      // and merges lock rows.
      await warnWithoutTransactions(payload, 'profile')
      for (const warning of getBootWarnings(resolved)) {
        payload.logger.warn(warning)
      }
    }
    return betterAuthPlugin(currentTermsVersion, resolved)(result)
  },
})
