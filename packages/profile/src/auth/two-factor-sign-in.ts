import { APIError } from 'better-auth/api'

import type { PayloadRequest } from 'payload'

import { emailLocaleFor } from '../email/context'
import { profileMessages, type ProfileMessages } from '../messages'
import type { AuthDeps } from './database-hooks'

/** The routes that open a session on a mailbox or a provider alone. */
const SINGLE_FACTOR_DOORS = new Set([
  '/magic-link/verify',
  '/sign-in/email-otp',
  '/verify-email',
  '/email-otp/verify-email',
  '/callback/:id',
  '/sign-in/social',
])

/** The refusal's code, which the sign-in error page words. */
export const TWO_FACTOR_SIGN_IN_CODE = 'SIGN_IN_NEEDS_TWO_FACTORS'

/** What the refusal reads of the route a session is being opened by. */
type Route = {
  context: { options: { onAPIError?: { errorURL?: string } } }
  method?: string
  path?: string
  redirect: (url: string) => unknown
}

/**
 * Refuses a session on a mailbox or a provider alone to an account the site
 * says signs in with two factors (`auth.requireTwoFactor`). Its password then
 * its code, and a passkey, come by other routes and pass. Run from
 * `databaseHooks.session.create.before`: by then the person has proven the
 * mailbox or the provider, so the refusal tells a stranger nothing, and the
 * link or code they asked for was sent as anyone's is. A link opened from
 * mail lands on the sign-in error page; a form is answered with the sentence
 * to show.
 */
export const refuseSingleFactorSignIn = async (
  session: unknown,
  route: null | Route,
  { getPayload, options }: Pick<AuthDeps, 'getPayload' | 'options'>,
): Promise<void> => {
  if (!route?.path || !SINGLE_FACTOR_DOORS.has(route.path)) return

  const userId = (session as { userId?: unknown })?.userId
  if (typeof userId !== 'string' && typeof userId !== 'number') return

  const payload = getPayload()
  const user = await payload.findByID({
    collection: 'users',
    id: String(userId),
    depth: 0,
    disableErrors: true,
    overrideAccess: true,
  })

  if (!user) return

  const req = { payload, user } as Pick<PayloadRequest, 'payload' | 'user'>
  if (!options.auth.requireTwoFactor({ req })) return

  const errorPage = route.context.options.onAPIError?.errorURL
  if (route.method === 'GET' && errorPage) {
    throw route.redirect(`${errorPage}?error=${TWO_FACTOR_SIGN_IN_CODE}`)
  }

  const locale = emailLocaleFor(payload, {
    preferred: (user as { preferredLocale?: unknown }).preferredLocale,
  })
  const messages = (await profileMessages(locale)) as ProfileMessages
  throw new APIError('FORBIDDEN', {
    code: TWO_FACTOR_SIGN_IN_CODE,
    message: messages.profile.auth.oauthErrors.twoFactorsNeeded,
  })
}
