import { definePlugin, type Config } from 'payload'

import { PLUGIN_ORDER } from '@pravahaone/shared/payload'

import { withSender } from './delivery/sender'
import { deleteFailedMailTask, deliverEmailTask } from './jobs/deliver-email'
import {
  messagingOptionsStore,
  resolveMessagingOptions,
  type MessagingOptions,
} from './options'

/** The plugin's slug, under which other plugins find it in `plugins`. */
export const MESSAGING_PLUGIN_SLUG = '@pravahaone/payload-messaging'

declare module 'payload' {
  interface RegisteredPlugins {
    [MESSAGING_PLUGIN_SLUG]: MessagingOptions
  }
}

/**
 * Adds message delivery to a Payload app, for every plugin's mail and text
 * messages. Email goes through Payload's `config.email`, whose adapter the
 * plugin wraps so that the sender falls back to the app's name and address.
 * Text messages go through `@elghaied/payload-plugin-sms`'s
 * `payload.sendSMS`; `sendSms` refuses without it. Mail written inside a
 * write waits on the `mail` queue until the write commits.
 *
 * @example
 * ```ts
 * plugins: [messagingPlugin({ site: { name: 'Example' } })]
 * ```
 */
export const messagingPlugin = definePlugin<MessagingOptions | undefined>({
  slug: MESSAGING_PLUGIN_SLUG,
  order: PLUGIN_ORDER.delivery,
  plugin: ({ config: payloadConfig, options = {} }) => {
    const resolved = resolveMessagingOptions(options)
    messagingOptionsStore.remember(payloadConfig, resolved)
    // Task slugs are the values of the `payload-jobs` collection's
    // `taskSlug`, so a disabled plugin keeps both tasks, the cleanup
    // unscheduled, and the schema stays the same.
    payloadConfig.jobs = {
      ...payloadConfig.jobs,
      tasks: [
        ...(payloadConfig.jobs?.tasks ?? []),
        deliverEmailTask as never,
        (resolved.disabled
          ? { ...deleteFailedMailTask, schedule: undefined }
          : deleteFailedMailTask) as never,
      ],
    }
    if (resolved.disabled) return payloadConfig

    warnOfNoServerUrl(payloadConfig)
    installEmail(payloadConfig)
    return payloadConfig
  },
})

/**
 * Warns at start-up where Payload's `serverURL` is not set: every link in
 * mail is built on it, as Payload's own links are.
 */
const warnOfNoServerUrl = (payloadConfig: Config): void => {
  const previous = payloadConfig.onInit
  payloadConfig.onInit = async (payload) => {
    await previous?.(payload)
    if (payload.config.serverURL) return
    payload.logger.warn(
      'messaging: serverURL is not set, so the links in mail, feeds and payment returns have no address.',
    )
  }
}

/** Wraps the app's adapter, or the promise of one, with {@link withSender}. */
const installEmail = (payloadConfig: Config): void => {
  const given = payloadConfig.email
  if (!given) return
  payloadConfig.email =
    given instanceof Promise
      ? given.then((adapter) => withSender(adapter))
      : withSender(given)
}
