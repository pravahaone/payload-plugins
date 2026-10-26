import type { LocationAccess } from './options'

/**
 * What a Pravaha site passes to `fromRoles` as `access`: the capability
 * that answers each of the module's permissions.
 */
export const LOCATION_PERMISSIONS = {
  updateTimeZones: 'location.updateTimeZones',
  manageActivities: 'location.manageActivities',
  manageLegalEntities: 'location.manageLegalEntities',
  manageLocations: 'location.manageLocations',
} as const satisfies Record<keyof LocationAccess, string>
