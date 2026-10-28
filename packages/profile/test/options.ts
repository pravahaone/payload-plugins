import type { Config } from 'payload'

import {
  profileOptionsStore,
  resolveProfileOptions,
  type ProfileAccess,
} from '../src/options'
import { PROFILE_PERMISSIONS } from '../src/roles'

type Options = Parameters<typeof resolveProfileOptions>[0]

/** A person a test signs in: `may` names the permissions the site answers yes to for them, every one for `'all'`. */
export type TestUser = {
  id?: string
  may?: 'all' | readonly (keyof ProfileAccess)[]
}

/** The site's permissions as a test passes them, each read off the person asked about. */
export const testPermissions = Object.fromEntries(
  Object.keys(PROFILE_PERMISSIONS).map((name) => [
    name,
    ({ req }: { req: { user?: unknown } }) => {
      const may = (req.user as null | TestUser | undefined)?.may
      return (
        may === 'all' || (may?.includes(name as keyof ProfileAccess) ?? false)
      )
    },
  ]),
) as unknown as ProfileAccess

/** A config carrying the plugin's options, as the plugin leaves them. */
export const configWith = (options: Options = {}): Config => {
  const config = {} as Config
  profileOptionsStore.remember(config, resolveProfileOptions(options))
  return config
}

/** What a stand-in Payload needs for the options to be read from it. */
export const payloadWith = (options: Options = {}) => ({
  collections: {},
  config: configWith(options),
})
