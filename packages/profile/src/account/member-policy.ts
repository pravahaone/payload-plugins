import {
  profileOptions,
  type MemberPolicy,
  type ProfileOptionsSource,
} from '../options'

/** Returns the member policy the plugin was installed with. */
export const memberPolicy = (source: ProfileOptionsSource): MemberPolicy =>
  profileOptions(source).memberPolicy
