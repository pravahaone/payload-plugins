import type { Access } from 'payload'

import { permissionChecks } from '@pravahaone/shared/payload'

import { locationOptions, type LocationAccess } from './options'

/** One of the permissions the app gives for the plugin. */
type PermissionName = keyof LocationAccess

const checks = permissionChecks<PermissionName>(
  'location',
  (payload) => locationOptions(payload).access,
)

/**
 * The permission checks, as an `Access` (`can`) or a field's `access`
 * (`canFieldLevel`): each lets in a person who holds any of the permissions
 * named.
 */
export const { can, canFieldLevel } = checks

/** Lets anyone in, for the legal entities and the activities. */
export const anyone: Access = () => true
