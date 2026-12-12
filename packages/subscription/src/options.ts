import type {
  BasePayload,
  CollectionSlug,
  Payload,
  PayloadRequest,
} from 'payload'

import type { BlockRenderer } from '@pravahaone/payload-messaging/email'
import { defineOptionsStore } from '@pravahaone/shared/payload'

import {
  DEFAULT_DIGEST_SCHEDULE,
  type DigestSchedule,
} from './digests/schedule'
import { DEFAULT_TAGS_SLUG } from './slugs'

/**
 * A permission the site gives: may the request's person do this? Asked
 * with the person and the config alone and answered at once, so a site
 * passes the same function where Payload takes an `Access`.
 */
export type Permission = (args: {
  req: Pick<PayloadRequest, 'payload' | 'user'>
}) => boolean

/** Who manages the mailings and the do-not-mail list: required, as ecommerce's staff access is. */
export type SubscriptionAccess = {
  /** Writes or removes an issue's record by hand, and reads a subscriber's tokens. */
  manageIssueRecords: Permission
  /** Manages the subscriber list and the do-not-mail list: reads them, adds an address and corrects a row. */
  manageSubscribers: Permission
  /** Removes an address from the do-not-mail list, making it mailable again. */
  removeSuppressions: Permission
  /** Reads what was sent, to whom and when, and withdraws a scheduled issue. */
  readIssues: Permission
  /** Sends a published document again to every subscriber of its tags. */
  resendIssues: Permission
}

/** What a listed document contributes to the message it becomes. */
export type IssueContent = {
  body: unknown
  /** Names credited under the heading. */
  byline?: string
  /** The rich-text image node or media document shown above the heading. */
  image?: unknown
  /** The inbox preview line, shown beside the subject. */
  preheader?: string
  subject: string
  /** The page the message is a copy of, when the document has one. */
  webPath?: string
}

/** Why an issue is sent: a first publish, a staff resend, a digest, or a reminder. */
export type IssueKind = 'digest' | 'publish' | 'reminder' | 'resend'

/** What a listed collection's `toIssue` is told beside the document. */
type ToIssueArgs = { kind: IssueKind; payload: Payload }

/**
 * A collection whose published documents mail their tags' subscribers: a
 * bare slug reads `title`, `content`, `heroImage`, `meta.description`,
 * the byline and `slug`, the posts of Payload's website template, and
 * finds a document's tags in its `tags` field; `toIssue` reads any
 * other shape, or `null` where the document is nothing to send now (the
 * issue is then dropped), and `tagsField` names the field that relates a document
 * to the tags (`categories` in the template). A subscriber gets the
 * document only if the collection's read access lets their account read
 * it, or lets a visitor read it where they have none; `readersOnly: false`
 * mails it to every subscriber of its tags.
 */
export type SubscriptionCollection =
  | CollectionSlug
  | {
      readersOnly?: boolean
      slug: CollectionSlug
      toIssue?: (
        doc: Record<string, unknown>,
        locale: string,
        args: ToIssueArgs,
      ) => IssueContent | null | Promise<IssueContent | null>
      tagsField?: string
    }

/** Who sends the mailings and where they can be written to: a name and an address, one line each. */
type PostalAddress = { addressLines?: string[]; name?: string }

