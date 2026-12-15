import type { BasePayload } from 'payload'

import type { User } from '../types'
import { decodeUnverifiedClaims } from './token-claims'

/** An `accounts` row as Better Auth's hooks pass it. */
type CreatedAccount = {
  idToken?: null | string
  providerId?: null | string
  userId?: null | string
}

/**
 * Fills, on a link and on every later sign-in, whichever of `givenName`,
 * `familyName` and `image` is empty from the Google id token on the row, and
 * never overwrites one. Google only, since Apple's token carries no name. A
 * failure is logged and never blocks the sign-in.
 */
export const enrichProfileOnAccountLink = async (
  account: CreatedAccount,
  payload: BasePayload,
): Promise<void> => {
  if (account.providerId !== 'google') return
  if (!account.userId || !account.idToken) return

  const claims = decodeUnverifiedClaims(account.idToken)
  if (!claims) return
  const text = (value: unknown) =>
    typeof value === 'string' && value ? value : undefined
  const given = text(claims.given_name)
  const family = text(claims.family_name)
  const picture = text(claims.picture)

  try {
    const user = (await payload.findByID({
      collection: 'users',
      id: String(account.userId),
      depth: 0,
      disableErrors: true,
      overrideAccess: true,
      select: { familyName: true, givenName: true, image: true },
    })) as Pick<User, 'familyName' | 'givenName' | 'image'> | null

    if (!user) return

    const patch: { familyName?: string; givenName?: string; image?: string } =
      {}

    if (!user.givenName?.trim() && given) patch.givenName = given
    if (!user.familyName?.trim() && family) patch.familyName = family
    if (!user.image && picture) patch.image = picture

    if (Object.keys(patch).length === 0) return

    await payload.update({
      collection: 'users',
      id: String(account.userId),
      data: patch,
      depth: 0,
      overrideAccess: true,
    })
  } catch (error) {
    payload.logger.warn({
      err: error,
      msg:
        'Could not enrich profile from a newly linked Google account. The ' +
        'account is still linked; only the profile backfill was skipped.',
    })
  }
}
