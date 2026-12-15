import type {
  CollectionAfterChangeHook,
  CollectionBeforeChangeHook,
} from 'payload'

import { createRefusalError } from '@pravahaone/shared/payload'

import { hasAnyPermission } from '../../access'
import type { User } from '../../types'

/** Returns whether a write takes a closed account out of the trash. */
const restores = (
  data: Partial<User> | undefined,
  before: Partial<User> | undefined,
): boolean => Boolean(before?.deletedAt) && data?.deletedAt === null

/**
 * Refuses a write that restores a closed account unless the user holds
 * `manageCredentials`, where Payload asks only for update access: restoring
 * gives someone a way in again. A write
 * with no user (a script) is not refused. An erased account is never
 * restored: it is an empty record kept for what points at it.
 */
export const assertCanRestoreAccount: CollectionBeforeChangeHook<User> = ({
  data,
  originalDoc,
  req,
}) => {
  if (restores(data, originalDoc) && originalDoc?.erasedAt) {
    throw createRefusalError(
      409,
      'profile.refusals.restoreErased',
      'An erased account cannot be restored.',
    )
  }
  if (restores(data, originalDoc) && req.user) {
    if (!hasAnyPermission(req, 'manageCredentials')) {
      throw createRefusalError(
        403,
        'profile.refusals.restoreNeedsCredentials',
        'Restoring a closed account needs the permission to manage sign-in credentials.',
      )
    }
  }
  return data
}

/** Writes the `restored` journal entry, stamped with whoever restored it. */
export const recordRestore: CollectionAfterChangeHook<User> = async ({
  doc,
  previousDoc,
  req,
}) => {
  if (!previousDoc?.deletedAt || doc.deletedAt) return doc
  await req.payload.create({
    collection: 'user-journal',
    data: {
      detail: 'Closed account restored from the trash.',
      event: 'restored',
      user: doc.id,
    },
    depth: 0,
    overrideAccess: true,
    req,
  })
  return doc
}
