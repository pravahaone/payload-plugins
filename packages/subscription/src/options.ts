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
} from './digests/digest-schedule'
import { DEFAULT_TAGS_SLUG } from './slugs'

/**
 * A permission the app gives: a function that answers whether the request's
 * person may do something. It is called with the person and the config
 * alone and answers at once, so the app can pass the same function where
 * Payload takes an `Access`.
 */
export type Permission = (args: {
  req: Pick<PayloadRequest, 'payload' | 'user'>
}) => boolean

/** The permissions over the mailings and the do-not-mail list. */
export type SubscriptionAccess = {
  /**
   * Whether the person may create, change or delete an issue by hand, and
   * read a subscriber's confirmation token fields.
   */
  manageIssueRecords: Permission
  /**
   * Whether the person may read, add, change and delete subscribers, and read
   * and add to the do-not-mail list.
   */
  manageSubscribers: Permission
  /**
   * Whether the person may delete or change an entry of the do-not-mail list,
   * which lets mail reach that address again.
   */
  removeSuppressions: Permission
  /**
   * Whether the person may read the issues, preview a second send and cancel
   * a scheduled issue.
   */
  readIssues: Permission
  /**
   * Whether the person may send a published document again, resume a failed
   * send and send themselves a test of a document.
   */
  resendIssues: Permission
}

/** The parts of a listed document that make an issue's message. */
export type IssueContent = {
  /** The rich-text body. */
  body: unknown
  /** Names credited under the heading. */
  byline?: string
  /** The rich-text image node or media document shown above the heading. */
  image?: unknown
  /** The inbox preview line, shown beside the subject. */
  preheader?: string
  /** The subject line, which is also the heading. */
  subject: string
  /** The page the message is a copy of, when the document has one. */
  webPath?: string
}

/** Why an issue is sent: a first publish, a resend, a digest or a reminder. */
export type IssueKind = 'digest' | 'publish' | 'reminder' | 'resend'

/** What a listed collection's `toIssue` is told beside the document. */
type ToIssueArgs = { kind: IssueKind; payload: Payload }

/**
 * A collection whose published documents mail their tags' subscribers: its
 * slug, or an object for a collection of another shape. A slug alone reads
 * `title`, `content`, `heroImage`, `meta.description`, the authors and
 * `slug`, as the posts of Payload's website template have them, and the tags
 * in `tags`.
 */
export type SubscriptionCollection =
  | CollectionSlug
  | {
      /**
       * Whether a subscriber gets a document only if the collection's read
       * access lets their account read it, or lets a visitor read it where
       * they have none; `false` mails it to every subscriber of its tags.
       * @default true
       */
      readersOnly?: boolean
      /** The collection's slug. */
      slug: CollectionSlug
      /**
       * A function that returns an issue's content from a document, or `null`
       * where the document is nothing to send now (the issue is then
       * dropped). Without it, the fields a slug alone reads.
       */
      toIssue?: (
        doc: Record<string, unknown>,
        locale: string,
        args: ToIssueArgs,
      ) => IssueContent | null | Promise<IssueContent | null>
      /**
       * The field that relates a document to the tags (`categories` in
       * Payload's website template).
       * @default 'tags'
       */
      tagsField?: string
    }

/** The sender's name and postal address, one line per `addressLines` entry. */
type PostalAddress = { addressLines?: string[]; name?: string }

/** The plugin's options. */
export type SubscriptionOptions = {
  /**
   * The permissions over the mailings and the do-not-mail list; a member
   * always manages their own subscriptions.
   */
  access: SubscriptionAccess
  /**
   * The path of the account page with the preference center.
   * @default '/account/notifications'
   */
  accountPath?: string
  /**
   * Email renderers by block slug. A block with none becomes a link to the
   * document's page; a document with no page and such a block is not sent.
   * @default {}
   */
  blocks?: Record<string, BlockRenderer>
  /**
   * How many minutes a new issue waits before it sends, while staff may
   * cancel it; `0` sends at the next run of the job queue.
   * @default 15
   */
  cancelWindowMinutes?: number
  /** The captcha check on the subscribe form. */
  captcha?: {
    /**
     * A function that checks a visitor's subscribe request, given the token
     * the page sent and the action (`'subscribe'`); `ok: false` refuses.
     * Without it, the form is not checked.
     */
    verify?: (
      token: null | string,
      action: string,
    ) => Promise<{ ok: boolean; reason?: string }>
  }
  /**
   * The collections whose documents mail on first publish.
   * @default []
   */
  collections?: SubscriptionCollection[]
  /**
   * A function that returns the version of the privacy notice a subscriber is
   * shown, stored with each request to subscribe.
   */
  currentNoticeVersion?: (payload: BasePayload) => Promise<null | string>
  /**
   * When digests go out: the hour in the app's time zone
   * (`admin.timezones.defaultTimezone`, else UTC) and, for weekly ones, the
   * day.
   * @default { hour: 7, weekday: 1 }
   */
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
  /**
   * A function that returns the organization's name and postal address, which
   * every issue's footer prints as anti-spam laws ask; without it, the plugin
   * warns at start-up.
   */
  postalAddress?: (
    payload: BasePayload,
    req?: PayloadRequest,
  ) => Promise<null | PostalAddress>
  /**
   * The address replies go to; where empty, the sender's own.
   * @default ''
   */
  replyTo?: string
  /**
   * Whether only a signed-in account may use the subscribe form's endpoint. A
   * visitor's request is refused with `401`, and nothing of it is stored or
   * mailed. The confirmation and unsubscribe links work without a session
   * either way.
   * @default false
   */
  requireAccount?: boolean
  /** The slugs of the app's collections the plugin points at. */
  slugMap?: {
    /**
     * The collection subscriptions point at.
     * @default 'tags'
     */
    tags?: CollectionSlug
    /**
     * The app's auth collection, whose accounts a subscriber may be linked to.
     * @default 'users'
     */
    users?: CollectionSlug
  }
  /** The Resend delivery webhook. */
  webhook?: {
    /**
     * The secret Resend signs each delivery event with; without it, the
     * webhook answers `500`, so Resend retries the events.
     */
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
  requireAccount: boolean
  slugMap: { tags: CollectionSlug; users: CollectionSlug }
  webhook: { secret: string }
}

const DEFAULT_CANCEL_WINDOW_MINUTES = 15
const DEFAULT_ACCOUNT_PATH = '/account/notifications'

/** Returns the options as the plugin uses them, each with its default. */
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
  requireAccount: options.requireAccount ?? false,
  slugMap: {
    tags: options.slugMap?.tags ?? (DEFAULT_TAGS_SLUG as CollectionSlug),
    users: options.slugMap?.users ?? 'users',
  },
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
export const getSubscriptionOptions = subscriptionOptionsStore.read
