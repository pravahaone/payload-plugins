import { i18n, locales } from '@better-auth/i18n'
import type { BetterAuthPlugin } from 'better-auth'

import { getRequestLanguage, type SanitizedConfig } from 'payload'
import { parseCookies } from 'payload/shared'

import type { AuthDeps } from './database-hooks'

type Dictionary = Record<string, string>

/**
 * Better Auth's dictionaries with the app's merged over them: an app
 * overrides a message, or adds a language Better Auth has none for.
 */
export const authDictionaries = (
  added: Readonly<Record<string, Dictionary>>,
): Record<string, Dictionary> => {
  const dictionaries: Record<string, Dictionary> = {
    ...(locales as unknown as Record<string, Dictionary>),
  }
  for (const [code, dictionary] of Object.entries(added)) {
    dictionaries[code] = { ...dictionaries[code], ...dictionary }
  }
  return dictionaries
}

/**
 * Returns the dictionary's code for a language: itself, else its base
 * language's (`de` for `de-AT`).
 */
const dictionaryFor = (
  dictionaries: Readonly<Record<string, Dictionary>>,
  language: string | undefined,
): string | undefined => {
  if (!language) return undefined
  if (language in dictionaries) return language
  const base = language.split('-')[0]!
  return base in dictionaries ? base : undefined
}

/**
 * Returns the language a refusal is worded in. A page's request names the
 * page's language in `Content-Language`, which the app's auth client sends; it
 * is taken where a dictionary has it. Otherwise, as for the admin panel, it is
 * Payload's `getRequestLanguage`: the `payload-lng` cookie, then
 * `Accept-Language`, among the config's `supportedLanguages`, else its fallback
 * language.
 */
export const errorLanguage = (
  config: SanitizedConfig,
  headers: Headers,
  dictionaries: Readonly<Record<string, Dictionary>>,
): string => {
  const page = dictionaryFor(
    dictionaries,
    headers.get('content-language')?.split(',')[0]?.trim(),
  )
  if (page) return page
  const language = getRequestLanguage({
    config,
    cookies: parseCookies(headers),
    headers,
  })
  return dictionaryFor(dictionaries, language) ?? language
}

/** Better Auth's refusals in the language `errorLanguage` picks. */
export const errorLanguagePlugin = ({
  getPayload,
  options,
}: AuthDeps): BetterAuthPlugin => {
  const translations = authDictionaries(options.auth.translations)
  return i18n({
    detection: ['callback'],
    getLocale: (ctx) =>
      ctx.headers
        ? errorLanguage(getPayload().config, ctx.headers, translations)
        : null,
    translations,
  })
}
