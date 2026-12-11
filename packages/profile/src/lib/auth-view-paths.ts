import { viewPaths } from '@better-auth-ui/core'
import { emailOtpPlugin } from '@better-auth-ui/core/plugins/email-otp'
import { magicLinkPlugin } from '@better-auth-ui/core/plugins/magic-link'
import { twoFactorPlugin } from '@better-auth-ui/core/plugins/two-factor'

/**
 * Every path segment the sign-in screens answer under `/<locale>/login/`:
 * the library's own views and those of the plugins profile runs that add
 * one (magic link, email code, the two-factor challenge). The page reads it
 * for its static params and refuses any other segment.
 */
export const authViewPaths = (): string[] => [
  ...new Set([
    ...Object.values(viewPaths.auth),
    ...Object.values(magicLinkPlugin().viewPaths?.auth ?? {}),
    ...Object.values(emailOtpPlugin({ signIn: true }).viewPaths?.auth ?? {}),
    ...Object.values(twoFactorPlugin().viewPaths?.auth ?? {}),
  ]),
]

/**
 * The sign-in page in `locale`, coming back to `redirectTo`, a path on the
 * site, once signed in.
 */
export const signInPath = (locale: string, redirectTo?: string): string =>
  `/${locale}/login/${viewPaths.auth.signIn}${redirectTo ? `?${new URLSearchParams({ redirectTo })}` : ''}`

/** The sign-up page in `locale`, coming back to `redirectTo` once the account is made and signed in. */
export const signUpPath = (locale: string, redirectTo?: string): string =>
  `/${locale}/login/${viewPaths.auth.signUp}${redirectTo ? `?${new URLSearchParams({ redirectTo })}` : ''}`
