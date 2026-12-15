import { i18n, locales } from '@better-auth/i18n'
import type { BetterAuthPlugin } from 'better-auth'

import { getRequestLanguage, type SanitizedConfig } from 'payload'
import { parseCookies } from 'payload/shared'

import { MIN_PASSWORD_LENGTH } from '../lib/password-rules'
import type { AuthDeps } from './database-hooks'

type Dictionary = Record<string, string>

/**
 * The password refusals: a refused password states the rule, and an
 * unchecked one asks the person to try again later.
 */
const PASSWORD_REFUSALS: Readonly<Record<string, Dictionary>> = {
  en: {
    PASSWORD_CHECK_UNAVAILABLE:
      'We could not check this password right now. Please try again in a few minutes.',
    PASSWORD_COMPROMISED:
      'This password is too common or has appeared in a data breach. Choose a different password.',
    PASSWORD_TOO_SHORT: `The password must have at least ${MIN_PASSWORD_LENGTH} characters.`,
  },
  es: {
    PASSWORD_CHECK_UNAVAILABLE:
      'No pudimos comprobar esta contraseña en este momento. Por favor, inténtelo de nuevo en unos minutos.',
    PASSWORD_COMPROMISED:
      'Esta contraseña es demasiado común o ha aparecido en una filtración de datos. Elija otra contraseña.',
    PASSWORD_TOO_SHORT: `La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`,
  },
}

/**
 * Returns Better Auth's dictionaries with the plugin's password refusals and
 * then the app's merged over them: an app overrides a message, or adds a
 * language Better Auth has none for.
 */
export const mergeAuthDictionaries = (
  added: Readonly<Record<string, Dictionary>>,
): Record<string, Dictionary> => {
  const dictionaries: Record<string, Dictionary> = {
    ...(locales as unknown as Record<string, Dictionary>),
  }
  for (const layer of [PASSWORD_REFUSALS, added]) {
    for (const [code, dictionary] of Object.entries(layer)) {
      dictionaries[code] = { ...dictionaries[code], ...dictionary }
    }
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
export const resolveErrorLanguage = (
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

/**
 * Returns a function that words a refusal's code in the language
 * `resolveErrorLanguage` picks for the request, else in English, else leaves
 * the code. Better Auth's `i18n` plugin words only what an endpoint throws, not
 * what a `before` hook throws, so a plugin's own hook words its refusal here.
 */
export const createAuthErrorTranslator = ({
  getPayload,
  options,
}: Pick<AuthDeps, 'getPayload' | 'options'>) => {
  const dictionaries = mergeAuthDictionaries(options.auth.translations)
  return (code: string, headers: Headers | undefined): string => {
    const language = resolveErrorLanguage(
      getPayload().config,
      headers ?? new Headers(),
      dictionaries,
    )
    return dictionaries[language]?.[code] ?? dictionaries.en?.[code] ?? code
  }
}

/** Returns a Better Auth plugin wording refusals in the request's language. */
export const errorLanguagePlugin = ({
  getPayload,
  options,
}: AuthDeps): BetterAuthPlugin => {
  const translations = mergeAuthDictionaries(options.auth.translations)
  return i18n({
    detection: ['callback'],
    getLocale: (ctx) =>
      ctx.headers
        ? resolveErrorLanguage(getPayload().config, ctx.headers, translations)
        : null,
    translations,
  })
}
