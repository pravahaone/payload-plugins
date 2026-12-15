import type { LocationAccess } from './options'

/**
 * The plugin's permissions, each with the capability name an app that grants
 * access by role maps to it.
 */
export const LOCATION_PERMISSIONS = {
  updateTimezones: 'location.updateTimezones',
  manageActivities: 'location.manageActivities',
  manageLegalEntities: 'location.manageLegalEntities',
  manageLocations: 'location.manageLocations',
} as const satisfies Record<keyof LocationAccess, string>
