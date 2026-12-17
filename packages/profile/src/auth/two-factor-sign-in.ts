import type { BasePayload } from 'payload'

import { isSiteLocale } from '@pravahaone/shared/payload'

import type { AuthDeps } from './database-hooks'
import {
  isMailboxRefused,
  createStrongerMethodRefusal,
  TWO_FACTOR_SIGN_IN_CODE,
} from './second-step'

export { TWO_FACTOR_SIGN_IN_CODE }

/** The routes that open a session on the mailbox alone. */
const MAILBOX_DOORS = new Set([
  '/magic-link/verify',
  '/sign-in/email-otp',
  '/verify-email',
  '/email-otp/verify-email',
])

/** What the refusal reads of the route a session is being opened by. */
type Route = {
  context: { options: { onAPIError?: { errorURL?: string } } }
  headers?: Headers
  method?: string
  path?: string
  query?: Record<string, unknown>
  redirect: (url: string) => unknown
}

/**
 * Returns the error page in the language of the page a link was asked from,
 * the first segment of its `callbackURL` (`/{locale}/account`) where that is
 * one of the app's locales; else the page as configured.
 */
const localizeErrorPage = (
  payload: BasePayload,
  errorPage: string,
  callbackURL: unknown,
): string => {
  if (typeof callbackURL !== 'string') return errorPage
  try {
    const locale = new URL(callbackURL, 'http://relative').pathname.split(
      '/',
    )[1]
    if (!isSiteLocale(payload, locale)) return errorPage
    const page = new URL(errorPage)
    page.pathname = `/${locale}${page.pathname}`
    return page.href
  } catch {
    return errorPage
  }
}

/**
 * Refuses a session on the mailbox alone to an account with a passkey or an
 * authenticator app, unless `twoFactor.emailAndTextFallback` is on; Google,
 * Apple, a passkey and a password with its second step come by other routes and
 * pass, whoever the account is. Run from `databaseHooks.session.create.before`:
 * by then the person has proven the mailbox, so the refusal tells a stranger
 * nothing, and the link or code they asked for was sent as anyone's is. A link
 * opened from mail lands on the sign-in error page; a form is answered with the
 * sentence to show.
 */
export const assertNoSingleFactorSignIn = async (
  session: unknown,
  route: null | Route,
  deps: Pick<AuthDeps, 'getPayload' | 'options'>,
): Promise<void> => {
  if (!route?.path || !MAILBOX_DOORS.has(route.path)) return

  const userId = (session as { userId?: unknown })?.userId
  if (typeof userId !== 'string' && typeof userId !== 'number') return

  const payload = deps.getPayload()
  const user = await payload.findByID({
    collection: 'users',
    id: String(userId),
    depth: 0,
    disableErrors: true,
    overrideAccess: true,
  })

  if (!user) return

  if (!(await isMailboxRefused(payload, user.id))) return

  const errorPage = route.context.options.onAPIError?.errorURL
  if (route.method === 'GET' && errorPage) {
    const page = localizeErrorPage(payload, errorPage, route.query?.callbackURL)
    throw route.redirect(`${page}?error=${TWO_FACTOR_SIGN_IN_CODE}`)
  }

  throw await createStrongerMethodRefusal(payload, {
    headers: route.headers,
    preferred: (user as { preferredLocale?: unknown }).preferredLocale,
  })
}
