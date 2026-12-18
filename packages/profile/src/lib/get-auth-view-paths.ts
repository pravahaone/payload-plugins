import { viewPaths } from '@better-auth-ui/core'
import { emailOtpPlugin } from '@better-auth-ui/core/plugins/email-otp'
import { magicLinkPlugin } from '@better-auth-ui/core/plugins/magic-link'
import { twoFactorPlugin } from '@better-auth-ui/core/plugins/two-factor'

/** The sign-up by emailed link's path segment under `/<locale>/login/`. */
export const LINK_SIGN_UP_PATH = 'link-sign-up'

/**
 * Returns every path segment the sign-in screens answer under
 * `/<locale>/login/`. Given the site's `signIn` options, the emailed link's
 * and the emailed code's screens are left out where the way is off. The
 * password's stay: the library sends them to sign-in.
 */
export const getAuthViewPaths = ({
  emailCode = true,
  emailLink = true,
}: {
  emailCode?: boolean
  emailLink?: boolean
} = {}): string[] => [
  ...new Set([
    ...(emailLink ? [LINK_SIGN_UP_PATH] : []),
    ...Object.values(viewPaths.auth),
    ...(emailLink
      ? Object.values(magicLinkPlugin().viewPaths?.auth ?? {})
      : []),
    ...(emailCode
      ? Object.values(emailOtpPlugin({ signIn: true }).viewPaths?.auth ?? {})
      : []),
    ...Object.values(twoFactorPlugin().viewPaths?.auth ?? {}),
  ]),
]

/** Returns the sign-in page in `locale`, coming back to `redirectTo` once signed in. */
export const buildSignInPath = (locale: string, redirectTo?: string): string =>
  `/${locale}/login/${viewPaths.auth.signIn}${redirectTo ? `?${new URLSearchParams({ redirectTo })}` : ''}`

/**
 * Returns the sign-up page in `locale`, coming back to `redirectTo` once the
 * account is made and signed in: the sign-up by emailed link on a site whose
 * `signIn` options have passwords off and the emailed link on.
 */
export const buildSignUpPath = (
  locale: string,
  redirectTo?: string,
  { emailLink = true, password = true } = {},
): string =>
  `/${locale}/login/${password || !emailLink ? viewPaths.auth.signUp : LINK_SIGN_UP_PATH}${redirectTo ? `?${new URLSearchParams({ redirectTo })}` : ''}`
