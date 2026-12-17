import type { Payload } from 'payload'

import { getProfileOptions } from '../options'

/**
 * Returns the origin of the links the plugin mails: Payload's `serverURL`,
 * else `auth.baseUrl`, the origin of the links in auth emails. Without
 * either a link is relative.
 */
export const getSiteOrigin = (payload: Payload): string =>
  (
    payload.config.serverURL ||
    getProfileOptions(payload).auth.baseUrl ||
    ''
  ).replace(/\/+$/, '')
