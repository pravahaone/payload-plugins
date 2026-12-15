import type { HonorificOption } from '@pravahaone/payload-fields/name'

import {
  getProfileOptions,
  type Honorific,
  type ProfileOptionsSource,
} from '../options'

/**
 * Returns the titles the app offers, its own or the built-in ones, as the
 * plugin resolved them, for the app's name forms and checkout.
 */
export const getDeclaredHonorifics = (
  source: ProfileOptionsSource,
): readonly Honorific[] => getProfileOptions(source).honorifics

/**
 * Returns the suffixes the app offers, its own or the built-in ones, as
 * the plugin resolved them, for the app's name forms.
 */
export const getDeclaredHonorificSuffixes = (
  source: ProfileOptionsSource,
): readonly HonorificOption[] => getProfileOptions(source).honorificSuffixes
