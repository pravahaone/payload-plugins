import { getProfileOptions, type ProfileOptionsSource } from '../options'

/**
 * Returns where a signed-in visitor lands when the URL names no `?redirectTo=`:
 * the plugin's `signup.defaultPostLoginPath` (`''` or a path such as
 * `/account`), for the caller to prefix with its locale.
 */
export const getDefaultPostLoginPath = (source: ProfileOptionsSource): string =>
  getProfileOptions(source).signup.defaultPostLoginPath
