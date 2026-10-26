import type { Access, FieldAccess, PayloadRequest } from 'payload'

import { locationOptions, type LocationAccess } from './options'

/** One of the permissions the app gives for the plugin. */
type PermissionName = keyof LocationAccess

/**
 * Whether the site answers yes for the request's person to any of the
 * permissions, read from the request's own config. A permission answers at once:
 * a promise or a `Where` would read as yes, so either is refused.
 */
const hasAnyPermission = (
  req: Pick<PayloadRequest, 'payload' | 'user'>,
  ...permissions: PermissionName[]
): boolean => {
  const { access } = locationOptions(req.payload)
  return permissions.some((name) => {
    const answer: unknown = access[name]({ req })
    if (typeof answer === 'boolean') return answer
    throw new Error(
      `location: the permission \`${name}\` answered ${answer instanceof Promise ? 'a promise' : typeof answer}; a permission answers true or false at once.`,
    )
  })
}

/** Collection access by any of the permissions. */
export const can =
  (...permissions: PermissionName[]): Access =>
  ({ req }) =>
    hasAnyPermission(req, ...permissions)

/** Field access by any of the permissions. */
export const canFieldLevel =
  (...permissions: PermissionName[]): FieldAccess =>
  ({ req }) =>
    hasAnyPermission(req, ...permissions)

/** Anyone: every location and legal entity is public content. */
export const anyone: Access = () => true
