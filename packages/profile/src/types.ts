/*
 * The module's document types through Payload's `GeneratedTypes`
 * augmentation: a site's generated types where it has
 * them, `types.fallback.ts` where it has none. Types only.
 */
import type { GeneratedTypes } from 'payload'

import type {
  PendingEmailLinkUntyped,
  UserDocumentUntyped,
  UserJournalUntyped,
  UserMergeRequestUntyped,
  UserNoteUntyped,
  UserUntyped,
} from './types.fallback'

/** The site's generated type for a slug, else the fallback (the ecommerce plugin's construction). */
type ResolveDocument<Slug extends string, Fallback> = GeneratedTypes extends {
  collections: { [K in Slug]: infer Doc }
}
  ? Doc
  : Fallback

export type User = ResolveDocument<'users', UserUntyped>
export type UserDocument = ResolveDocument<
  'user-documents',
  UserDocumentUntyped
>
/** A line of an account's journal. */
export type UserJournal = ResolveDocument<'user-journal', UserJournalUntyped>
export type UserMergeRequest = ResolveDocument<
  'user-merge-requests',
  UserMergeRequestUntyped
>
/** A staff note on an account. */
export type UserNote = ResolveDocument<'user-notes', UserNoteUntyped>
export type PendingEmailLink = ResolveDocument<
  'pending-email-links',
  PendingEmailLinkUntyped
>

/** A row of `users.emails`, as the plugin stores it. */
export type UserEmailRow = NonNullable<User['emails']>[number]
