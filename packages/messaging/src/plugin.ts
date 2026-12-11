import { definePlugin, type Config } from 'payload'

import { PLUGIN_ORDER } from '@pravahaone/shared/payload'

import { withSender } from './delivery/sender'
import { deleteFailedMailTask, deliverEmailTask } from './jobs/deliver-email'
import {
  messagingOptionsStore,
  resolveMessagingOptions,
  type MessagingOptions,
} from './options'

/** The plugin's slug, as `config.plugins` names it and other plugins find it by. */
export const MESSAGING_PLUGIN_SLUG = '@pravahaone/payload-messaging'

declare module 'payload' {
  interface RegisteredPlugins {
    [MESSAGING_PLUGIN_SLUG]: MessagingOptions
  }
}

/**
 * Delivery for every module's messages. Email is Payload's own: the site
 * sets `config.email` and this plugin wraps whatever adapter it finds there
 * so the sender falls back to the site's own name and address. Text
 * messages are `@elghaied/payload-plugin-sms`'s `payload.sendSMS`, which
 * the site installs with its gateway; `sendSms` refuses where it did
 * not, and `smsConfigured` says so first. A message written inside a
 * write waits on the `mail` queue for the write to commit
 * (`messagingDeliverEmail`). It tells a platform nothing of itself.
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
 * Every link in mail is built on Payload's `serverURL`, as Payload's own
 * links are; without it a link has no address, said once at init as
 * Payload says it has no email adapter.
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

/** The site's adapter, wrapped; an adapter may arrive as a promise (Nodemailer's does). */
const installEmail = (payloadConfig: Config): void => {
  const given = payloadConfig.email
  if (!given) return
  payloadConfig.email =
    given instanceof Promise
      ? given.then((adapter) => withSender(adapter))
      : withSender(given)
}
