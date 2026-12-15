import type { BasePayload } from 'payload'

import { getDefaultLocale, isSiteLocale } from '@pravahaone/shared/payload'

/**
 * Resets a signing-in user's `preferredLocale` to `defaultLocale` where it is
 * no longer one of the app's `locales`, and records the old value in
 * `localeResetFrom` for the account page's notice. Runs from
 * `databaseHooks.session.create.before`, after `blockMemorializedSignIn`. A
 * side effect only: it never blocks the sign-in, and fails open and silent on
 * error.
 */
export const reconcileLocaleOnSignIn = async (
  session: unknown,
  payload: BasePayload,
): Promise<void> => {
  const userId = (session as { userId?: string })?.userId

  if (userId === undefined || userId === null || userId === '') return

  try {
    const user = await payload.findByID({
      collection: 'users',
      id: String(userId),
      depth: 0,
      disableErrors: true,
      overrideAccess: true,
      select: { preferredLocale: true },
    })

    const storedLocale = user?.preferredLocale

    // Nothing set, or a locale the app still offers. Checked against the
    // current list: the column can still hold a locale since removed.
    if (!storedLocale || isSiteLocale(payload, storedLocale)) return

    await payload.update({
      collection: 'users',
      id: String(userId),
      depth: 0,
      overrideAccess: true,
      data: {
        preferredLocale: getDefaultLocale(payload) as never,
        localeResetFrom: storedLocale,
      },
    })
  } catch (error) {
    payload.logger.error({
      err: error,
      msg:
        'Could not check/reconcile preferredLocale at sign-in; leaving it ' +
        'as-is. A user whose selected locale was removed may not see the ' +
        'reset notice until their next sign-in.',
    })
  }
}
