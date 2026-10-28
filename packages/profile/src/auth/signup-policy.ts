import { profileOptions, type ProfileOptionsSource } from '../options'

/**
 * Returns whether an account may be created without a first name: the plugin's
 * `signup.requireFirstName`, off unless the app turns it on. A blank name falls
 * back to the email's local part (`signUpNameFallback`); `familyName` stays
 * optional either way, since a mononym is a real name.
 */
export const requireFirstNameOnSignup = (
  source: ProfileOptionsSource,
): boolean => profileOptions(source).signup.requireFirstName
