import { defaultAuthLocale, matchAuthLocale } from '@better-auth-ui/core'
import { emailOtpPlugin } from '@better-auth-ui/core/plugins/email-otp'
import { lastLoginMethodPlugin } from '@better-auth-ui/core/plugins/last-login-method'
import { magicLinkPlugin } from '@better-auth-ui/core/plugins/magic-link'
import { passkeyPlugin } from '@better-auth-ui/core/plugins/passkey'
import { twoFactorPlugin } from '@better-auth-ui/core/plugins/two-factor'

/** The languages the sign-in library ships a translation of its screens in. */
export const LIBRARY_LOCALE_PACKS = [
  'de-DE',
  'es-ES',
  'fr-FR',
  'pt-BR',
] as const

const SUPPORTED = LIBRARY_LOCALE_PACKS.map((languageTag: string) => ({
  languageTag,
  localization: defaultAuthLocale.localization,
}))

/**
 * Returns the library's translation a site language is shown in, by the
 * library's own matcher (`es-MX` reads `es-ES`), or undefined where it has
 * none and its English shows.
 */
export const matchLibraryPack = (
  locale: string,
): (typeof LIBRARY_LOCALE_PACKS)[number] | undefined => {
  const { languageTag } = matchAuthLocale({
    fallback: defaultAuthLocale,
    requested: locale,
    supported: SUPPORTED,
  })
  return LIBRARY_LOCALE_PACKS.find((tag) => tag === languageTag)
}

/** Returns whether the library translates its screens into a site language. */
export const hasLibraryPack = (locale: string): boolean =>
  matchLibraryPack(locale) !== undefined

// The library writes an argument `{{name}}`; the message files write `{name}`.
const toICU = (value: unknown): unknown => {
  if (typeof value === 'string') return value.replace(/\{\{(\w+)\}\}/g, '{$1}')
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [key, toICU(entry)]),
    )
  }
  return value
}

/**
 * Returns the library's own English for the sign-in and security screens,
 * shaped as `profile.authUI` of the page messages takes it: its core
 * strings, and each plugin's under the plugin's id, for the ways in the
 * site's `signIn` options have on. The second step and the mark of the way
 * last used are on every site. Read
 * from the installed library, so no copy of it is kept.
 */
export const getLibraryStrings = ({
  emailCode = true,
  emailLink = true,
  passkey = true,
}: {
  emailCode?: boolean
  emailLink?: boolean
  passkey?: boolean
} = {}): { core: object; plugins: Record<string, object> } => {
  const used = [
    ...(emailLink ? [magicLinkPlugin()] : []),
    ...(emailCode ? [emailOtpPlugin({ signIn: true })] : []),
    twoFactorPlugin(),
    ...(passkey ? [passkeyPlugin()] : []),
    lastLoginMethodPlugin(),
  ]
  return toICU({
    core: defaultAuthLocale.localization,
    plugins: Object.fromEntries(
      used.map((plugin) => [plugin.id, plugin.localization ?? {}]),
    ),
  }) as { core: object; plugins: Record<string, object> }
}
