import type { Access, PayloadRequest } from 'payload'

import { createPermissionChecks } from '@pravahaone/shared/payload'

import {
  getProfileOptions,
  type Permission,
  type ProfileAccess,
} from './options'
import { USERS_SLUG } from './users/base'

/** One of the permissions an app gives for the plugin. */
type PermissionName = keyof ProfileAccess

const checks = createPermissionChecks<PermissionName>(
  'profile',
  (payload) => getProfileOptions(payload).access,
)

/** The permission checks, as a boolean or as an `Access` (`can`). */
export const { can, hasAnyPermission } = checks
const { canFieldLevel } = checks

type Asking = Pick<PayloadRequest, 'payload' | 'user'>

/** Returns whether the request's user may correct another's record. */
export const canUpdateOtherUsers = (req: Asking): boolean =>
  hasAnyPermission(req, 'updateUsers')

/** Returns whether the request's user may change what proves who one is. */
export const canManageCredentials = (req: Asking): boolean =>
  hasAnyPermission(req, 'manageCredentials')

/** Returns whether the user may write notes and documents about people. */
export const canWriteUserRecords: Permission = ({ req }) =>
  hasAnyPermission(req, 'writeUserRecords', 'manageUserRecords')
/** Returns whether the request's user may delete records or edit others'. */
export const canManageUserRecords: Permission = ({ req }) =>
  hasAnyPermission(req, 'manageUserRecords')
export const canMergeUsers = can('mergeUsers', 'manageUserRecords')

/** Lets only a holder of `readUsers` read a `users` field, not its owner. */
export const canReadUsersField = canFieldLevel('readUsers')
/** Lets only a holder of `updateUsers` write a `users` field, not its owner. */
export const canUpdateUsersField = canFieldLevel('updateUsers')
/** Lets only a holder of `manageCredentials` reach a field on `users`. */
export const canManageCredentialsField = canFieldLevel('manageCredentials')

/** Refuses everyone: closed to HTTP, so only the Local API performs it. */
export const nobody: Access = () => false

/** Returns a rule for a holder of `name`, and for others on their own account. */
const ownAccountOr =
  (name: PermissionName): Access =>
  ({ req }) => {
    if (hasAnyPermission(req, name)) return true
    return req.user?.collection === USERS_SLUG
      ? { id: { equals: req.user.id } }
      : false
  }

/**
 * The `users` collection's rule for each operation the app sets none for.
 * Payload's own would let every signed-in user in.
 */
export const defaultUsersAccess = {
  create: can('updateUsers'),
  delete: can('eraseUsers'),
  read: ownAccountOr('readUsers'),
  readVersions: can('readUsers'),
  unlock: can('manageCredentials'),
  update: ownAccountOr('updateUsers'),
}
