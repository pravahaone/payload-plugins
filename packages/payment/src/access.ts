import { permissionChecks } from '@pravahaone/shared/payload'

import { paymentOptions, type PaymentAccess } from './options'

/** One of the permissions the app gives for the plugin. */
type PermissionName = keyof PaymentAccess

const checks = permissionChecks<PermissionName>(
  'payment',
  (payload) => paymentOptions(payload).access,
)

/**
 * Returns whether the request's person holds any of the named permissions
 * (`hasAnyPermission`), or that answer as Payload field access
 * (`canFieldLevel`).
 */
export const { can, canFieldLevel, hasAnyPermission } = checks
