import type { CollectionAfterMeHook } from 'payload'

import { getAvatarImageSrc } from '../../lib/avatar-src'
import { getProfileOptions } from '../../options'

/**
 * Adds the picture the member's avatar shows to the `/users/me` answer, as
 * `avatar`: what `getAvatarImageSrc` picks from the account under the
 * `avatars` option, or null for the generated one. A client draws it
 * without reading the app's options, and the email address is hashed for
 * Gravatar on the server.
 */
export const addAvatar: CollectionAfterMeHook = ({ req, response }) => {
  const answer = response as {
    user?: null | { email?: string; image?: null | string }
  }
  return answer.user
    ? {
        ...answer,
        user: {
          ...answer.user,
          avatar:
            getAvatarImageSrc(
              answer.user,
              getProfileOptions(req.payload).avatars,
            ) ?? null,
        },
      }
    : response
}
