import type { ResolvedProfileOptions } from '../options'

/**
 * Returns the zone the user create hook gives a new account whose `timezone` is
 * unset: the plugin's `signup.defaultTimezone`, or `undefined`, and the account
 * then detects its own live.
 */
export const getSignupDefaultTimezone = (
  options: ResolvedProfileOptions,
): string | undefined => options.signup.defaultTimezone
