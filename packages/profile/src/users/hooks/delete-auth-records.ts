import { isolateObjectProperty, type CollectionBeforeDeleteHook } from 'payload'

import { throwOnBulkErrors } from '@pravahaone/shared/payload'

import type { User } from '../../types'
import { normalizeRelationships } from './mirror-relationship-inverse'

/**
 * Collections with a required `user` relationship; `verifications` is keyed
 * by identifier, not user.
 */
const USER_OWNED_AUTH_COLLECTIONS = [
  'accounts',
  'sessions',
  'passkeys',
  // Better Auth's two-factor table, under its Payload slug.
  'twoFactors',
  // Reached only by a hard delete: closure is a soft delete and erasure
  // keeps the row.
  'user-journal',
  'user-notes',
] as const

/**
 * Collections whose required relationship to `users` is named `owner`;
 * arrays on `users` are deleted with the row.
 */
const OWNER_OWNED_COLLECTIONS = ['pending-email-links'] as const

/**
 * Deletes the rows that hold a required relationship to a user, and other
 * profiles' `relationships` edges to it, before the user goes: Payload emits
 * `ON DELETE set null` on that NOT NULL column, so the delete fails otherwise.
 * Every new collection with a required relationship to `users` joins a list
 * above. Passing `req` keeps these in the delete's transaction.
 */
export const deleteAuthRecords: CollectionBeforeDeleteHook = async ({
  id,
  req,
}) => {
  for (const collection of USER_OWNED_AUTH_COLLECTIONS) {
    throwOnBulkErrors(
      await req.payload.delete({
        collection,
        where: { user: { equals: id } },
        req,
        overrideAccess: true,
      }),
    )
  }

  // Another profile's edge to this one, the mirror of its own: a required
  // `relatedUser` in a row of that profile's `relationships`.
  const relating = await req.payload.find({
    collection: 'users',
    depth: 0,
    overrideAccess: true,
    pagination: false,
    req,
    // A closed account's edge counts too: it is in the trash.
    trash: true,
    where: { 'relationships.relatedUser': { equals: id } },
  })
  for (const other of relating.docs as User[]) {
    await req.payload.update({
      collection: 'users',
      context: { skipRelationshipInverseHook: true },
      data: {
        relationships: (other.relationships ?? []).filter(
          (raw) => normalizeRelationships([raw])[0]?.relatedUser !== String(id),
        ),
      },
      depth: 0,
      id: other.id,
      overrideAccess: true,
      req: isolateObjectProperty(req, 'context'),
      trash: true,
    })
  }

  for (const collection of OWNER_OWNED_COLLECTIONS) {
    throwOnBulkErrors(
      await req.payload.delete({
        collection,
        where: { owner: { equals: id } },
        req,
        overrideAccess: true,
      }),
    )
  }
}
