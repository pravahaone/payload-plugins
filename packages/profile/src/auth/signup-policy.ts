import { getProfileOptions, type ProfileOptionsSource } from '../options'

/**
 * Returns whether an account may be created without a first name: the plugin's
 * `signup.requireFirstName`, off unless the app turns it on. A blank name falls
 * back to the email's local part (`getSignUpNameFallback`); `familyName` stays
 * optional either way, since a mononym is a real name.
 */
export const isFirstNameRequiredOnSignup = (
  source: ProfileOptionsSource,
): boolean => getProfileOptions(source).signup.requireFirstName
