import { definePlugin, type CollectionConfig, type Endpoint } from 'payload'

import {
  mergeTranslations,
  PLUGIN_ORDER,
  requirePermissions,
  warnWithoutTransactions,
} from '@pravahaone/shared/payload'

import { issues } from './collections/issues'
import { Suppressions } from './collections/suppressions'
import { collectDigestsTask } from './jobs/collect-digests'
import { deleteUnconfirmedTask } from './jobs/delete-unconfirmed'
import { scheduleIssueTask } from './jobs/schedule-issue'
import { sendIssueTask } from './jobs/send-issue'
import { postalAddressLines } from './lib/postal-address'
import {
  resolveSubscriptionOptions,
  subscriptionOptionsStore,
  type SubscriptionOptions,
} from './options'
import { hidePanels } from './panels'
import { SUBSCRIPTION_PERMISSIONS } from './roles'
import { CONTENT_SEARCH_SLUG, sourceExtension } from './sources/extend'
import { subscribersCollection } from './subscribers/collection'
import { unsubscribeEndpoint } from './subscribers/endpoints/unsubscribe'
import { unsubscribeRedirectEndpoint } from './subscribers/endpoints/unsubscribe-redirect'
import { tagsExtension } from './tags/extend'
import { translations } from './translations'
import { usersExtension } from './users/extend'
import { resendWebhookEndpoint } from './webhook/resend'

/** The slug the plugin registers under; the app finds it in `plugins`. */
export const SUBSCRIPTION_PLUGIN_SLUG = '@pravahaone/payload-subscription'

/**
 * The endpoints a disabled plugin keeps: an unsubscribe is a consent
 * record, so the one-click POST and the link in mail already sent still
 * take.
 */
const CONSENT_ENDPOINTS: readonly Endpoint[] = [
  unsubscribeEndpoint,
  unsubscribeRedirectEndpoint,
]

/**
 * Returns one of the plugin's collections as a disabled plugin adds it:
 * no endpoint but the unsubscribe ones, and each panel hidden, since each
 * acts through an endpoint or reports on a send; its rows can still be
 * read and corrected.
 */
const inert = (collection: CollectionConfig): CollectionConfig => ({
  ...collection,
  endpoints: (collection.endpoints || []).filter((endpoint) =>
    CONSENT_ENDPOINTS.includes(endpoint),
  ),
  fields: hidePanels(collection.fields),
})

declare module 'payload' {
  interface RegisteredPlugins {
    [SUBSCRIPTION_PLUGIN_SLUG]: SubscriptionOptions
  }
}

/**
 * Subscriptions as a Payload plugin in the first-party shape:
 * consent and delivery for the content a site publishes. Subscribers, one
 * row per address with per-tag double opt-in and an optional account
 * link, the do-not-mail list that outlives them,
 * the issues that record every send, the resumable batch job, the
 * provider's delivery-event webhook, and the subscriber-facing endpoints.
 * What mails is the listed collections' documents: on first publish, once,
 * to the subscribers of their tags, after a cancel window; again only
 * as a staff action with a reason. It installs the same in any site that
 * brings an auth collection (`slugs.users`) and the tags collection, and
 * tells a platform nothing of itself. It runs after the plugins that add the tags and
 * the listed collections, events included, and after the profile plugin, whose lifecycle
 * fields the users hook reads (`PLUGIN_ORDER.onModules`).
 */
export const subscriptionPlugin = definePlugin<SubscriptionOptions>({
  slug: SUBSCRIPTION_PLUGIN_SLUG,
  order: PLUGIN_ORDER.onModules,
  plugin: ({ config: payloadConfig, options, plugins }) => {
    requirePermissions('subscription', SUBSCRIPTION_PERMISSIONS, options.access)
    const resolved = resolveSubscriptionOptions(options)
    subscriptionOptionsStore.remember(payloadConfig, resolved)
    // The panel's strings, under the `subscription` namespace, for the
    // site's languages; the site's own values win over them.
    mergeTranslations(payloadConfig, translations)

    const own = [
      issues(resolved),
      subscribersCollection(resolved),
      Suppressions,
    ]
    payloadConfig.collections = [
      ...(payloadConfig.collections ?? []),
      ...(resolved.disabled ? own.map(inert) : own),
    ]
    // A task's slug is a value of Payload's jobs table, so the tasks stay
    // when disabled and a queued one mails nothing. The digest loses its
    // schedule; the deletion of unconfirmed addresses keeps it, since the
    // rows stay.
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

    // The collections the plugin extends rather than owns: the tags
    // people subscribe to, each listed source, and the users whose lives
    // stop or move their mail. Each must already be in the config. When
    // disabled, they keep the fields, what guards the plugin's rows and the
    // erasure hook on users, and a listed collection mails nothing on
    // publish.
    tagsExtension(resolved.tags)(payloadConfig)
    const contentSearch = CONTENT_SEARCH_SLUG in plugins
    for (const collection of resolved.collections) {
      sourceExtension(resolved, collection.slug, contentSearch)(payloadConfig)
    }
    usersExtension(resolved.slugs.users)(payloadConfig)
    // Bounce and complaint reports are consent records, so the webhook
    // that suppresses them stays when disabled.
    payloadConfig.endpoints = [
      ...(payloadConfig.endpoints ?? []),
      resendWebhookEndpoint,
    ]
    if (resolved.disabled) return payloadConfig

    // A row lock refuses where no transaction opens; said at boot.
    const { onInit: earlier } = payloadConfig
    payloadConfig.onInit = async (payload) => {
      await earlier?.(payload)
      await warnWithoutTransactions(payload, 'subscription')
      if ((await postalAddressLines(payload)).length === 0) {
        payload.logger.warn(
          'subscription: no postal address is set, so newsletter issues carry none; anti-spam laws ask for one (the `postalAddress` option)',
        )
      }
    }
    return payloadConfig
  },
})
