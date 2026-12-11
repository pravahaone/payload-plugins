import { describe, expect, it } from 'vitest'

import type { SanitizedConfig } from 'payload'

import { authDictionaries, errorLanguage } from '../src/auth/error-language'

describe("Better Auth's error dictionaries", () => {
  it("are Better Auth's own", () => {
    const dictionaries = authDictionaries({})
    expect(dictionaries.es?.INVALID_EMAIL_OR_PASSWORD).toBeTruthy()
    expect(dictionaries.de?.INVALID_EMAIL_OR_PASSWORD).toBeTruthy()
    expect(dictionaries.ta).toBeUndefined()
  })

  it("take the app's over Better Auth's, and a language it lacks", () => {
    const dictionaries = authDictionaries({
      es: { INVALID_EMAIL_OR_PASSWORD: 'Datos incorrectos' },
      ta: { INVALID_EMAIL_OR_PASSWORD: 'தவறான விவரங்கள்' },
    })
    expect(dictionaries.es?.INVALID_EMAIL_OR_PASSWORD).toBe('Datos incorrectos')
    expect(dictionaries.es?.USER_NOT_FOUND).toBeTruthy()
    expect(dictionaries.ta).toEqual({
      INVALID_EMAIL_OR_PASSWORD: 'தவறான விவரங்கள்',
    })
  })
})

describe('the password refusals', () => {
  it('state the rule in English and Spanish, under the app’s own', () => {
    const dictionaries = authDictionaries({
      es: { PASSWORD_TOO_SHORT: 'Demasiado corta' },
    })
    expect(dictionaries.en?.PASSWORD_TOO_SHORT).toContain('15')
    expect(dictionaries.en?.PASSWORD_COMPROMISED).toContain('common')
    expect(dictionaries.es?.PASSWORD_COMPROMISED).toContain('común')
    expect(dictionaries.es?.PASSWORD_TOO_SHORT).toBe('Demasiado corta')
  })
})

describe('the language a refusal is worded in', () => {
  // An admin panel in English and Spanish.
  const config = {
    cookiePrefix: 'payload',
    i18n: { fallbackLanguage: 'en', supportedLanguages: { en: {}, es: {} } },
  } as unknown as SanitizedConfig
  const dictionaries = authDictionaries({ ta: { USER_NOT_FOUND: 'இல்லை' } })
  const languageOf = (headers: Record<string, string>) =>
    errorLanguage(config, new Headers(headers), dictionaries)

  it('is the page’s, over the admin panel’s cookie', () => {
    expect(
      languageOf({ 'content-language': 'es', cookie: 'payload-lng=en' }),
    ).toBe('es')
  })

  it('is the page’s in a language the admin panel does not offer', () => {
    expect(
      languageOf({ 'accept-language': 'de', 'content-language': 'de' }),
    ).toBe('de')
    expect(languageOf({ 'content-language': 'de-AT' })).toBe('de')
    expect(languageOf({ 'content-language': 'ta' })).toBe('ta')
  })

  it('is Payload’s where the request names no page, or one no dictionary has', () => {
    expect(languageOf({ cookie: 'payload-lng=es' })).toBe('es')
    expect(languageOf({ 'accept-language': 'de' })).toBe('en')
    expect(
      languageOf({ 'content-language': 'xx', cookie: 'payload-lng=es' }),
    ).toBe('es')
  })
})
