import { viewPaths } from '@better-auth-ui/core'
import { emailOtpPlugin } from '@better-auth-ui/core/plugins/email-otp'
import { magicLinkPlugin } from '@better-auth-ui/core/plugins/magic-link'
import { twoFactorPlugin } from '@better-auth-ui/core/plugins/two-factor'

/**
 * The path segment of the sign-up by emailed link, a screen of its own under
 * `/<locale>/login/`.
 */
export const LINK_SIGN_UP_PATH = 'link-sign-up'

/**
 * Returns every path segment the sign-in screens answer under
 * `/<locale>/login/`: the library's own views, those of the Better Auth
 * plugins this plugin registers that add one (magic link, email code, the
 * two-factor challenge), and the sign-up by emailed link. The page reads it
 * for its static params and refuses any other segment.
 */
export const getAuthViewPaths = (): string[] => [
  ...new Set([
    LINK_SIGN_UP_PATH,
    ...Object.values(viewPaths.auth),
    ...Object.values(magicLinkPlugin().viewPaths?.auth ?? {}),
    ...Object.values(emailOtpPlugin({ signIn: true }).viewPaths?.auth ?? {}),
    ...Object.values(twoFactorPlugin().viewPaths?.auth ?? {}),
  ]),
]

/**
 * Returns the sign-in page in `locale`, coming back to `redirectTo`, a path in
 * the app, once signed in.
 */
export const buildSignInPath = (locale: string, redirectTo?: string): string =>
  `/${locale}/login/${viewPaths.auth.signIn}${redirectTo ? `?${new URLSearchParams({ redirectTo })}` : ''}`

/**
 * Returns the sign-up page in `locale`, coming back to `redirectTo` once the
 * account is made and signed in.
 */
export const buildSignUpPath = (locale: string, redirectTo?: string): string =>
  `/${locale}/login/${viewPaths.auth.signUp}${redirectTo ? `?${new URLSearchParams({ redirectTo })}` : ''}`
