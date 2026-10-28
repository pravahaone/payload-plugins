import type { Access, FieldAccess, PayloadRequest } from 'payload'

import { profileOptions, type ProfileAccess } from './options'

/** One of the permissions a site gives for the plugin. */
type PermissionName = keyof ProfileAccess

/**
 * Whether the site answers yes for the request's person to any of the
 * permissions, read from the request's own config. A permission answers at once:
 * a promise or a `Where` would read as yes, so either is refused.
 */
export const hasAnyPermission = (
  req: Pick<PayloadRequest, 'payload' | 'user'>,
  ...permissions: PermissionName[]
): boolean => {
  const { access } = profileOptions(req.payload)
  return permissions.some((name) => {
    const answer: unknown = access[name]({ req })
    if (typeof answer === 'boolean') return answer
    throw new Error(
      `profile: the permission \`${name}\` answered ${answer instanceof Promise ? 'a promise' : typeof answer}; a permission answers true or false at once.`,
    )
  })
}

/** Collection access by any of the permissions. */
export const can =
  (...permissions: PermissionName[]): Access =>
  ({ req }) =>
    hasAnyPermission(req, ...permissions)

/** Field access by any of the permissions. */
const canFieldLevel =
  (...permissions: PermissionName[]): FieldAccess =>
  ({ req }) =>
    hasAnyPermission(req, ...permissions)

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
