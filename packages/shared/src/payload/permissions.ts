import type { Access, FieldAccess, Payload, PayloadRequest } from 'payload'

/** A permission an app gives, also passed as Payload's `Access`. */
export type Permission = (args: {
  req: Pick<PayloadRequest, 'payload' | 'user'>
}) => boolean

/**
 * Returns a permission's answer, refusing one that is not true or false:
 * a promise or a `Where` would read as yes. `where` names the plugin.
 */
export const requirePermissionAnswer = (
  where: string,
  permission: string,
  answer: unknown,
): boolean => {
  if (typeof answer === 'boolean') return answer
  const got = answer instanceof Promise ? 'a promise' : typeof answer
  throw new Error(
    `${where}: ${permission} must answer true or false at once, not ${got}.`,
  )
}

/**
 * Returns a plugin's checks over the permissions `accessOf` reads from the
 * request's config: `hasAnyPermission`, and `can` and `canFieldLevel` for
 * collection and field access, each true when any named permission is.
 *
 * @example
 * createPermissionChecks('store', (payload) => getStoreOptions(payload).access)
 */
export const createPermissionChecks = <Name extends string>(
  plugin: string,
  accessOf: (payload: Payload) => Readonly<Record<Name, Permission>>,
) => {
  const hasAnyPermission = (
    req: Pick<PayloadRequest, 'payload' | 'user'>,
    ...permissions: Name[]
  ): boolean => {
    const access = accessOf(req.payload)
    return permissions.some((name) =>
      requirePermissionAnswer(plugin, `\`${name}\``, access[name]({ req })),
    )
  }
  return {
    can:
      (...permissions: Name[]): Access =>
      ({ req }) =>
        hasAnyPermission(req, ...permissions),
    canFieldLevel:
      (...permissions: Name[]): FieldAccess =>
      ({ req }) =>
        hasAnyPermission(req, ...permissions),
    hasAnyPermission,
  }
}
