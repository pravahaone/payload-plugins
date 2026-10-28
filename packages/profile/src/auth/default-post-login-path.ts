import { profileOptions, type ProfileOptionsSource } from '../options'

/**
 * Where a signed-in visitor lands when the URL names no `?redirectTo=`: the
 * plugin's `signup.defaultPostLoginPath` (`''` or a path such as
 * `/account`), for the caller to prefix with its locale.
 */
export const defaultPostLoginPath = (source: ProfileOptionsSource): string =>
  profileOptions(source).signup.defaultPostLoginPath
