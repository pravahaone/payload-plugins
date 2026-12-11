/**
 * The plugin's document types through Payload's `GeneratedTypes`
 * augmentation: the app's generated types where it has them, else the
 * plugin's fallback types (`types.fallback.ts`). Types only.
 *
 * @packageDocumentation
 */
import type { ResolveDocument } from '@pravahaone/shared/payload'

import type {
  PendingEmailLinkUntyped,
  UserDocumentUntyped,
  UserJournalUntyped,
  UserMergeRequestUntyped,
  UserNoteUntyped,
  UserUntyped,
} from './types.fallback'

/** A document of the `users` collection. */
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
