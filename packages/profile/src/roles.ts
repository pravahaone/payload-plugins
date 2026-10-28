import type { ProfileAccess } from './options'

/**
 * What a Pravaha site passes to `fromRoles` as `access`: the capability
 * that answers each of the plugin's permissions.
 */
export const PROFILE_PERMISSIONS = {
  manageCredentials: 'profile.manageCredentials',
  updateUsers: 'profile.updateUsers',
  eraseUsers: 'profile.eraseUsers',
  writeUserRecords: 'profile.writeUserRecords',
  manageUserRecords: 'profile.manageUserRecords',
  memorializeUsers: 'profile.memorializeUsers',
  mergeUsers: 'profile.mergeUsers',
  readUsers: 'profile.readUsers',
  reassignUserRecords: 'profile.reassignUserRecords',
} as const satisfies Record<keyof ProfileAccess, string>
