import {
  profileOptions,
  type Honorific,
  type ProfileOptionsSource,
} from '../options'

/**
 * The titles the site declared beside the built-in ones, as the
 * plugin resolved them, for the site's name forms and checkout.
 */
export const declaredHonorifics = (
  source: ProfileOptionsSource,
): readonly Honorific[] => profileOptions(source).honorifics
