import type { BasePayload, PayloadRequest } from 'payload'

import { defineOptionsStore } from '@pravahaone/shared/payload'

import type { BulkMailer } from './delivery/bulk/types'
import { NEUTRAL_THEME, type MailTheme } from './email/theme'

/**
 * A function that returns the app's name and contact address, as the app
 * keeps them, in a locale where it keeps them in several. `req` is the
 * request the message is sent within, where there is one: a read made with
 * it joins that request's transaction instead of taking a second
 * connection from the pool while the first one holds a lock.
 */
export type MailIdentity = (
  payload: BasePayload,
  locale: string | undefined,
  req?: PayloadRequest,
) => Promise<{ address?: null | string; name?: null | string }>

/**
 * An app's own strings for mail and text messages, by kind, then locale,
 * then the plugin that sends them (`messaging` for the mail's header and
 * footer): a language the plugins do not ship, or a string reworded. Each
 * is in the shape of that plugin's English file, and a key it leaves out
 * reads the plugin's own, else English.
 */
export type AppMessages = {
  email?: Record<string, Record<string, object>>
  sms?: Record<string, Record<string, object>>
}

/**
 * The messaging plugin's options, set in the app's config. Every provider
 * arrives as an adapter with its own credentials; the transactional one is
 * Payload's own `config.email`.
 */
export type MessagingOptions = {
  /**
   * Whether the plugin is off: mail is then sent at once through
   * `config.email`, not queued with its write, and without the app's sender.
   * Its job tasks stay, so the database schema stays the same.
   * @default false
   */
  disabled?: boolean
  /** Outbound mail beyond the send itself. */
  mail?: {
    /**
     * A function that runs a task after the response is sent, such as Next's
     * `after`. Without it, queued mail waits for the app's scheduled run of
     * Payload's jobs.
     */
    afterResponse?: (task: () => Promise<void>) => void
    /**
     * The mailer that sends a mailing to many at once, `resendBulk({ apiKey })`
     * or the app's own. Without it, a mailing goes only to the sink, and
     * its send fails where there is no sink either.
     */
    bulk?: BulkMailer
    /**
     * How many days a mail job that failed for good is kept, holding only who
     * it was for and its subject, before it is deleted; `false` keeps it.
     * @default 30
     */
    failedJobDays?: false | number
    /**
     * The sender of a message that names none. A part left out is read from
     * `site.identity`, else the email adapter's default.
     */
    sender?: {
      /** The sender's address. */
      address?: string
      /** The sender's name. */
      name?: string
    }
    /**
     * A directory every message is also written to, one JSON file each, for
     * tests. The files hold live sign-in links and codes: for development
     * only.
     */
    sink?: string
  }
  /**
   * The app's own strings for mail and text messages, over the plugins'
   * ({@link AppMessages}). The admin panel's strings stay in Payload's
   * `i18n.translations`.
   */
  messages?: AppMessages
  /** How a message names the app, and how mail looks. */
  site?: {
    /**
     * A function that returns the app's name and contact address, read at
     * send time, so an editor's rename reaches the next message. It gives the
     * name where `name` gives none, and the sender where `mail.sender` gives
     * none.
     */
    identity?: MailIdentity
    /**
     * The app's name in every message, over `identity`'s. Where neither gives
     * one, the host of `serverURL`.
     */
    name?: string
    /**
     * The colors, fonts and corners of mail, or a function that returns them
     * for a moment, such as a seasonal look.
     * @default NEUTRAL_THEME
     */
    theme?: ((now: Date) => MailTheme) | MailTheme
  }
}

/** Every option with its default applied. */
export type ResolvedMessagingOptions = {
  disabled: boolean
  mail: {
    afterResponse: ((task: () => Promise<void>) => void) | undefined
    bulk: BulkMailer | undefined
    failedJobDays: false | number
    sender: { address: string | undefined; name: string | undefined }
    sink: string | undefined
  }
  messages: AppMessages
  site: {
    identity: MailIdentity | undefined
    /** The mail theme at a given moment. */
    look: (now: Date) => MailTheme
    name: string | undefined
  }
}

const DEFAULT_FAILED_JOB_DAYS = 30

/** Returns the options with their defaults applied. */
export const resolveMessagingOptions = (
  options: MessagingOptions = {},
): ResolvedMessagingOptions => ({
  disabled: options.disabled ?? false,
  mail: {
    afterResponse: options.mail?.afterResponse,
    bulk: options.mail?.bulk,
    failedJobDays: options.mail?.failedJobDays ?? DEFAULT_FAILED_JOB_DAYS,
    sender: {
      address: options.mail?.sender?.address?.trim() || undefined,
      name: options.mail?.sender?.name?.trim() || undefined,
    },
    sink: options.mail?.sink?.trim() || undefined,
  },
  messages: options.messages ?? {},
  site: {
    identity: options.site?.identity,
    look: normalizeMailTheme(options.site?.theme),
    name: options.site?.name?.trim() || undefined,
  },
})

const normalizeMailTheme = (
  theme: ((now: Date) => MailTheme) | MailTheme | undefined,
): ((now: Date) => MailTheme) =>
  typeof theme === 'function' ? theme : () => theme ?? NEUTRAL_THEME

const KEY = 'pravaha.messaging'

/**
 * The resolved options, kept on the config for whatever runs later, never on
 * a process global.
 */
export const messagingOptionsStore =
  defineOptionsStore<ResolvedMessagingOptions>(KEY, () =>
    resolveMessagingOptions(),
  )

/**
 * Returns the plugin's resolved options, or the defaults where it has not
 * run.
 */
export const getMessagingOptions = messagingOptionsStore.read
