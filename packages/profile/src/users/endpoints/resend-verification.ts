import type { Endpoint } from 'payload'

import { defaultLocaleOf, isSiteLocale } from '@pravahaone/shared/payload'

import { hasAnyPermission } from '../../access'
import { authOf } from '../../auth/instance'

// server-strings: staff — staff resend a verification email from the admin panel

/**
 * The `POST /api/users/:id/resend-verification` endpoint, with which staff
 * resend the verification email to an account whose first one never arrived.
 * Better Auth's call goes without `headers`, since with the staff member's
 * session it throws `EMAIL_MISMATCH`; without one it is the public resend, and
 * this endpoint alone checks who may call it.
 */
export const resendVerificationEndpoint: Endpoint = {
  method: 'post',
  path: '/:id/resend-verification',
  handler: async (req) => {
    const { payload, routeParams } = req
    const id = routeParams?.id as string | undefined

    if (!hasAnyPermission(req, 'writeUserRecords', 'manageUserRecords')) {
      return Response.json(
        { error: 'Only staff may resend a verification email.' },
        { status: 403 },
      )
    }

    if (!id) {
      return Response.json({ error: 'Missing user id.' }, { status: 400 })
    }

    let user

    try {
      user = await payload.findByID({
        collection: 'users',
        id: String(id),
        depth: 0,
        overrideAccess: true,
        req,
      })
    } catch {
      return Response.json({ error: 'User not found.' }, { status: 404 })
    }

    // The person may have verified since the page loaded.
    if (user.emailVerified) {
      return Response.json({ ok: true, alreadyVerified: true })
    }

    const auth = authOf(payload)
    const locale = isSiteLocale(payload, user.preferredLocale)
      ? user.preferredLocale
      : defaultLocaleOf(payload)

    try {
      await auth.api.sendVerificationEmail({
        body: {
          email: user.email,
          callbackURL: `${payload.config.serverURL}/${locale}/account`,
        },
      })
    } catch (error) {
      payload.logger.error(
        { err: error, userId: user.id },
        'resend-verification: sendVerificationEmail call failed',
      )

      return Response.json(
        { error: 'Could not send the verification email. Try again.' },
        { status: 500 },
      )
    }

    return Response.json({ ok: true })
  },
}
