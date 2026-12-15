import {
  getProfileOptions,
  type MemberPolicy,
  type ProfileOptionsSource,
} from '../options'

/** Returns the member policy the plugin was installed with. */
export const getMemberPolicy = (source: ProfileOptionsSource): MemberPolicy =>
  getProfileOptions(source).memberPolicy
