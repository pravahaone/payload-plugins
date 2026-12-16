import { definePlugin, type CollectionConfig, type Endpoint } from 'payload'

import {
  mergeTranslations,
  PLUGIN_ORDER,
  assertPermissionsGiven,
  warnWithoutTransactions,
} from '@pravahaone/shared/payload'

import { createIssuesCollection } from './collections/create-issues-collection'
import { Suppressions } from './collections/suppressions'
import { collectDigestsTask } from './jobs/collect-digests'
import { deleteUnconfirmedTask } from './jobs/delete-unconfirmed'
import { scheduleIssueTask } from './jobs/schedule-issue'
import { sendIssueTask } from './jobs/send-issue'
import { readPostalAddressLines } from './lib/postal-address'
import {
  getSubscriptionOptions,
  resolveSubscriptionOptions,
  type SubscriptionOptions,
  subscriptionOptionsStore,
} from './options'
import { disableUiFields } from './panels'
import { SUBSCRIPTION_PERMISSIONS } from './roles'
import {
  CONTENT_SEARCH_SLUG,
  sourceExtension,
} from './sources/source-extension'
import { createSubscribersCollection } from './subscribers/create-subscribers-collection'
import { unsubscribeEndpoint } from './subscribers/endpoints/unsubscribe'
import { unsubscribeRedirectEndpoint } from './subscribers/endpoints/unsubscribe-redirect'
import { tagsExtension } from './tags/tags-extension'
import { translations } from './translations'
import { usersExtension } from './users/users-extension'
import { resendWebhookEndpoint } from './webhook/resend-webhook'

/** The slug the plugin registers under; the app finds it in `plugins`. */
export const SUBSCRIPTION_PLUGIN_SLUG = '@pravahaone/payload-subscription'

/**
 * The endpoints a disabled plugin keeps: an unsubscribe records consent, so
 * the one-click `POST` and the links in mail already sent still work.
 */
const CONSENT_ENDPOINTS: readonly Endpoint[] = [
  unsubscribeEndpoint,
  unsubscribeRedirectEndpoint,
]

/**
 * Returns one of the plugin's collections as a disabled plugin adds it: only
 * the unsubscribe endpoints, and every `ui` field hidden; its documents can
 * still be read and corrected.
 */
const inert = (collection: CollectionConfig): CollectionConfig => ({
  ...collection,
  endpoints: (collection.endpoints || []).filter((endpoint) =>
    CONSENT_ENDPOINTS.includes(endpoint),
  ),
  fields: disableUiFields(collection.fields),
})

declare module 'payload' {
  interface RegisteredPlugins {
    [SUBSCRIPTION_PLUGIN_SLUG]: SubscriptionOptions
  }
}

/**
 * Adds newsletter subscriptions to a Payload app: subscribers with a double
 * opt-in per tag, the do-not-mail list, and an issue that records each send.
 * A listed collection's document is mailed once, on first publish, to the
 * subscribers of its tags after a cancel window.
 *
 * Throws at start-up without the tags, auth (`slugMap.users`) and listed
 * collections. Its `order` runs it after the plugins that add them and after
 * the profile plugin, whose erasure and memorialization fields it reads.
 *
 * @example
 * ```ts
 * subscriptionPlugin({
 *   access: {
 *     manageIssueRecords: isAdmin,
 *     manageSubscribers: isAdmin,
 *     removeSuppressions: isAdmin,
 *     readIssues: isAdmin,
 *     resendIssues: isAdmin,
 *   },
 *   collections: ['posts'],
 * })
 * ```
 */
export const subscriptionPlugin = definePlugin<SubscriptionOptions>({
  slug: SUBSCRIPTION_PLUGIN_SLUG,
  order: PLUGIN_ORDER.onModules,
  plugin: ({ config: payloadConfig, options, plugins }) => {
    assertPermissionsGiven(
      'subscription',
      SUBSCRIPTION_PERMISSIONS,
      options.access,
    )
    const resolved = resolveSubscriptionOptions(options)
    subscriptionOptionsStore.remember(payloadConfig, resolved)
    // The admin panel's strings; the app's own value for a key wins.
    mergeTranslations(payloadConfig, translations)

    const own = [
      createIssuesCollection(resolved),
      createSubscribersCollection(resolved),
      Suppressions,
    ]
    payloadConfig.collections = [
      ...(payloadConfig.collections ?? []),
      ...(resolved.disabled ? own.map(inert) : own),
    ]
    // A task's slug is stored in Payload's jobs table, so the tasks stay
    // when disabled and a queued one mails nothing; only the digest loses its
    // schedule.
    const digests = collectDigestsTask(resolved)
    payloadConfig.jobs = {
      ...payloadConfig.jobs,
      tasks: [
        ...(payloadConfig.jobs?.tasks ?? []),
        sendIssueTask(resolved),
        resolved.disabled ? { ...digests, schedule: undefined } : digests,
        scheduleIssueTask,
        deleteUnconfirmedTask,
      ],
    }

    // The extended collections must already be in the config. When disabled,
    // they keep the plugin's fields, and a publish mails nothing.
    tagsExtension(resolved.slugMap.tags)(payloadConfig)
    const contentSearch = CONTENT_SEARCH_SLUG in plugins
    for (const collection of resolved.collections) {
      sourceExtension(resolved, collection.slug, contentSearch)(payloadConfig)
    }
    usersExtension(resolved.slugMap.users)(payloadConfig)
    // Bounce and complaint reports add addresses to the do-not-mail list,
    // so the webhook stays when disabled.
    payloadConfig.endpoints = [
      ...(payloadConfig.endpoints ?? []),
      resendWebhookEndpoint,
    ]
    if (resolved.disabled) return payloadConfig

    // The plugin locks issues, which needs transactions: warn at start-up
    // where the database opens none.
    const { onInit: earlier } = payloadConfig
    payloadConfig.onInit = async (payload) => {
      await earlier?.(payload)
      await warnWithoutTransactions(payload, 'subscription')
      if (!getSubscriptionOptions(payload).postalAddress) {
        payload.logger.warn(
          'subscription: no postal address is set, so newsletter issues carry none; anti-spam laws ask for one (the `postalAddress` option)',
        )
      } else if ((await readPostalAddressLines(payload))?.length === 0) {
        payload.logger.warn(
          'subscription: the `postalAddress` option returned no address, so newsletter issues carry none; anti-spam laws ask for one',
        )
      }
    }
    return payloadConfig
  },
})
