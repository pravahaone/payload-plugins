import { createPermissionChecks } from '@pravahaone/shared/payload'

import { getPaymentOptions, type PaymentAccess } from './options'

/** One of the permissions the app gives for the plugin. */
type PermissionName = keyof PaymentAccess

const checks = createPermissionChecks<PermissionName>(
  'payment',
  (payload) => getPaymentOptions(payload).access,
)

/**
 * Returns whether the request's person holds any of the named permissions
 * (`hasAnyPermission`), or that answer as Payload field access
 * (`canFieldLevel`).
 */
export const { canFieldLevel, hasAnyPermission } = checks
