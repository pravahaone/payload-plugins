import { APIError, type Endpoint } from 'payload'

import { getDefaultLocale, isSiteLocale } from '@pravahaone/shared/payload'

import { hasAnyPermission } from '../../access'
import { getAuth } from '../../auth/instance'
import { getSiteOrigin } from '../../lib/site-origin'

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
      throw new APIError('Only staff may resend a verification email.', 403)
    }

    if (!id) throw new APIError('Missing user id.', 400)

    // Null only where there is no such account; a database fault throws.
    const user = await payload.findByID({
      collection: 'users',
      id: String(id),
      depth: 0,
      disableErrors: true,
      overrideAccess: true,
      req,
    })
    if (!user) throw new APIError('User not found.', 404)

    // The person may have verified since the page loaded.
    if (user.emailVerified) {
      return Response.json({ ok: true, alreadyVerified: true })
    }

    const auth = getAuth(payload)
    const locale = isSiteLocale(payload, user.preferredLocale)
      ? user.preferredLocale
      : getDefaultLocale(payload)

    try {
      await auth.api.sendVerificationEmail({
        body: {
          email: user.email,
          callbackURL: `${getSiteOrigin(payload)}/${locale}/account`,
        },
      })
    } catch (error) {
      payload.logger.error(
        { err: error, userId: user.id },
        'resend-verification: sendVerificationEmail call failed',
      )

      // Public: the admin panel shows this sentence rather than Payload's
      // generic one; the cause is in the log above.
      throw new APIError(
        'Could not send the verification email. Try again.',
        500,
        null,
        true,
      )
    }

    return Response.json({ ok: true })
  },
}
