import { createPermissionChecks } from '@pravahaone/shared/payload'

import { getSubscriptionOptions, type SubscriptionAccess } from './options'

/** One of the permissions the app gives for the plugin. */
type PermissionName = keyof SubscriptionAccess

const checks = createPermissionChecks<PermissionName>(
  'subscription',
  (payload) => getSubscriptionOptions(payload).access,
)

/**
 * The plugin's permission checks: `can` and `canFieldLevel` for collection
 * and field access, and `hasAnyPermission`, each true when the request's
 * person holds any of the named permissions.
 */
export const { can, canFieldLevel, hasAnyPermission } = checks
