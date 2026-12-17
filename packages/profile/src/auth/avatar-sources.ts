import type { BetterAuthPlugin } from 'better-auth'
import {
  APIError,
  createAuthMiddleware,
  getSessionFromCtx,
} from 'better-auth/api'

import { getAvatarImageSrc, isUploadedAvatar } from '../lib/avatar-src'
import { getProfileOptions } from '../options'
import type { AuthDeps } from './database-hooks'
import { createAuthErrorTranslator } from './resolve-error-language'

/**
 * The longest `image` the plugin stores, in characters: twice the 4,096
 * Better Auth UI shrinks a picture to in the browser, a number it does not
 * export. A request written by hand skips the browser.
 */
export const MAX_AVATAR_LENGTH = 8192

/** Better Auth's error code for a user it did not update. */
const NOT_UPDATED = 'FAILED_TO_UPDATE_USER'

/** The part of the `/get-session` response that carries the picture. */
type SessionAnswer = { user?: { image?: null | string } } | null | undefined

/**
 * Returns the Better Auth plugin that applies the `avatars` options to
 * `/update-user` and `/get-session`. `/update-user` refuses an `image` longer
 * than `MAX_AVATAR_LENGTH` with `FAILED_TO_UPDATE_USER`: only the browser
 * makes a picture small, and a request written by hand skips the browser.
 * With `avatars.upload` off it refuses a new uploaded picture the same way.
 * In both cases the picture an account already has may be sent again or
 * removed.
 * `/get-session` returns `user.image` as null when the stored picture's
 * source is off. The stored value is not changed.
 */
export const avatarSourcesPlugin = (
  deps: Pick<AuthDeps, 'getPayload' | 'options'>,
): BetterAuthPlugin => {
  const word = createAuthErrorTranslator(deps)
  const getSources = () => getProfileOptions(deps.getPayload()).avatars
  return {
    id: 'pravaha-avatar-sources',
    hooks: {
      after: [
        {
          matcher: (ctx) => ctx.path === '/get-session',
          handler: createAuthMiddleware(async (ctx) => {
            const answer = ctx.context.returned as SessionAnswer
            const image = answer?.user?.image
            if (!image || getAvatarImageSrc({ image }, getSources())) return
            return ctx.json({
              ...answer,
              user: { ...answer.user, image: null },
            })
          }),
        },
      ],
      before: [
        {
          matcher: (ctx) => ctx.path === '/update-user',
          handler: createAuthMiddleware(async (ctx) => {
            const image = (ctx.body as { image?: unknown } | undefined)?.image
            if (typeof image !== 'string') return
            const fits = image.length <= MAX_AVATAR_LENGTH
            if (fits && (!isUploadedAvatar(image) || getSources().upload)) {
              return
            }
            const session = await getSessionFromCtx(ctx)
            // No session: the endpoint's own middleware refuses it.
            if (!session || session.user.image === image) return
            // server-string: worded in the request's language, with its code
            throw new APIError('BAD_REQUEST', {
              code: NOT_UPDATED,
              message: word(NOT_UPDATED, ctx.headers),
            })
          }),
        },
      ],
    },
  }
}
