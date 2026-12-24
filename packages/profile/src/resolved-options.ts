/**
 * The plugin's resolved options, the sign-in cookies' fixed lifetimes, which
 * a cookie policy may state, and the default rules of `users`, without
 * loading the rest of the plugin.
 *
 * @packageDocumentation
 */
export { defaultUsersAccess } from './access'
export { COOKIE_DAYS } from './auth/lifetimes'
export { getProfileGenderOptions, getProfileOptions } from './options'
