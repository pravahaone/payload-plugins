/*
 * Document types of the subscription module, resolved through Payload's
 * `GeneratedTypes` augmentation rather than a generated file of this
 * package: a site's `payload-types.ts` describes these collections
 * with whatever its other modules add, and the module's code must accept
 * exactly that shape. Inside this package, `dev/payload-types.ts` provides
 * the augmentation; in a site, its own generated types do; in a site
 * that has generated none, the fallbacks in `types.fallback.ts` stand in
 * (`ResolveDocument` below, the ecommerce plugin's construction).
 *
 * Types only: nothing here runs, and nothing here imports a file that does.
 */
import type { GeneratedTypes } from 'payload'

import type {
  IssueUntyped,
  SubscriberUntyped,
  SuppressionUntyped,
  TagUntyped,
  UserUntyped,
} from './types.fallback'

/** The site's generated type for a slug, else the fallback. */
type ResolveDocument<Slug extends string, Fallback> = GeneratedTypes extends {
  collections: { [K in Slug]: infer Doc }
}
  ? Doc
  : Fallback

export type Issue = ResolveDocument<'issues', IssueUntyped>
/** An address the module mails: its consent record, its tokens and the account it is linked to. */
export type Subscriber = ResolveDocument<'subscribers', SubscriberUntyped>
/** An address that is not mailed. */
export type Suppression = ResolveDocument<'suppressions', SuppressionUntyped>
/** The tag people subscribe to, with the group the module adds. */
export type Tag = ResolveDocument<'tags', TagUntyped>
/** The site's auth collection, as the module reads it: the address, the language and the stamps that stop mail. */
export type User = ResolveDocument<'users', UserUntyped>

/** One row of a subscriber's per-tag consent record. */
export type Subscription = NonNullable<Subscriber['subscriptions']>[number]
