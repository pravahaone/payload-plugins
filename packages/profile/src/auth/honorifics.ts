import type { HonorificOption } from '@pravahaone/payload-fields/name'

import {
  profileOptions,
  type Honorific,
  type ProfileOptionsSource,
} from '../options'

/**
 * Returns the titles the app offers, its own or the built-in ones, as the
 * plugin resolved them, for the app's name forms and checkout.
 */
export const declaredHonorifics = (
  source: ProfileOptionsSource,
): readonly Honorific[] => profileOptions(source).honorifics

/**
 * Returns the suffixes the app offers, its own or the built-in ones, as
 * the plugin resolved them, for the app's name forms.
 */
export const declaredHonorificSuffixes = (
  source: ProfileOptionsSource,
): readonly HonorificOption[] => profileOptions(source).honorificSuffixes
