import type { Access, PayloadRequest } from 'payload'

import { permissionChecks } from '@pravahaone/shared/payload'

import { profileOptions, type ProfileAccess } from './options'

/** One of the permissions a site gives for the plugin. */
type PermissionName = keyof ProfileAccess

const checks = permissionChecks<PermissionName>(
  'profile',
  (payload) => profileOptions(payload).access,
)

/** Whether the request's person holds any of the permissions, and access by them. */
export const { can, hasAnyPermission } = checks
const { canFieldLevel } = checks

type Asking = Pick<PayloadRequest, 'payload' | 'user'>

/** Whether the request's user writes records about people: notes, documents, the journal. */
export const writeUserRecords = (req: Asking): boolean =>
  hasAnyPermission(req, 'writeUserRecords', 'manageUserRecords')

/** Whether the request's user may delete a record about a person, or change a colleague's. */
export const manageUserRecords = (req: Asking): boolean =>
  hasAnyPermission(req, 'manageUserRecords')

/** Whether the request's user may correct another person's record. */
export const updateUsers = (req: Asking): boolean =>
  hasAnyPermission(req, 'updateUsers')

/** Whether the request's user may change what proves who a person is. The superuser's. */
export const manageCredentials = (req: Asking): boolean =>
  hasAnyPermission(req, 'manageCredentials')

export const canWriteUserRecords = can('writeUserRecords', 'manageUserRecords')
export const canManageUserRecords = can('manageUserRecords')
export const canMerge = can('mergeUsers', 'manageUserRecords')

/** A field on `users` only whoever reads people reads; its holder does not. */
export const readUsersFieldLevel = canFieldLevel('readUsers')
/** A field on `users` only whoever edits people writes; its holder does not. */
export const updateUsersFieldLevel = canFieldLevel('updateUsers')
/** A field on `users` that proves who the person is. */
export const manageCredentialsFieldLevel = canFieldLevel('manageCredentials')

/** Nobody, whoever they are: the operation is closed, and only the Local API writes. */
export const nobody: Access = () => false
