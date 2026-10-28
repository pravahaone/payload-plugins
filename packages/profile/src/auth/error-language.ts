import { i18n, locales } from '@better-auth/i18n'
import type { BetterAuthPlugin } from 'better-auth'

import { getRequestLanguage } from 'payload'
import { parseCookies } from 'payload/shared'

import type { AuthDeps } from './database-hooks'

type Dictionary = Record<string, string>

/** Payload's codes for a language Better Auth names by its base code. */
const PAYLOAD_CODES: Record<string, string> = { 'bn-BD': 'bn', 'bn-IN': 'bn' }

/**
 * Better Auth's dictionaries under Payload's language codes, with the
 * site's merged over them: a site overrides a message, or adds one of
 * Payload's languages Better Auth has none for (Tamil).
 */
export const authDictionaries = (
  added: Readonly<Record<string, Dictionary>>,
): Record<string, Dictionary> => {
  const own = locales as unknown as Record<string, Dictionary>
  const dictionaries: Record<string, Dictionary> = { ...own }
  for (const [code, base] of Object.entries(PAYLOAD_CODES)) {
    if (own[base]) dictionaries[code] = own[base]
  }
  for (const [code, dictionary] of Object.entries(added)) {
    dictionaries[code] = { ...dictionaries[code], ...dictionary }
  }
  return dictionaries
}

/**
 * Better Auth's refusals in the language Payload words its own in: Payload's `getRequestLanguage`, so the
 * `payload-lng` cookie, then `Accept-Language`, among the site's
 * `supportedLanguages`, else its fallback language.
 */
export const errorLanguagePlugin = ({
  getPayload,
  options,
}: AuthDeps): BetterAuthPlugin =>
  i18n({
    detection: ['callback'],
    getLocale: (ctx) =>
      ctx.headers
        ? getRequestLanguage({
            config: getPayload().config,
            cookies: parseCookies(ctx.headers),
            headers: ctx.headers,
          })
        : null,
    translations: authDictionaries(options.auth.translations),
  })
