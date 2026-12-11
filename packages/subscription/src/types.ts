/**
 * The document types of the plugin's collections and of those it reads. Each
 * is the app's generated type, with whatever its other plugins add, else the
 * fallback in `types.fallback.ts` where the app has generated none. Types
 * only: nothing here runs, and nothing here imports a file that does.
 *
 * @packageDocumentation
 */
import type { ResolveDocument } from '@pravahaone/shared/payload'

import type {
  IssueUntyped,
  SubscriberUntyped,
  SuppressionUntyped,
  TagUntyped,
  UserUntyped,
} from './types.fallback'

/** One send of a document or a digest: what went out, to whom, and how far. */
export type Issue = ResolveDocument<'issues', IssueUntyped>
/**
 * An address the plugin mails: its subscriptions, its tokens and the account
 * it is linked to.
 */
export type Subscriber = ResolveDocument<'subscribers', SubscriberUntyped>
/** An address that is not mailed. */
export type Suppression = ResolveDocument<'suppressions', SuppressionUntyped>
/** The tag people subscribe to, with the group the plugin adds. */
export type Tag = ResolveDocument<'tags', TagUntyped>
/**
 * An account of the app's auth collection, as the plugin reads it: the
 * address, the language and the dates that stop mail.
 */
export type User = ResolveDocument<'users', UserUntyped>

/** One row of a subscriber's per-tag consent record. */
export type Subscription = NonNullable<Subscriber['subscriptions']>[number]