/** The plugin's options, set by the site and never read from the environment. */
export type SubscriptionOptions = {
  /** Who works the mailings and the do-not-mail list; a member keeps their own subscriptions whatever it says. */
  access: SubscriptionAccess
  /** The account page holding the preference center. Default `/account/notifications`. */
  accountPath?: string
  /** Mail renderers by block slug; a body with a block that has none is refused, not sent with a gap. */
  blocks?: Record<string, BlockRenderer>
  /** How long a scheduled issue waits, cancellable without trace; zero sends at the next run. */
  cancelWindowMinutes?: number
  captcha?: {
    /**
     * The site's captcha check on a visitor's subscribe request:
     * the token the page sent and the action it was minted for, which
     * refuses with `ok: false`. None leaves the form unchecked.
     */
    verify?: (
      token: null | string,
      action: string,
    ) => Promise<{ ok: boolean; reason?: string }>
  }
  /** The collections whose documents mail on first publish. */
  collections?: SubscriptionCollection[]
  /** The version of the privacy notice a subscriber is shown, stored with each request to subscribe; none stores nothing. */
  currentNoticeVersion?: (payload: BasePayload) => Promise<null | string>
  /** When digests go out: the hour on the site's clock (`admin.timezones.defaultTimezone`, else UTC) and, for weekly ones, the day. */
  digest?: Partial<DigestSchedule>
  /**
   * Whether the plugin adds only its collections, fields and job tasks, so
   * the database schema stays the same, and sends no mail. A send already
   * queued then fails, for staff to resume once the plugin is enabled. What
   * records consent keeps working: unsubscribes, bounce and complaint
   * reports, erasure, and the deletion of unconfirmed addresses.
   * @default false
   */
  disabled?: boolean
  /** The organization's postal address every issue's footer prints, as anti-spam laws ask; none warns at start-up. */
  postalAddress?: (
    payload: BasePayload,
    req?: PayloadRequest,
  ) => Promise<null | PostalAddress>
  /** Where replies go; the sender's own address by default. */
  replyTo?: string
  /** The site's auth collection, whose accounts a subscriber may be linked to. */
  slugs?: { users?: CollectionSlug }
  /** The collection subscriptions point at; the content module's tags by default. */
  tags?: CollectionSlug
  webhook?: {
    /** The secret every delivery event is verified against; absent, the webhook refuses as unconfigured. */
    secret?: string
  }
}

/** Every option with its default applied. */
export type ResolvedSubscriptionOptions = {
  access: SubscriptionAccess
  accountPath: string
  blocks: Record<string, BlockRenderer>
  cancelWindowMinutes: number
  captcha: { verify: NonNullable<SubscriptionOptions['captcha']>['verify'] }
  collections: {
    readersOnly: boolean
    slug: CollectionSlug
    toIssue?: NonNullable<Extract<SubscriptionCollection, object>['toIssue']>
    tagsField: string
  }[]
  currentNoticeVersion: SubscriptionOptions['currentNoticeVersion']
  digest: DigestSchedule
  disabled: boolean
  postalAddress: SubscriptionOptions['postalAddress']
  replyTo: string
  slugs: { users: CollectionSlug }
  tags: CollectionSlug
  webhook: { secret: string }
}

const DEFAULT_CANCEL_WINDOW_MINUTES = 15
const DEFAULT_ACCOUNT_PATH = '/account/notifications'

/** The options as the plugin uses them: each with its default. */
export const resolveSubscriptionOptions = (
  options: SubscriptionOptions,
): ResolvedSubscriptionOptions => ({
  access: options.access,
  accountPath: options.accountPath ?? DEFAULT_ACCOUNT_PATH,
  blocks: options.blocks ?? {},
  cancelWindowMinutes: Math.max(
    0,
    options.cancelWindowMinutes ?? DEFAULT_CANCEL_WINDOW_MINUTES,
  ),
  captcha: { verify: options.captcha?.verify },
  collections: (options.collections ?? []).map((entry) =>
    typeof entry === 'string'
      ? { readersOnly: true, slug: entry, tagsField: 'tags' }
      : {
          ...entry,
          readersOnly: entry.readersOnly ?? true,
          tagsField: entry.tagsField ?? 'tags',
        },
  ),
  currentNoticeVersion: options.currentNoticeVersion,
  digest: { ...DEFAULT_DIGEST_SCHEDULE, ...options.digest },
  disabled: options.disabled ?? false,
  postalAddress: options.postalAddress,
  replyTo: options.replyTo?.trim() ?? '',
  slugs: { users: options.slugs?.users ?? 'users' },
  tags: options.tags ?? (DEFAULT_TAGS_SLUG as CollectionSlug),
  webhook: { secret: options.webhook?.secret ?? '' },
})

const KEY = 'pravaha.subscription'

/** The resolved options, kept on the config and never on a process global. */
export const subscriptionOptionsStore =
  // Where the plugin is not installed, every permission answers false.
  defineOptionsStore<ResolvedSubscriptionOptions>(KEY, () =>
    resolveSubscriptionOptions({
      access: {
        manageIssueRecords: () => false,
        manageSubscribers: () => false,
        removeSuppressions: () => false,
        readIssues: () => false,
        resendIssues: () => false,
      },
    }),
  )

/**
 * Returns the plugin's resolved options, or the defaults where it has not
 * run.
 */
export const subscriptionOptions = subscriptionOptionsStore.read
