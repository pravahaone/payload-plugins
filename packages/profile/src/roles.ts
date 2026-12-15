import type { ProfileAccess } from './options'

/**
 * The plugin's permissions, each with the capability name an app that grants
 * access by role maps to it.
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
