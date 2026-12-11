import type { BasePayload } from 'payload'

import { defineOptionsStore } from '@pravahaone/shared/payload'

import type { BulkMailer } from './delivery/bulk/types'
import { NEUTRAL_THEME, type MailTheme } from './email/theme'

/** The site's name and contact address, as the site keeps them, in a locale where it keeps them in several. */
export type SiteIdentity = (
  payload: BasePayload,
  locale: string | undefined,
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
 * What the plugin is told, once, by whoever installs it; every provider
 * arrives as an adapter with its own credentials, and the transactional one
 * is Payload's own `config.email`.
 */
export type MessagingOptions = {
  /**
   * Whether the plugin is off. Its job tasks stay, so the schema stays the
   * same, and other plugins' mail goes at once through `config.email`.
   * @default false
   */
  disabled?: boolean
  /** Outbound mail beyond the send itself. */
  mail?: {
    /** Runs a task after the response is sent, Next's `after`; without it the job queue's scheduled run sends mail. */
    afterResponse?: (task: () => Promise<void>) => void
    /** What sends a mailing to many at once: `resendBulk({ apiKey })` or a site's own; without one, only the sink. */
    bulk?: BulkMailer
    /** Days a message that failed for good is kept (who it was for and its subject), then deleted; 30 unless said, `false` to keep. */
    failedJobDays?: false | number
    /** Who a message comes from where it names none; else the `site.identity`'s name and address. */
    sender?: { address?: string; name?: string }
    /** A directory every message is also written to as JSON, for tests; it holds live credentials, so development only. */
    sink?: string
  }
  /** Strings over the plugins' own for mail and text messages, as `AppMessages` describes; Payload's `i18n.translations` stays the admin panel's. */
  messages?: AppMessages
  /** The site as a message names it and the look mail wears. */
  site?: {
    /** Read at send time, so an editor's rename reaches the next message: the name where `name` gives none, and the sender's name and address where `mail.sender` gives none. */
    identity?: SiteIdentity
    /** A fixed name, over `identity`'s; the origin's host where neither gives one. */
    name?: string
    /** The look mail wears, or the look at a moment (a seasonal palette); the neutral look where none is given. */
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
    identity: SiteIdentity | undefined
    /** The look mail wears at a moment. */
    look: (now: Date) => MailTheme
    name: string | undefined
  }
}

const DEFAULT_FAILED_JOB_DAYS = 30

/** The options with their defaults. */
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
    look: lookOf(options.site?.theme),
    name: options.site?.name?.trim() || undefined,
  },
})

const lookOf = (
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
export const messagingOptions = messagingOptionsStore.read
