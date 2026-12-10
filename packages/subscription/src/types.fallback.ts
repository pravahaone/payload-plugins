/*
 * The subscription module's documents where the site has generated no
 * types: the fallbacks `ResolveDocument` (`./types.ts`) stands
 * in with. They are the module's
 * own shape (what `pnpm generate:types` writes for the dev config), with
 * ids widened to `number | string`, since a site chooses its id type, the
 * listed collections' documents untyped, since a site lists its own, and
 * the auth collection reduced to what the module reads of it. A field the
 * module's own code reads that is missing here fails
 * `check:types:untyped`, so this file is kept to what is read; a field
 * nothing reads may stay. Derived by `tools/scripts/fallback-types.mjs`
 * from `scripts/fallback-types.config.mjs`, never edited by hand;
 * `check:types:fallback` says when it is stale.
 *
 * Types only: nothing here runs, and nothing here imports a file that does.
 */
import type { JsonObject, TypeWithID } from 'payload'

/** A document of a collection the site listed, untyped. */
type UntypedDocument = JsonObject & TypeWithID

export interface TagUntyped {
  id: number | string
  title: string
  slug: string
  newsletter?: {
    subscribable?: boolean | null
    description?: string | null
    frequency?: ('immediate' | 'daily' | 'weekly') | null
  }
  createdBy?: {
    relationTo: 'users'
    value: number | string | UserUntyped
  } | null
  updatedBy?: {
    relationTo: 'users'
    value: number | string | UserUntyped
  } | null
  updatedAt: string
  createdAt: string
}
export interface UserUntyped {
  id: number | string
  name?: string | null
  preferredLocale?: string | null
  email: string
  emailVerified?: boolean | null
  minorRestrictedAt?: string | null
  memorializedAt?: string | null
  deletedAt?: string | null
}
export interface IssueUntyped {
  id: number | string
  title: string
  kind: 'publish' | 'resend' | 'digest' | 'reminder'
  reason?: string | null
  source?: {
    relationTo: string
    value: number | string | UntypedDocument
  } | null
  items?:
    | {
        relationTo: string
        value: number | string | UntypedDocument
      }[]
    | null
  except?:
    | {
        [k: string]: unknown
      }
    | unknown[]
    | string
    | number
    | boolean
    | null
  tags: (number | string | TagUntyped)[]
  status: 'scheduled' | 'sending' | 'sent' | 'failed'
  sendAt?: string | null
  content?:
    | {
        [k: string]: unknown
      }
    | unknown[]
    | string
    | number
    | boolean
    | null
  recipientCount?: number | null
  sentCount?: number | null
  failedCount?: number | null
  lastRecipientId?: string | null
  startedAt?: string | null
  sentAt?: string | null
  lastError?: string | null
  createdBy?: {
    relationTo: 'users'
    value: number | string | UserUntyped
  } | null
  updatedBy?: {
    relationTo: 'users'
    value: number | string | UserUntyped
  } | null
  updatedAt: string
  createdAt: string
  deletedAt?: string | null
}
export interface SubscriberUntyped {
  id: number | string
  email: string
  name?: string | null
  preferredLocale?: string | null
  account?: (number | string | null) | UserUntyped
  subscriptions?:
    | {
        tag: number | string | TagUntyped
        status: 'pending' | 'subscribed' | 'unsubscribed'
        requestedAt?: string | null
        confirmedAt?: string | null
        unsubscribedAt?: string | null
        source?: string | null
        noticeVersion?: string | null
        locale?: string | null
        id?: string | null
      }[]
    | null
  confirmationTokenHash?: string | null
  confirmationExpiresAt?: string | null
  createdBy?: {
    relationTo: 'users'
    value: number | string | UserUntyped
  } | null
  updatedBy?: {
    relationTo: 'users'
    value: number | string | UserUntyped
  } | null
  updatedAt: string
  createdAt: string
}
export interface SuppressionUntyped {
  id: number | string
  email: string
  reason: 'unsubscribed' | 'bounced' | 'complained' | 'erased' | 'manual'
  note?: string | null
  createdBy?: {
    relationTo: 'users'
    value: number | string | UserUntyped
  } | null
  updatedBy?: {
    relationTo: 'users'
    value: number | string | UserUntyped
  } | null
  updatedAt: string
  createdAt: string
}
