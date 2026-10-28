import type { BasePayload } from 'payload'

/**
 * Refuses a session to a memorialized account: its owner has died and can
 * consent to nothing, so a live credential is a liability. A closed account
 * needs no such guard, its trashed row being invisible to Better Auth; a
 * memorialized one is live. Run from `databaseHooks.session.create.before`,
 * where `false` aborts the session (it becomes `null`, not a typed error), it
 * covers every sign-in method at once. Fails open on a database error so an
 * outage locks nobody out; the logged error is how that is noticed.
 */
export const blockMemorializedSignIn = async (
  session: unknown,
  payload: BasePayload,
): Promise<false | undefined> => {
  const userId = (session as { userId?: string })?.userId

  if (userId === undefined || userId === null || userId === '') return undefined

  try {
    const user = await payload.findByID({
      collection: 'users',
      id: String(userId),
      depth: 0,
      // Not needed for a memorialized account alone, but one also closed
      // would otherwise come back empty and be let in.
      trash: true,
      disableErrors: true,
      overrideAccess: true,
      select: { memorializedAt: true },
    })

    if (user?.memorializedAt) {
      payload.logger.warn({
        msg: 'Refused sign-in to a memorialized account',
        userId,
      })

      return false
    }

    return undefined
  } catch (error) {
    payload.logger.error({
      err: error,
      msg:
        'Could not check memorialized state; allowing sign-in. A ' +
        'memorialized account may be able to authenticate until this is ' +
        'resolved.',
    })

    return undefined
  }
}
