import { definePlugin } from 'payload'

import { payloadFields } from '@pravahaone/payload-fields'
import {
  mergeTranslations,
  PLUGIN_ORDER,
  requirePermissions,
  warnWithoutTransactions,
  withOverride,
} from '@pravahaone/shared/payload'

import { claimNewRecordsTask, claimRecordsTask } from './account/claim-records'
import { eraseClosedAccountsTask } from './account/erase-closed'
import { purgeExpiredTask } from './account/purge-expired'
import { authCollections, betterAuth } from './auth/plugin'
import type { TermsVersionSource } from './auth/terms-acceptance'
import { bootWarningsOf } from './boot-warnings'
import { PendingEmailLinks } from './collections/pending-email-links'
import { userDocuments } from './collections/user-documents/collection'
import { UserJournal } from './collections/user-journal'
import { UserMergeRequests } from './collections/user-merge-requests/collection'
import { UserNotes } from './collections/user-notes/collection'
import { idleTask, withoutPanels } from './lib/disabled'
import {
  profileOptionsStore,
  resolveProfileOptions,
  type ProfileOptions as ProfileSettings,
} from './options'
import { PROFILE_PERMISSIONS } from './roles'
import { translations } from './translations'
import { USERS_SLUG, usersBase } from './users/base'
import { usersExtension } from './users/extend'

/** The slug the plugin registers under; a plugin finds it in `plugins`. */
const PROFILE_PLUGIN_SLUG = '@pravahaone/payload-profile'

/**
 * What the plugin takes: the settings a site holds,
 * each with a default, plus what the site the account screens live in
 * needs of it. Nothing here is read from the environment by the plugin.
 */
export type ProfileOptions = ProfileSettings & {
  /**
   * What version of the terms a member must have accepted, read at sign-in;
   * none where the site keeps no terms.
   */
  currentTermsVersion?: TermsVersionSource
  /**
   * The languages a member may choose for the site's mail and screens, as
   * the `users.locale` select offers them: the site's `localization` by
   * default, English where it has none.
   */
  locales?: readonly string[]
}

declare module 'payload' {
  interface RegisteredPlugins {
    [PROFILE_PLUGIN_SLUG]: ProfileOptions
  }
}

/**
 * The account model as a Payload plugin: the `users` extension
 * with Better Auth behind it, the account's own collections and its
 * endpoints. It installs the same in any site and tells a platform nothing
 * of itself.
 */
export const profilePlugin = definePlugin<ProfileOptions>({
  slug: PROFILE_PLUGIN_SLUG,
  order: PLUGIN_ORDER.accounts,
  plugin: async ({ config: payloadConfig, options }) => {
    const { currentTermsVersion: terms, locales, ...settings } = options
    const currentTermsVersion = terms ?? (() => Promise.resolve(null))
    requirePermissions('profile', PROFILE_PERMISSIONS, options.access)
    // Better Auth is told the database makes every id, and reads each as
    // text: with numeric ids a sign-up fails when its account is linked.
    if (payloadConfig.db?.defaultIDType === 'number') {
      throw new Error(
        "profile: the database adapter needs text ids for accounts; set its `idType` to 'uuidv7' or 'uuid'.",
      )
    }
    const resolved = resolveProfileOptions(settings)
    const { disabled } = resolved
    profileOptionsStore.remember(payloadConfig, resolved)
    // The claim by address runs on the site's job runner, where the site
    // named records to claim: on a verification, and a sweep for rows
    // written at an address already held. Disabled, it does nothing.
    const claims = [claimRecordsTask, claimNewRecordsTask].map((task) =>
      disabled ? idleTask(task) : task,
    )
    payloadConfig.jobs = {
      ...payloadConfig.jobs,
      tasks: [
        ...(payloadConfig.jobs?.tasks ?? []),
        // A closed account is erased once its window ends (the task reads
        // `recovery.eraseAfterWindow`), and expired sessions, links and
        // codes go, once a day: the data stays, so both run when disabled.
        eraseClosedAccountsTask as never,
        purgeExpiredTask as never,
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

    // The panel's strings for what the plugin installs, in the site's
    // languages, under the site's own values, the name's
    // among them.
    mergeTranslations(payloadConfig, translations)
    payloadFields({ disabled })(payloadConfig)

    const overrides = resolved.overrides
    payloadConfig.collections = [
      ...(payloadConfig.collections ?? []),
      ...(hasUsers ? [] : [usersBase(siteLocales)]),
      await withOverride(
        'profile',
        PendingEmailLinks,
        overrides.pendingEmailLinks,
      ),
      await withOverride(
        'profile',
        userDocuments(options.documents?.staticDir),
        overrides.userDocuments,
      ),
      await withOverride('profile', UserJournal, overrides.userJournal),
      await withOverride(
        'profile',
        disabled
          ? {
              ...UserMergeRequests,
              endpoints: [],
              fields: withoutPanels(UserMergeRequests.fields),
            }
          : UserMergeRequests,
        overrides.userMergeRequests,
      ),
      await withOverride('profile', UserNotes, overrides.userNotes),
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
    }
    const { onInit } = result
    result.onInit = async (payload) => {
      await onInit?.(payload)
      // Phone codes and numbers, address claims, relationships, invitations
      // and merges lock rows.
      await warnWithoutTransactions(payload, 'profile')
      for (const warning of bootWarningsOf(resolved)) {
        payload.logger.warn(warning)
      }
    }
    return betterAuth(currentTermsVersion, resolved)(result)
  },
})
